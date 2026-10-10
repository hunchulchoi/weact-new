// @vitest-environment node
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { parseFragment, type DefaultTreeAdapterMap } from 'parse5';
import { describe, expect, it, vi } from 'vitest';
import { prepareForEditor } from '../src/server/content-compatibility';
import { validateLinkCardMetadata } from '../src/lib/link-card-metadata';

const url = 'https://weactkorea.org/news?a=1&b=2';
const source = 'weactkorea.org';
const title = '구조 소식 &amp; "quotes" \'동행\' 🐶';
const description = '함께 걷는 이야기 &amp; "quotes" \'동행\' 🐶';
const fetchedAt = '2026-10-10T07:08:09.123Z';
const escape = (text: string) => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#039;');
type Values = { url?: string; title?: string; source?: string; description?: string | null; fetchedAt?: string };
const wire = (values: Values = {}) => `<aside data-weact-link-card="2" data-fetched-at="${escape(values.fetchedAt ?? fetchedAt)}"><a href="${escape(values.url ?? url)}"><strong>${escape(values.title ?? title)}</strong><span>${escape(values.source ?? source)}</span>${values.description === null ? '' : `<p>${escape(values.description ?? description)}</p>`}</a></aside>`;
const native = (values: Values = {}) => `<!-- wp:html {"weactNextCms":1,"weactLinkCard":2} -->\n<aside class="weact-link-card" data-fetched-at="${escape(values.fetchedAt ?? fetchedAt)}"><a href="${escape(values.url ?? url).replaceAll('&#039;', '&apos;')}" rel="noopener noreferrer"><strong>${escape(values.title ?? title)}</strong><span>${escape(values.source ?? source)}</span>${values.description === null ? '' : `<p>${escape(values.description ?? description)}</p>`}</a></aside>\n<!-- /wp:html -->`;
const v1Wire = `<aside data-weact-link-card="1"><a href="${escape(url)}"><strong>${escape(title)}</strong><span>${source}</span></a></aside>`;
const v1Native = `<!-- wp:html {"weactNextCms":1,"weactLinkCard":1} -->\n<aside class="weact-link-card"><a href="${escape(url)}" rel="noopener noreferrer"><strong>${escape(title)}</strong><span>${source}</span></a></aside>\n<!-- /wp:html -->`;
const validValues: Array<[string, Values]> = [
  ['description', {}], ['null description', { description: null }],
  ['literal entities and unicode', { description }], ['non-NFC text preserved', { title: 'Cafe\u0301 소식', description: 'Cafe\u0301 이야기' }],
  ['maximum UTF16 description', { description: '🐶'.repeat(250) }],
  ['leap date', { fetchedAt: '2024-02-29T23:59:59.999Z' }],
  ['year zero', { fetchedAt: '0000-01-01T00:00:00.000Z' }],
  ['original URL with apostrophe', { url: "https://weactkorea.org/a'b?q=%27" }],
  ['canonical YouTube', { url: 'https://www.youtube.com/watch?v=AbCdEfGhI_1', source: 'www.youtube.com' }],
];
const text = (html: string, tag: string): string => {
  type Node = DefaultTreeAdapterMap['node'];
  const content = (node: Node): string => 'value' in node ? node.value : 'childNodes' in node ? node.childNodes.map(content).join('') : '';
  const walk = (node: Node): string[] => 'tagName' in node && node.tagName === tag ? [content(node)] : 'childNodes' in node ? node.childNodes.flatMap(walk) : [];
  return parseFragment(html).childNodes.flatMap(walk).join('');
};
const hash = (raw: string) => createHash('sha256').update(raw, 'utf8').digest('hex');
const helper = fileURLToPath(new URL('../../../wp-content/plugins/weact-core/src/CmsEditorLinkCard.php', import.meta.url));
const bodyHelper = fileURLToPath(new URL('../../../wp-content/plugins/weact-core/src/CmsEditorBody.php', import.meta.url));
const phpAvailable = spawnSync('php', ['-r', 'exit(extension_loaded("mbstring")?0:1);'], { encoding: 'utf8' }).status === 0;
// Host PHP validates the real native parser/serializer output. Actual WordPress KSES is qualified separately by Root.
const phpBlocks = (inputs: string[]): Array<{ blockName: string; attrs: Record<string, unknown>; innerBlocks: unknown[]; innerHTML: string; innerContent: string[] } | null> => {
  const program = 'require $argv[1];require $argv[2];$inputs=json_decode(stream_get_contents(STDIN),true,16,JSON_THROW_ON_ERROR);$out=[];foreach($inputs as $input)$out[]=Weact\\CmsEditorLinkCard::fromWire($input);echo json_encode($out,JSON_THROW_ON_ERROR);';
  const result = spawnSync('php', ['-r', program, '--', bodyHelper, helper], { input: JSON.stringify(inputs), encoding: 'utf8', timeout: 5000 });
  expect(result.status, 'native parser subprocess completed').toBe(0);
  return JSON.parse(result.stdout);
};

