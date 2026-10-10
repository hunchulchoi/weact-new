'use client';

import {useEffect, useId, useRef, useState} from 'react';
import type {PublicSearchItem, PublicSearchPage, PublicSearchSegment} from '@/contracts/public-search';
import {publicPilotLink} from '@/lib/public-pilot-link';
import './public-site-search.css';

const LIMIT = 512 * 1024;
const UNAVAILABLE = '검색을 잠시 사용할 수 없습니다. 다시 시도해 주세요.';
const encoder = new TextEncoder();
const labels = new Set(['위액트 안내', '구조 소식', '구조 동물 소식', '언론 보도', '공지사항', '활동 보고', '활동 소식']);
const uuid = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const localUrl = new RegExp('^/\\?(?:content=' + uuid + '|view=(?:about|volunteer|donate|stories))$');
class Denied extends Error {}
function fail(): never { throw new Error('Invalid search response'); }
function wellFormed(text: string) { return !/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/u.test(text); }
function plain(value: unknown, bytes: number): value is string {
  return typeof value === 'string' && wellFormed(value) && !/[\x00-\x1f\x7f]/.test(value) && encoder.encode(value).byteLength <= bytes;
}
function canonical(value: string): string | null {
  if (!plain(value, 480) || [...value].length > 120) return null;
  // Mirrors native PCRE whitespace; FEFF and zero-width space remain literal.
  const normalized = value.replace(/[ \u0085\u00a0\u1680\u180e\u2000-\u200a\u2028\u2029\u202f\u205f\u3000]+/g, ' ').replace(/^ +| +$/g, '');
  return normalized && [...normalized].length <= 120 ? normalized : null;
}
function object(value: unknown, keys: string[]): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) fail();
  const found = Object.keys(value);
  if (found.length !== keys.length || found.some(key => !keys.includes(key))) fail();
  return value as Record<string, unknown>;
}
function segments(value: unknown, text: string): PublicSearchSegment[] {
  if (!Array.isArray(value) || value.length > 2048) fail();
  const result = value.map(raw => {
    const part = object(raw, ['text', 'highlight']);
    if (!plain(part.text, 1200) || !part.text || typeof part.highlight !== 'boolean') fail();
    return {text: part.text, highlight: part.highlight};
  });
  if (result.map(part => part.text).join('') !== text) fail();
  return result;
}
function searchPage(value: unknown, query: string): PublicSearchPage {
  const page = object(value, ['query', 'mode', 'page', 'hasMore', 'terms', 'items']);
  if (page.query !== query || page.mode !== 'suggest' || page.page !== 1 || typeof page.hasMore !== 'boolean') fail();
  if (!Array.isArray(page.terms) || page.terms.length > 32 || page.terms.some(term => !plain(term, 320) || [...term].length < 2 || term.includes(' ')) || new Set(page.terms).size !== page.terms.length) fail();
  if (!Array.isArray(page.items) || page.items.length > 6 || (!page.terms.length && (page.items.length || page.hasMore))) fail();
  const items: PublicSearchItem[] = page.items.map(raw => {
    const item = object(raw, ['title', 'excerpt', 'label', 'url', 'titleSegments', 'excerptSegments']);
    if (!plain(item.title, 1200) || !plain(item.excerpt, 728) || [...item.excerpt].length > 182 || typeof item.label !== 'string' || !labels.has(item.label) || typeof item.url !== 'string' || !localUrl.test(item.url)) fail();
    return {title: item.title, excerpt: item.excerpt, label: item.label, url: item.url, titleSegments: segments(item.titleSegments, item.title), excerptSegments: segments(item.excerptSegments, item.excerpt)};
  });
  return {query, mode: 'suggest', page: 1, hasMore: page.hasMore, terms: page.terms as string[], items};
}

