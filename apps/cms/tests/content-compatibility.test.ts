// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { prepareForEditor } from '../src/server/content-compatibility';

describe('legacy body preservation boundary', () => {
  it('allows ordinary Korean text and basic formatting without changing the source', () => {
    const raw = '<h2>구조 소식</h2><p>한글 <strong>굵게</strong> <em>기울임</em></p><ul><li><p>첫 소식</p></li></ul>';
    const result = prepareForEditor(raw);
    expect(result.html).toBe(raw); expect(result.compatibility.editable).toBe(true);
    expect(result.sourceSha256).toMatch(/^[a-f0-9]{64}$/);
  });
  it('preserves gallery/image identity/captions in safe read-only output rather than silently flattening', () => {
    const raw = '<!-- wp:gallery --><figure class="wp-block-gallery"><figure class="wp-block-image"><img class="wp-image-12" src="https://weact-new.devfor.link/wp-json/weact/v1/cms-media/image.webp" alt="구조 동물"><figcaption>첫 사진</figcaption></figure></figure><!-- /wp:gallery -->';
    const result = prepareForEditor(raw);
    expect(result.compatibility.editable).toBe(false);
    expect(result.html).toContain('wp-image-12'); expect(result.html).toContain('<figcaption>첫 사진</figcaption>');
    expect(result.compatibility.warnings.length).toBeGreaterThan(0);
  });
  it('keeps merged cells and captions visible but protects unsupported editor elements', () => {
    const result = prepareForEditor('<table><caption>활동표</caption><tbody><tr><td colspan="2">현장</td></tr></tbody></table>');
    expect(result.html).toContain('<caption>활동표</caption>'); expect(result.html).toContain('colspan="2"');
    expect(result.compatibility.editable).toBe(false);
  });
  it('sanitizes both legacy read-only and editable output without exposing the raw original', () => {
    const raw = '<p onclick="alert(1)">본문<a href="javascript:alert(1)">링크</a></p><script>private-raw-evidence</script><iframe src="http://169.254.169.254"></iframe>';
    const result = prepareForEditor(raw);
    expect(result.compatibility.editable).toBe(false);
    expect(result.html).not.toMatch(/script|onclick|javascript|iframe|169\.254|private-raw/);
    expect(JSON.stringify(result)).not.toContain(raw);
  });
  it('rejects remote image tracking, unsafe attributes and unknown shortcode conversion', () => {
    const result = prepareForEditor('<p>[gallery ids="1,2"]</p><img src="https://tracker.example/private" onerror="alert(1)">');
    expect(result.compatibility.editable).toBe(false);
    expect(result.html).not.toMatch(/tracker|onerror/);
    expect(result.html).toContain('[gallery ids="1,2"]');
  });
  it('rejects huge, non-string and malformed input without a partial editable result', () => {
    expect(() => prepareForEditor('x'.repeat(2 * 1024 * 1024 + 1))).toThrow();
    expect(() => prepareForEditor(null as unknown as string)).toThrow();
    expect(prepareForEditor('<div><p>부가 구조</p></div>').compatibility.editable).toBe(false);
  });
  it('protects block metadata/bindings and unknown comments rather than discarding them on save', () => {
    const raw = '<!-- wp:paragraph {"metadata":{"bindings":{"content":{"source":"core/post-meta","args":{"key":"x"}}}}} --><p>연결된 본문</p><!-- /wp:paragraph -->';
    expect(prepareForEditor(raw).compatibility.editable).toBe(false);
    expect(prepareForEditor('<!-- hidden source metadata --><p>본문</p>').compatibility.editable).toBe(false);
    expect(prepareForEditor('<!-- wp:paragraph broken-json --><p>본문</p>').compatibility.editable).toBe(false);
    expect(prepareForEditor('<!-- wp:paragraph --><p>본문</p><!-- /wp:paragraph -->').compatibility.editable).toBe(true);
  });
  it('protects table head/footer grouping that Tiptap flattens to tbody', () => {
    for (const group of ['thead', 'tfoot']) {
      const result = prepareForEditor(`<table><${group}><tr><td>합계</td></tr></${group}></table>`);
      expect(result.compatibility.editable).toBe(false);
      expect(result.html).toContain(`<${group}>`);
    }
  });
});
