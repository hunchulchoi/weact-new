// @vitest-environment node
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { parseFragment, type DefaultTreeAdapterMap } from 'parse5';
import { describe, expect, it, vi } from 'vitest';
import { prepareForEditor } from '../src/server/content-compatibility';
import { normalizeLinkCard } from '../src/lib/link-card';

const escape = (value: string) => value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#039;');
const url = 'https://weactkorea.org/news?a=1&b=2';
const host = 'weactkorea.org';
const title = '구조 소식 &amp; "quotes" \'동행\' “함께” 🐶';
const wire = (href=url, text=title, hostname=host) => `<aside data-weact-link-card="1"><a href="${escape(href)}"><strong>${escape(text)}</strong><span>${escape(hostname)}</span></a></aside>`;
const native = (href=url, text=title, hostname=host) => `<!-- wp:html {"weactNextCms":1,"weactLinkCard":1} -->\n<aside class="weact-link-card"><a href="${escape(href)}" rel="noopener noreferrer"><strong>${escape(text)}</strong><span>${escape(hostname)}</span></a></aside>\n<!-- /wp:html -->`;
const textContent = (html: string, tag: string): string => {
  type Node = DefaultTreeAdapterMap['node'];
  const text = (child: Node): string => 'value' in child ? child.value : 'childNodes' in child ? child.childNodes.map(text).join('') : '';
  const walk = (node: Node): string[] => {
    if ('tagName' in node && node.tagName === tag) {
      return [node.childNodes.map(text).join('')];
    }
    return 'childNodes' in node ? node.childNodes.flatMap(walk) : [];
  };
  return parseFragment(html).childNodes.flatMap(walk).join('');
};
const nativeParser = fileURLToPath(new URL('../../../wp-content/plugins/weact-core/src/CmsEditorLinkCard.php', import.meta.url));
const phpAvailable = spawnSync('php', ['-r', 'exit(extension_loaded("mbstring")?0:1);'], { encoding: 'utf8' }).status === 0;
const nativeNormalize = (pairs: [string, string][]): ({ url: string; title: string; host: string } | null)[] => {
  const program = 'require $argv[1];$pairs=json_decode(stream_get_contents(STDIN),true,16,JSON_THROW_ON_ERROR);$out=[];foreach($pairs as $p)$out[]=Weact\\CmsEditorLinkCard::normalize($p[0],$p[1]);echo json_encode($out,JSON_THROW_ON_ERROR);';
  const result = spawnSync('php', ['-r', program, '--', nativeParser], {
    input: JSON.stringify(pairs), encoding: 'utf8', timeout: 5000,
  });
  expect(result.status).toBe(0);
  return JSON.parse(result.stdout);
};