// Parse before JSON.parse so decoded duplicate keys and noncanonical numbers cannot disappear.
function strictJson(bytes: Uint8Array): unknown {
  const text = new TextDecoder('utf-8', {fatal: true}).decode(bytes);
  let at = 0;
  const whitespace = () => { while (/[ \t\r\n]/.test(text[at] ?? '\0')) at++; };
  const string = (): string => {
    const start = at++;
    while (at < text.length) {
      const char = text[at++];
      if (char === '\\') { at++; continue; }
      if (char === '"') return JSON.parse(text.slice(start, at)) as string;
    }
    return fail();
  };
  const value = (depth: number): void => {
    if (depth > 16) fail();
    whitespace();
    if (text[at] === '{') {
      at++; whitespace(); const keys = new Set<string>();
      if (text[at] === '}') { at++; return; }
      for (;;) {
        whitespace(); if (text[at] !== '"') fail();
        const key = string(); if (keys.has(key)) fail(); keys.add(key);
        whitespace(); if (text[at++] !== ':') fail(); value(depth + 1); whitespace();
        const end = text[at++]; if (end === '}') return; if (end !== ',') fail();
      }
    }
    if (text[at] === '[') {
      at++; whitespace(); if (text[at] === ']') { at++; return; }
      for (;;) { value(depth + 1); whitespace(); const end = text[at++]; if (end === ']') return; if (end !== ',') fail(); }
    }
    if (text[at] === '"') { string(); return; }
    const token = /^(?:true|false|null|0|[1-9][0-9]*)/.exec(text.slice(at));
    if (!token || !/^[ \t\r\n,\]}]?$/.test(text[at + token[0].length] ?? '')) fail();
    at += token[0].length;
  };
  value(0); whitespace(); if (at !== text.length) fail();
  return JSON.parse(text);
}
function ignoreCleanup(action: () => unknown) {
  try { void Promise.resolve(action()).catch(() => {}); } catch { /* Cleanup never holds the caller. */ }
}
async function suggestions(raw: string, query: string, controller: AbortController): Promise<PublicSearchPage> {
  let body: ReadableStream<Uint8Array> | null = null;
  let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;
  let finished = false;
  const cleanup = () => {
    const ownedReader = reader; reader = undefined;
    const ownedBody = body; body = null;
    if (ownedReader) {
      ignoreCleanup(() => ownedReader.cancel());
      try { ownedReader.releaseLock(); } catch { /* Pending ignored reads can retain a lock. */ }
    } else if (ownedBody) ignoreCleanup(() => ownedBody.cancel());
  };
  let rejectAbort!: () => void;
  const aborted = new Promise<never>((_, reject) => { rejectAbort = () => { cleanup(); reject(new Error('Search interrupted')); }; });
  controller.signal.addEventListener('abort', rejectAbort, {once: true});
  const timeout = setTimeout(() => controller.abort(), 5000);
  const work = async () => {
    const response = await fetch('/public/search/suggestions?' + new URLSearchParams({q: raw}).toString(), {method: 'GET', credentials: 'omit', cache: 'no-store', redirect: 'error', signal: controller.signal});
    body = response.body;
    if (finished || controller.signal.aborted) { cleanup(); fail(); }
    if (response.status === 401 || response.status === 403) throw new Denied();
    if (response.status !== 200 || response.redirected || !/^application\/json(?:\s*;|$)/i.test(response.headers.get('Content-Type') ?? '')) fail();
    const declared = response.headers.get('Content-Length');
    if (declared !== null && (!/^(?:0|[1-9][0-9]*)$/.test(declared) || Number(declared) > LIMIT)) fail();
    if (!body) fail();
    reader = body.getReader();
    const chunks: Uint8Array[] = []; let total = 0;
    for (;;) {
      const ownedReader = reader;
      if (!ownedReader || finished || controller.signal.aborted) fail();
      const chunk = await ownedReader.read();
      if (finished || controller.signal.aborted) fail();
      if (chunk.done) break;
      if (!ArrayBuffer.isView(chunk.value) || Object.prototype.toString.call(chunk.value) !== '[object Uint8Array]') fail();
      total += chunk.value.byteLength; if (total > LIMIT) fail(); chunks.push(chunk.value.slice());
    }
    if (!total || (declared !== null && Number(declared) !== total)) fail();
    const bytes = new Uint8Array(total); let offset = 0;
    for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
    return searchPage(strictJson(bytes), query);
  };
  try { return await Promise.race([work(), aborted]); }
  finally { finished = true; clearTimeout(timeout); controller.signal.removeEventListener('abort', rejectAbort); cleanup(); }
}