describe('link card metadata cross-parser security and preservation', () => {
  it('keeps the exact legacy null pair without inventing metadata', () => {
    expect(validateLinkCardMetadata(null, null)).toEqual({ description: null, fetchedAt: null });
    expect(validateLinkCardMetadata(description, null)).toBeNull();
    expect(validateLinkCardMetadata(undefined, null)).toBeNull();
    expect(validateLinkCardMetadata(null, undefined)).toBeNull();
    expect(validateLinkCardMetadata(null, fetchedAt)).toEqual({ description: null, fetchedAt });
    expect(validateLinkCardMetadata('Cafe\u0301 소식', fetchedAt)).toEqual({ description: 'Cafe\u0301 소식', fetchedAt });
  });
  it('preserves exact v1 wire and canonical native compatibility', () => {
    for (const raw of [v1Wire, v1Native]) {
      const result = prepareForEditor(raw);
      expect(result.compatibility.editable).toBe(true);
      expect(result.html).toBe(prepareForEditor(v1Wire).html);
      expect(text(result.html, 'strong')).toBe(title);
      expect(result.sourceSha256).toBe(hash(raw));
      expect(result.html).not.toContain('data-fetched-at');
    }
  });

  it.each(validValues)('roundtrips v2 %s while retaining the source fingerprint', (_label, values) => {
    for (const raw of [wire(values), native(values)]) {
      const first = prepareForEditor(raw);
      expect(first.compatibility.editable).toBe(true);
      expect(first.sourceSha256).toBe(hash(raw));
      expect(first.html).toContain('data-weact-link-card="2"');
      expect(first.html).toContain(`data-fetched-at="${values.fetchedAt ?? fetchedAt}"`);
      expect(text(first.html, 'strong')).toBe(values.title ?? title);
      expect(text(first.html, 'span')).toBe(values.source ?? source);
      expect(text(first.html, 'p')).toBe(values.description === null ? '' : values.description ?? description);
      const second = prepareForEditor(first.html);
      expect(second.compatibility.editable).toBe(true);
      expect(second.html).toBe(first.html);
      expect(first.html).not.toMatch(/<img|<iframe|wp:html/);
    }
  });

  it.skipIf(!phpAvailable)('native serializer and editor agree on exact v1/v2 text, null and timestamp', () => {
    const values: Values[] = [{}, { description: null }, { description: 'Cafe\u0301 이야기' }, { description: '🐶'.repeat(250) }, { fetchedAt: '0000-01-01T00:00:00.000Z' }, { url: "https://weactkorea.org/a'b?q=%27" }];
    const inputs = [v1Wire, ...values.map(wire)];
    const blocks = phpBlocks(inputs);
    for (const [index, block] of blocks.entries()) {
      expect(block).not.toBeNull();
      expect(block!.blockName).toBe('core/html');
      expect(block!.attrs).toEqual({ weactNextCms: 1, weactLinkCard: index === 0 ? 1 : 2 });
      expect(block!.innerBlocks).toEqual([]);
      expect(block!.innerContent).toEqual([block!.innerHTML]);
      const serialized = `<!-- wp:html ${JSON.stringify(block!.attrs)} -->${block!.innerHTML}<!-- /wp:html -->`;
      expect(serialized).toBe(index === 0 ? v1Native : native(values[index - 1]!));
      const restored = prepareForEditor(serialized);
      expect(restored.compatibility.editable).toBe(true);
      expect(restored.html).toBe(prepareForEditor(inputs[index]!).html);
    }
  });

  const invalidDescriptions = ['', ' ', ' leading', 'trailing ', 'two  spaces', 'two\u00a0spaces', '🐶'.repeat(251), 'x'.repeat(501), '<text>', '[gallery]', '[caption id="1"]', 'bad\ntext', 'bad\ttext', 'bad\0text', 'bad\u0080text', 'bad\u202etext', 'bad\u2066text', 'bad\ufffdtext', 'bad\ud800text', 'bad\udc00text'];
  it.each(invalidDescriptions)('rejects noncanonical or unsafe description %j without upgrading protected source', value => {
    expect(validateLinkCardMetadata(value, fetchedAt)).toBeNull();
    const raw = wire({ description: value });
    const result = prepareForEditor(raw);
    expect(result.compatibility.editable).toBe(false);
    expect(result.sourceSha256).toBe(hash(raw));
  });
  it.skipIf(!phpAvailable)('native rejects the same invalid descriptions including malformed Unicode', () => {
    // Invalid UTF8 cannot travel through JSON_THROW_ON_ERROR; the native byte guard is reviewed separately.
    const inputs = invalidDescriptions.filter(value => value.isWellFormed()).map(description => wire({ description }));
    expect(phpBlocks(inputs)).toEqual(inputs.map(() => null));
  });
  it.each(['raw\ufdd0text', 'raw\ufffetext', 'raw\ufffftext', 'raw\u{10ffff}text'])('rejects raw Unicode noncharacters that the HTML parser cannot roundtrip %j', value => {
    const raw = wire({ description: value });
    expect(prepareForEditor(raw).compatibility.editable).toBe(false);
    expect(validateLinkCardMetadata(value, fetchedAt)).toBeNull();
    if (phpAvailable) expect(phpBlocks([raw])).toEqual([null]);
  });

  const invalidTimes = ['', '2026-10-10T07:08:09Z', '2026-10-10T07:08:09.12Z', '2026-10-10T07:08:09.1234Z', '2026-10-10T07:08:09.123+00:00', '2026-10-10t07:08:09.123z', '2026-02-30T07:08:09.123Z', '2025-02-29T07:08:09.123Z', '2026-00-10T07:08:09.123Z', '2026-13-10T07:08:09.123Z', '2026-10-00T07:08:09.123Z', '2026-10-10T24:08:09.123Z', '2026-10-10T07:60:09.123Z', '2026-10-10T07:08:60.123Z', '+010000-10-10T07:08:09.123Z', ' 2026-10-10T07:08:09.123Z'];
  it.each(invalidTimes)('rejects invalid or noncanonical fetchedAt %j', value => {
    expect(validateLinkCardMetadata(description, value)).toBeNull();
    for (const raw of [wire({ fetchedAt: value }), native({ fetchedAt: value })]) expect(prepareForEditor(raw).compatibility.editable).toBe(false);
  });
  it.skipIf(!phpAvailable)('native rejects the same invalid timestamps', () => expect(phpBlocks(invalidTimes.map(fetchedAt => wire({ fetchedAt })))).toEqual(invalidTimes.map(() => null)));
  it.each([0, 1, false, true, {}, [], new Date(fetchedAt)])('refuses non-string metadata scalars %#', value => {
    expect(validateLinkCardMetadata(value, fetchedAt)).toBeNull();
    expect(validateLinkCardMetadata(description, value)).toBeNull();
  });

  const corruptWire: Array<[string, string]> = [
    ['missing timestamp', wire().replace(` data-fetched-at="${fetchedAt}"`, '')],
    ['v1 with metadata', wire().replace('data-weact-link-card="2"', 'data-weact-link-card="1"')],
    ['v1 with only description', wire().replace('data-weact-link-card="2"', 'data-weact-link-card="1"').replace(` data-fetched-at="${fetchedAt}"`, '')],
    ['unknown version', wire().replace('data-weact-link-card="2"', 'data-weact-link-card="3"')],
    ['duplicate timestamp', wire().replace('<aside ', `<aside data-fetched-at="${fetchedAt}" `)],
    ['duplicate marker', wire().replace('<aside ', '<aside data-weact-link-card="2" ')],
    ['timestamp style', wire().replace('<aside ', '<aside style="display:none" ')],
    ['anchor credentials attribute', wire().replace('<a ', '<a data-token="secret" ')],
    ['duplicate href', wire().replace('<a ', '<a href="https://attacker.org/" ')],
    ['host mismatch', wire({ source: 'attacker.org' })],
    ['description attributes', wire().replace('<p>', '<p class="description">')],
    ['description nested tag', wire().replace('<p>', '<p><strong>').replace('</p>', '</strong></p>')],
    ['duplicate description', wire().replace('</a>', '<p>extra</p></a>')],
    ['description outside anchor', wire().replace(`</a></aside>`, `</a><p>extra</p></aside>`) ],
    ['comment child', wire().replace('</p>', '<!-- hidden --></p>')],
    ['missing description close', wire().replace('</p>', '')],
    ['missing anchor close', wire().replace('</a>', '')],
    ['nested card', '<blockquote>' + wire() + '</blockquote>'],
    ['tracker image', wire().replace('</a>', '<img src="https://attacker.org/pixel"></a>')],
    ['remote iframe', wire().replace('</a>', '<iframe src="https://attacker.org/frame"></iframe></a>')],
    ['event attribute', wire().replace('<p>', '<p onclick="alert(1)">')],
    ['uncanonical YouTube URL', wire({ url: 'https://youtu.be/AbCdEfGhI_1', source: 'youtu.be' })],
  ];
  it.each(corruptWire)('keeps %s unsupported and source hash immutable', (_label, raw) => {
    const result = prepareForEditor(raw);
    expect(result.compatibility.editable).toBe(false);
    expect(result.sourceSha256).toBe(hash(raw));
  });
  it.skipIf(!phpAvailable)('native rejects duplicate attributes, parse repairs and unsupported v2 structure', () => expect(phpBlocks(corruptWire.map(([, raw]) => raw))).toEqual(corruptWire.map(() => null)));

  const corruptNative = [
    native().replace('"weactLinkCard":2', '"weactLinkCard":1'),
    native().replace('"weactLinkCard":2', '"weactLinkCard":2,"weactLinkCard":2'),
    native().replace('"weactLinkCard":2', '"weactLinkCard":2,"bindings":{}'),
    native().replace('"weactLinkCard":2', '"weactLinkCard":"2"'),
    native().replace('"weactLinkCard":2', '"weactLinkCard":2,"description":"hidden"'),
    native().replace('<!-- /wp:html -->', ''),
    native().replace('class="weact-link-card"', 'class="weact-link-card extra"'),
    native().replace('noopener noreferrer', 'nofollow'),
    native().replace(` data-fetched-at="${fetchedAt}"`, ''),
    v1Native.replace('"weactLinkCard":1', '"weactLinkCard":2'),
  ];
  it.each(corruptNative)('never silently makes malformed native metadata editable %#', raw => {
    const result = prepareForEditor(raw);
    expect(result.compatibility.editable).toBe(false);
    expect(result.sourceSha256).toBe(hash(raw));
  });

  it.each(['&NotEqualTilde;', '&copy;', '&amp', '&nbsp', '&#0;', '&#13;', '&#128;', '&#xD800;', '&#x110000;', '&#xFDD0;', '&#xFFFF;', '&#x10FFFF;', '&#99999999999999999999999999;', 'bare&text'])('rejects ambiguous/repairing description entity %s', entity => {
    const raw = wire({ description: 'marker' }).replace('<p>marker</p>', `<p>${entity}</p>`);
    expect(prepareForEditor(raw).compatibility.editable).toBe(false);
    if (phpAvailable) expect(phpBlocks([raw])).toEqual([null]);
  });

  it.each(['&#38;', '&#x26;', '&amp;', '&#34;', '&quot;', '&#39;', '&apos;', '&#x1F436;'])('preserves the shared entity vocabulary %s', entity => {
    const raw = wire({ description: 'marker' }).replace('<p>marker</p>', `<p>설명 ${entity} 끝</p>`);
    const result = prepareForEditor(raw);
    expect(result.compatibility.editable).toBe(true);
    if (phpAvailable) {
      const block = phpBlocks([raw])[0];
      expect(block).not.toBeNull();
      expect(text(block!.innerHTML, 'p')).toBe(text(result.html, 'p'));
    }
  });

  it('never fetches or leaks tracker markup from rejected metadata', () => {
    const fetch = vi.fn(() => { throw new Error('No network permitted'); });
    vi.stubGlobal('fetch', fetch);
    try {
      const raw = wire().replace('</p>', '<img src="https://attacker.org/pixel"><iframe src="https://attacker.org/frame"></iframe></p>');
      const result = prepareForEditor(raw);
      expect(result.compatibility.editable).toBe(false);
      expect(result.html).not.toContain('attacker.org');
      expect(result.html).not.toMatch(/<iframe|onclick|src="https:/);
      expect(fetch).not.toHaveBeenCalled();
    } finally { vi.unstubAllGlobals(); }
  });
});
