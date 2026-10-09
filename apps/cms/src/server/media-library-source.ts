import 'server-only';
import type { CmsMediaIdentity } from '@/contracts/media';
import type { CmsMediaLibraryItem, CmsMediaLibraryPage, CmsMediaLibraryQuery } from '@/contracts/media-library';
import { loadConfig } from './config';
import { parseMediaQuery } from './media-source';
import { record, resourceId, textValue } from './source-contract';
import { selectSourceCookie } from './source-session';
import { CmsSourceError, type ValidatedSourceSession } from './wordpress-source';

const KEYS = ['resource','id','page','perPage'] as const;
const MAX_BYTES = 2 * 1024 * 1024;
type Fetcher = (input: string, init: RequestInit) => Promise<Response>;
function positive(value: string, maximum = Number.MAX_SAFE_INTEGER): number {
  if (!/^[1-9][0-9]*$/.test(value)) throw new Error();
  const number = Number(value);
  if (!Number.isSafeInteger(number) || number < 1 || number > maximum) throw new Error();
  return number;
}

/** No defaults: omission and duplicate query fields are malformed input. */
export function parseMediaLibraryQuery(params: URLSearchParams): CmsMediaLibraryQuery {
  try {
    const keys = [...params.keys()];
    if (keys.length !== KEYS.length || KEYS.some(key => params.getAll(key).length !== 1)) throw new Error();
    const resource = resourceId(params.get('resource'));
    const id = params.get('id')!;
    if (!/^wp:[1-9][0-9]*$/.test(id)) throw new Error();
    positive(id.slice(3));
    return {resource,id,page:positive(params.get('page')!,100000),perPage:positive(params.get('perPage')!,50)};
  } catch { throw new CmsSourceError('INVALID_REQUEST',400); }
}

function queryValue(value: CmsMediaLibraryQuery): CmsMediaLibraryQuery {
  try {
    const row = record(value);
    if (Object.keys(row).length !== KEYS.length || Object.keys(row).some(key => !KEYS.includes(key as typeof KEYS[number]))
      || typeof row.resource !== 'string' || typeof row.id !== 'string' || typeof row.page !== 'number' || typeof row.perPage !== 'number') throw new Error();
    return parseMediaLibraryQuery(new URLSearchParams(Object.entries(row).map(([key, field]) => [key,String(field)])));
  } catch { throw new CmsSourceError('INVALID_REQUEST',400); }
}

function sessionValue(value: ValidatedSourceSession): ValidatedSourceSession {
  try {
    if (!value || !Number.isSafeInteger(value.actorId) || value.actorId < 1
      || !Number.isSafeInteger(value.expiresAt) || value.expiresAt <= Date.now() || value.expiresAt > Date.now() + 365 * 86400000
      || typeof value.cookie !== 'string' || selectSourceCookie(value.cookie) !== value.cookie
      || typeof value.restNonce !== 'string' || !/^[A-Za-z0-9]{10}$/.test(value.restNonce)) throw new Error();
    return {actorId:value.actorId,cookie:value.cookie,restNonce:value.restNonce,expiresAt:value.expiresAt};
  } catch { throw new CmsSourceError('AUTH_REQUIRED',401); }
}

function mediaValue(value: unknown, query: CmsMediaLibraryQuery, attachment: number, variant: 'card_320' | 'detail_960'): CmsMediaIdentity {
  const row = record(value);
  if (row.resource !== query.resource || row.id !== query.id || row.attachment !== attachment || row.variant !== variant
    || !Number.isSafeInteger(row.version) || (row.version as number) < 1 || typeof row.uuid !== 'string' || typeof row.sha !== 'string') throw new Error();
  // Deliberately construct the seven public fields rather than forwarding native metadata.
  return parseMediaQuery(new URLSearchParams({resource:query.resource,id:query.id,attachment:String(attachment),
    uuid:row.uuid,version:String(row.version),sha:row.sha,variant}));
}