describe('static link card security and preservation', () => {
  it.skipIf(!phpAvailable)('accepts the exact serialized editor URLs in the native parser', () => {
    const input = [url, 'https://weactkorea.org/a\'b', 'https://weactkorea.org/?q={x}',
      'https://weactkorea.org/?q=`x`', "https://weactkorea.org/?q='x'", 'https://weactkorea.org/?q=é',
      'https://youtu.be/AbCdEfGhI_1', 'https://weactkorea.org/a/../news'];
    const cards = input.map(value => normalizeLinkCard(value, '구조 소식 &amp; 🐶'));
    expect(cards.every(Boolean)).toBe(true);
    const nativeValues = nativeNormalize(cards.map(card => [card!.url, card!.title]));
    expect(nativeValues).toEqual(cards.map(card => ({ url: card!.url, title: card!.title, host: card!.source })));
  });

  it.skipIf(!phpAvailable)('never marks a native URL canonical when browser serialization changes it', () => {
    const input = ["https://weactkorea.org/?q='x'", 'https://weactkorea.org/?q={x}',
      'https://weactkorea.org/?q=`x`', 'https://weactkorea.org/a\'b', 'https://weactkorea.org/a/../news'];
    for (const card of nativeNormalize(input.map(value => [value, '구조 소식']))) {
      if (card !== null) expect(new URL(card.url).href).toBe(card.url);
    }
  });

  it.each([
    ['https://weactkorea.org', 'https://weactkorea.org/', 'weactkorea.org', 'web', null],
    ['https://WEACTKOREA.ORG/news?a=1&b=2', url, host, 'web', null],
    ['https://youtu.be/AbCdEfGhI_1', 'https://www.youtube.com/watch?v=AbCdEfGhI_1', 'www.youtube.com', 'youtube', 'AbCdEfGhI_1'],
    ['https://m.youtube.com/shorts/AbCdEfGhI_1', 'https://www.youtube.com/watch?v=AbCdEfGhI_1', 'www.youtube.com', 'youtube', 'AbCdEfGhI_1'],
    ['https://youtube.com/embed/AbCdEfGhI_1', 'https://www.youtube.com/watch?v=AbCdEfGhI_1', 'www.youtube.com', 'youtube', 'AbCdEfGhI_1'],
    ['https://www.youtube.com/watch?v=AbCdEfGhI_1&feature=share', 'https://www.youtube.com/watch?v=AbCdEfGhI_1', 'www.youtube.com', 'youtube', 'AbCdEfGhI_1'],
  ])('normalizes only static metadata for %s', (input, canonical, source, provider, videoId) => {
    expect(normalizeLinkCard(input!, ' 구조 소식 🐶 ')).toEqual({ url: canonical, title: '구조 소식 🐶', source, provider, videoId });
  });

  it.each([
    'http://weactkorea.org', 'https://weactkorea.org:443', 'https://weactkorea.org:8443',
    'https://actor:secret@weactkorea.org', 'https://weactkorea.org#',
    'https://127.1', 'https://0xffffffff', 'https://0x7f.1', 'https://0177.1',
    'https://weactkorea.org/%0a', 'https://weactkorea.org/%5c', 'https://weactkorea.org/%',
    'https://a.local.', 'https://singlelabel', 'https://bad-.org', 'https://-bad.org',
    'https://www.youtube.com/watch?v=AbCdEfGhI_1&v=AbCdEfGhI_1',
    'https://youtu.be/AbCdEfGhI_1/extra', 'https://www.youtube.com/channel/AbCdEfGhI_1',
  ])('rejects unsafe values before URL serialization can hide them: %s', input => {
    expect(normalizeLinkCard(input, '소식')).toBeNull();
  });

  it.each(['', ' ', 'x'.repeat(301), '<text>', '1 > 0', 'bad\ntext', 'bad\0text', 'bad\u0080text', '\ud800', '[gallery]', '[caption x]'])('rejects unsupported plain title %j', text => {
    expect(normalizeLinkCard('https://weactkorea.org/', text)).toBeNull();
  });

  it('converts marked canonical native HTML without changing the source fingerprint', () => {
    const raw = '<p>앞</p>' + native() + '<p>뒤</p>';
    const result = prepareForEditor(raw);
    expect(result.compatibility.editable).toBe(true);
    expect(result.html).toContain('data-weact-link-card="1"');
    expect(result.html).not.toContain('wp:html');
    expect(textContent(result.html, 'strong')).toBe(title);
    expect(textContent(result.html, 'span')).toBe(host);
    expect(result.sourceSha256).toBe(createHash('sha256').update(raw).digest('hex'));
  });

  it('accepts wire HTML and keeps URL/title/host through a second prepare pass', () => {
    const first = prepareForEditor(wire());
    const second = prepareForEditor(first.html);
    expect(first.compatibility.editable).toBe(true);
    expect(second.compatibility.editable).toBe(true);
    expect(second.html).toBe(first.html);
    expect(first.html).toContain('href="https://weactkorea.org/news?a=1&amp;b=2"');
    expect(textContent(second.html, 'strong')).toBe(title);
    expect(textContent(second.html, 'span')).toBe(host);
  });

  it('preserves an interior NBSP emitted by the browser HTML serializer', () => {
    const raw = wire(url, '구조\u00a0소식').replace('\u00a0', '&nbsp;');
    const result = prepareForEditor(raw);
    expect(result.compatibility.editable).toBe(true);
    expect(textContent(result.html, 'strong')).toBe('구조\u00a0소식');
  });

  it('preserves known card identity while protecting unrelated original metadata', () => {
    const raw = native() + '<!-- source metadata -->';
    const result = prepareForEditor(raw);
    expect(result.compatibility.editable).toBe(false);
    expect(result.html).toContain('data-weact-link-card="1"');
    expect(result.sourceSha256).toBe(createHash('sha256').update(raw).digest('hex'));
  });

  it.each([
    ['unmarked native', native().replace('{"weactNextCms":1,"weactLinkCard":1}', '{}')],
    ['only general marker', native().replace(',"weactLinkCard":1', '')],
    ['extra marker', native().replace('"weactLinkCard":1', '"weactLinkCard":1,"bindings":{}')],
    ['duplicate marker', native().replace('"weactLinkCard":1', '"weactLinkCard":1,"weactLinkCard":1')],
    ['wrong marker type', native().replace('"weactLinkCard":1', '"weactLinkCard":"1"')],
    ['missing native close', native().replace('<!-- /wp:html -->', '')],
    ['wrong native block', native().replaceAll('wp:html', 'wp:paragraph')],
    ['marker without HTML', '<!-- wp:html {"weactNextCms":1,"weactLinkCard":1} --><!-- /wp:html -->'],
    ['generic existing HTML', '<!-- wp:html --><aside><a href="https://weactkorea.org">원문</a></aside><!-- /wp:html -->'],
    ['plain legacy aside', native().replace(/<!--[^]*?-->/g, '')],
  ])('keeps %s read-only', (_label, raw) => {
    const result = prepareForEditor(raw);
    expect(result.compatibility.editable).toBe(false);
    expect(result.sourceSha256).toBe(createHash('sha256').update(raw).digest('hex'));
  });

  it.each([
    ['wrong marker', wire().replace('data-weact-link-card="1"', 'data-weact-link-card="2"')],
    ['duplicate marker', wire().replace('data-weact-link-card="1"', 'data-weact-link-card="1" data-weact-link-card="1"')],
    ['aside style', wire().replace('<aside ', '<aside style="color:red" ')],
    ['anchor target', wire().replace('<a ', '<a target="_blank" ')],
    ['anchor event', wire().replace('<a ', '<a onclick="alert(1)" ')],
    ['anchor duplicate href', wire().replace('<a ', '<a href="https://attacker.org" ')],
    ['strong style', wire().replace('<strong>', '<strong style="display:none">')],
    ['span event', wire().replace('<span>', '<span onmouseover="alert(1)">')],
    ['host mismatch', wire(url, title, 'attacker.org')],
    ['host case mismatch', wire(url, title, 'WEACTKOREA.ORG')],
    ['inline title markup', wire().replace('<strong>', '<strong><em>').replace('</strong>', '</em></strong>')],
    ['nested card', '<div>' + wire() + '</div>'],
    ['missing aside close', wire().replace('</aside>', '')],
    ['missing anchor close', wire().replace('</a>', '')],
    ['missing strong close', wire().replace('</strong>', '')],
    ['missing host close', wire().replace('</span>', '')],
    ['extra child', wire().replace('</a>', '<p>discard</p></a>')],
    ['hidden comment', wire().replace('</strong>', '<!-- hidden --></strong>')],
    ['empty title', wire(url, '')],
    ['long title', wire(url, 'x'.repeat(301))],
    ['literal title angle text', wire(url, '<text>')],
    ['shortcode', wire(url, '[gallery ids="1"]')],
    ['decoded control', wire().replace('구조', '&#13;구조')],
  ])('protects unsupported or ambiguous %s', (_label, raw) => {
    expect(prepareForEditor(raw).compatibility.editable).toBe(false);
  });

  it.each([
    'http://weactkorea.org/news', 'javascript:alert(1)', 'data:text/html,hello',
    '//weactkorea.org/news', '/news', 'https://user:pass@weactkorea.org/news',
    'https://weactkorea.org:443/news', 'https://weactkorea.org:8443/news',
    'https://weactkorea.org/news#fragment', 'https://weactkorea.org\\@attacker.org/news',
    'https://weactkorea.org/\nnews', 'https://localhost/news', 'https://127.0.0.1/news',
    'https://2130706433/news', 'https://0x7f000001/news', 'https://0177.0.0.1/news',
    'https://[::1]/news', 'https://private.local/news', 'https://private.internal/news',
    'https://private.test/news', 'https://private.invalid/news', 'https://private.example/news',
    'https://youtu.be/not-valid', 'https://www.youtube.com/channel/abcdefghijk',
    'https://weactkorea.org/' + 'x'.repeat(2048),
  ])('refuses unsafe card URL %s', (href) => {
    let hostname = 'weactkorea.org';
    try { hostname = new URL(href).hostname; } catch { /* malformed input must remain protected */ }
    expect(prepareForEditor(wire(href, '소식', hostname)).compatibility.editable).toBe(false);
  });

  it('does not fetch or expose a remote iframe/image from rejected card payloads', () => {
    const fetch = vi.fn(() => { throw new Error('No network allowed'); });
    vi.stubGlobal('fetch', fetch);
    try {
      const raw = wire().replace('</a>', '<iframe src="https://attacker.org/frame"></iframe><img src="https://attacker.org/pixel" onerror="alert(1)"></a>');
      const result = prepareForEditor(raw);
      expect(result.compatibility.editable).toBe(false);
      expect(result.html).not.toContain('<iframe');
      expect(result.html).not.toContain('attacker.org');
      expect(result.html).not.toContain('onerror');
      expect(fetch).not.toHaveBeenCalled();
    } finally { vi.unstubAllGlobals(); }
  });
});