type Status = 'idle' | 'loading' | 'ready' | 'empty' | 'error' | 'invalid';
export function PublicSiteSearch({resultsPath='/',pilotLinks=false}:{resultsPath?:'/'|'/public/search';pilotLinks?:boolean}={}) {
  const action=resultsPath==='/public/search'?'/public/search':'/';
  const allUrl=(raw:string)=>action==='/'?'/?view=search&q='+encodeURIComponent(raw):'/public/search?'+new URLSearchParams({q:raw});
  const id = useId();
  const [raw, setRaw] = useState('');
  const [status, setStatus] = useState<Status>('idle');
  const [items, setItems] = useState<PublicSearchItem[]>([]);
  const [expanded, setExpanded] = useState(false);
  const [active, setActive] = useState(-1);
  const generation = useRef(0);
  const composing = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const request = useRef<AbortController | undefined>(undefined);
  const options = useRef<Array<HTMLAnchorElement | null>>([]);
  useEffect(() => () => { generation.current++; clearTimeout(timer.current); request.current?.abort(); }, []);
  const clear = () => {
    generation.current++; clearTimeout(timer.current); request.current?.abort(); request.current = undefined;
    setItems([]); setActive(-1); setStatus('idle'); setExpanded(false);
  };
  const update = (value: string) => {
    setRaw(value); clear();
    if (composing.current || !value) return;
    const query = canonical(value);
    if (query === null) { setStatus('invalid'); return; }
    if ([...query].length < 2) return;
    const current = generation.current;
    timer.current = setTimeout(async () => {
      const controller = new AbortController(); request.current = controller;
      setStatus('loading'); setExpanded(true);
      try {
        const result = await suggestions(value, query, controller);
        if (current !== generation.current) return;
        setItems(result.items); setStatus(result.items.length ? 'ready' : 'empty'); setExpanded(true);
      } catch (error) {
        if (current !== generation.current) return;
        setItems([]); setActive(-1);
        setStatus(error instanceof Denied ? 'idle' : 'error'); setExpanded(!(error instanceof Denied));
      } finally { if (request.current === controller) request.current = undefined; }
    }, 250);
  };
  const message = status === 'loading' ? '검색 중…' : status === 'empty' ? '검색 결과가 없습니다.' : status === 'error' ? UNAVAILABLE : status === 'invalid' ? '검색어를 확인해 주세요. 120자 이내로 입력해 주세요.' : '';
  return <form className="weact-public-search" role="search" action={action} method="get" onBlurCapture={event => {
    if (!event.currentTarget.contains(event.relatedTarget)) clear();
  }} onSubmit={event => { if (composing.current || canonical(raw) === null) event.preventDefault(); }}>
    {action==='/'&&<input type="hidden" name="view" value="search"/>}
    <label htmlFor={id + '-input'}>소식과 활동 검색</label>
    <div className="weact-public-search__field">
      <input id={id + '-input'} type="search" name="q" value={raw} maxLength={240} autoComplete="off" placeholder="검색어를 입력해 주세요" role="combobox" aria-autocomplete="list" aria-controls={id + '-results'} aria-expanded={expanded} aria-busy={status === 'loading'} aria-activedescendant={expanded && active >= 0 ? id + '-option-' + active : undefined}
        onChange={event => update(event.currentTarget.value)}
        onCompositionStart={() => { composing.current = true; clear(); }}
        onCompositionEnd={event => { composing.current = false; update(event.currentTarget.value); }}
        onKeyDown={event => {
          if (composing.current || event.nativeEvent.isComposing || event.keyCode === 229) return;
          if (event.key === 'Escape') { event.preventDefault(); clear(); }
          else if (expanded && items.length && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
            event.preventDefault(); setActive(previous => event.key === 'ArrowDown' ? (previous + 1) % items.length : previous <= 0 ? items.length - 1 : previous - 1);
          } else if (event.key === 'Enter' && expanded && active >= 0) { event.preventDefault(); options.current[active]?.click(); }
        }}/>
      {status === 'loading' && <span className="weact-public-search__spinner" aria-hidden="true"/>}
      <button type="submit">검색</button>
    </div>
    <div className="weact-public-search__status" role="status" aria-live="polite">{message}</div>
    <div className="weact-public-search__panel" hidden={!expanded}>
      <div role="listbox" id={id + '-results'} aria-label="검색 제안">
        {items.map((item, index) => <a key={index} ref={node => { options.current[index] = node; }} id={id + '-option-' + index} role="option" aria-selected={active === index} tabIndex={-1} href={pilotLinks?publicPilotLink(item.url):item.url} onMouseDown={event => event.preventDefault()}>
          <span className="weact-public-search__label">{item.label}</span>
          <strong>{item.titleSegments.map((part, key) => part.highlight ? <mark key={key}>{part.text}</mark> : <span key={key}>{part.text}</span>)}</strong>
          <span className="weact-public-search__excerpt">{item.excerptSegments.map((part, key) => part.highlight ? <mark key={key}>{part.text}</mark> : <span key={key}>{part.text}</span>)}</span>
        </a>)}
      </div>
      {canonical(raw) !== null && <a className="weact-public-search__all" href={allUrl(raw)}>검색 결과 모두 보기 →</a>}
    </div>
  </form>;
}
