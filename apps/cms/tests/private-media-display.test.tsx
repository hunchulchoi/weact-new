import { describe, expect, it } from 'vitest';
import { createHash } from 'node:crypto';
import { prepareForEditor } from '../src/server/content-compatibility';
import { sanitizeLegacy } from '../src/components/blog-editor';
import { editorMediaUrl, normalizeEditorMediaUrl } from '../src/lib/cms-editor-media-url';
const context={resource:'stories.rescue',id:'legacy:01234567-89ab-cdef-0123-456789abcdef'};
const source='https://weact-new.devfor.link/wp-json/weact/v1/cms-media/0/12/01234567-89ab-cdef-0123-456789abcdef/v1/'+ 'a'.repeat(64) + '/detail_960.webp?_wpnonce=0123456789';
const proxy=editorMediaUrl(source,context)!;
describe('private editor display binding',()=>{
  it('rebinds source identity, removes nonce and preserves read-only caption and original hash',()=>{
    const raw=`<!-- wp:image {"id":12} --><figure class="wp-block-image"><img src="${source}" alt="구조 동물"><figcaption>원본 캡션</figcaption></figure><!-- /wp:image -->`;
    const result=prepareForEditor(raw,context);
    expect(result.html).toContain(proxy.replaceAll('&','&amp;'));
    expect(result.html).not.toMatch(/_wpnonce|0123456789/);
    expect(result.html).toContain('/wp-json/weact/v1/cms-media/0/12/');
    expect(result.html).toContain('<figcaption>원본 캡션</figcaption>');
    expect(result.compatibility.editable).toBe(false);
    expect(result.sourceSha256).toBe(createHash('sha256').update(raw).digest('hex'));
    expect(sanitizeLegacy(result.html)).toContain(proxy.replaceAll('&','&amp;'));
  });
  it('removes saved native nonce from image links as well as img src',()=>{
    const result=prepareForEditor(`<a href="${source}">사진 보기</a>`,context);
    expect(result.html).toContain(proxy.replaceAll('&','&amp;'));
    expect(result.html).not.toContain('_wpnonce');
    expect(prepareForEditor(`<a href="${source}&extra=1">사진</a>`,context).html).not.toContain('href=');
  });
  it('accepts only canonical credential-free proxy identities',()=>{
    expect(normalizeEditorMediaUrl(proxy)).toBe(proxy);
    for(const raw of [proxy+'?_wpnonce=0123456789',proxy+'?id=legacy%3A9',proxy.replace('/wp-json/','https://evil.test/wp-json/'),proxy+'#token',proxy.replace('/12/','/0/'),proxy.replace('/v1/','/v9007199254740992/')]){
      expect(normalizeEditorMediaUrl(raw)).toBeNull();
      expect(sanitizeLegacy(`<img src="${raw}">`)).not.toContain('src=');
    }
  });
  it('does not fall back to a native private gateway on unsafe source URLs',()=>{
    for(const raw of [source+'&other=1',source.replace('weact-new.devfor.link','evil.test'),source.replace('/v1/','/v01/')]){
      expect(prepareForEditor(`<img src="${raw}">`,context).html).not.toContain('src=');
    }
  });
});