function pageValue(value: unknown, query: CmsMediaLibraryQuery): CmsMediaLibraryPage {
  const row = record(value);
  if (row.resource !== query.resource || row.id !== query.id || row.page !== query.page || row.perPage !== query.perPage
    || !Number.isSafeInteger(row.total) || (row.total as number) < 0 || (row.total as number) > 1000
    || row.hasMore !== (query.page * query.perPage < (row.total as number))
    || !Array.isArray(row.items) || row.items.length !== Math.min(query.perPage,Math.max(0,(row.total as number) - (query.page - 1) * query.perPage))) throw new Error();
  const items: CmsMediaLibraryItem[] = row.items.map(value => {
    const item = record(value);
    if (!Number.isSafeInteger(item.id) || (item.id as number) < 1
      || !Number.isSafeInteger(item.width) || (item.width as number) < 1 || (item.width as number) > 960
      || !Number.isSafeInteger(item.height) || (item.height as number) < 1 || (item.height as number) > 16384) throw new Error();
    const id = item.id as number;
    const thumbnail = mediaValue(item.thumbnail,query,id,'card_320');
    const image = mediaValue(item.image,query,id,'detail_960');
    if (thumbnail.uuid !== image.uuid || thumbnail.version !== image.version) throw new Error();
    return {id,alt:textValue(item.alt,2000),caption:textValue(item.caption,4000),width:item.width as number,
      height:item.height as number,thumbnail,image};
  });
  if (new Set(items.map(item => item.id)).size !== items.length) throw new Error();
  return {...query,items,total:row.total as number,hasMore:row.hasMore as boolean};
}

function abortable<T>(promise: Promise<T>, signal: AbortSignal): Promise<T> {
  return new Promise<T>((resolve,reject) => {
    const abort = () => reject(new Error('Transport timed out'));
    if (signal.aborted) { abort(); return; }
    signal.addEventListener('abort',abort,{once:true});
    promise.then(resolve,reject).finally(() => signal.removeEventListener('abort',abort));
  });
}

export class WordPressMediaLibrarySource {
  private readonly origin: string;
  constructor(origin: string, private readonly fetcher: Fetcher = fetch) {
    this.origin = loadConfig({...process.env,WEACT_API_BASE_URL:origin}).sourceOrigin;
  }
  async read(input: CmsMediaLibraryQuery, sourceSession: ValidatedSourceSession): Promise<CmsMediaLibraryPage> {
    const session = sessionValue(sourceSession);
    const query = queryValue(input);
    const params = new URLSearchParams({resource:query.resource,id:query.id.slice(3),page:String(query.page),perPage:String(query.perPage)});
    let response: Response | undefined;
    let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;
    try {
      const signal = AbortSignal.timeout(5000);
      response = await abortable(this.fetcher(this.origin + '/wp-json/weact/v1/next-cms/media-library?' + params, {
        method:'GET',redirect:'error',cache:'no-store',signal,
        headers:{Accept:'application/json',Cookie:session.cookie,'X-WP-Nonce':session.restNonce},
      }),signal);
      const errors: Record<number,ConstructorParameters<typeof CmsSourceError>[0]> = {400:'INVALID_REQUEST',401:'AUTH_REQUIRED',403:'FORBIDDEN',404:'NOT_FOUND'};
      if (errors[response.status]) throw new CmsSourceError(errors[response.status]!,response.status);
      if (response.status !== 200 || !/^application\/json(?:\s*;|$)/i.test(response.headers.get('Content-Type') ?? '')) throw new Error();
      const length = response.headers.get('Content-Length');
      const expected = length === null ? null : positive(length,MAX_BYTES);
      reader = response.body?.getReader();
      if (!reader) throw new Error();
      const chunks: Uint8Array[] = [];let size = 0;
      while (true) {
        const result = await abortable(reader.read(),signal);
        if (result.done) break;
        if (!(result.value instanceof Uint8Array)) throw new Error();
        size += result.value.byteLength;
        if (size > MAX_BYTES || (expected !== null && size > expected)) throw new Error();
        chunks.push(result.value);
      }
      if (expected !== null && size !== expected) throw new Error();
      const body = new Uint8Array(size);let offset = 0;
      for (const chunk of chunks) { body.set(chunk,offset);offset += chunk.byteLength; }
      const result = pageValue(JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(body)),query);
      signal.throwIfAborted();
      if (session.expiresAt <= Date.now()) throw new CmsSourceError('AUTH_REQUIRED',401);
      return result;
    } catch (error) {
      // Source validation failures must never be misreported as client query errors.
      if (error instanceof CmsSourceError && response?.status !== 200) throw error;
      if (error instanceof CmsSourceError && error.code === 'AUTH_REQUIRED') throw error;
      throw new CmsSourceError('SOURCE_UNAVAILABLE',503);
    } finally {
      if (reader) { void reader.cancel().catch(() => {});reader.releaseLock(); }
      else if (response?.body) { void response.body.cancel().catch(() => {}); }
    }
  }
}
