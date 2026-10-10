// @vitest-environment node
import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { parseFragment } from 'parse5';
import { convertNativePhotos, isEditorPhoto } from '../src/server/cms-photo-body';
import { prepareForEditor } from '../src/server/content-compatibility';

const context = { resource:'stories.rescue', id:'wp:10' };
const attrs = {id:20,weactNextCms:1,uuid:'a1421946-9047-4c01-b648-994433365967',version:1,sha:'a'.repeat(64),alt:'구조 동물',caption:'사진 설명'};
function escape(value:string) {return value.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#039;');}
function native(overrides:Partial<typeof attrs>={}, markup?:(value:string)=>string) {
  const a={...attrs,...overrides};
  const figure=`<figure class="wp-block-image"><img src="https://weact-new.devfor.link/wp-json/weact/v1/cms-media/10/${a.id}/${a.uuid}/v${a.version}/${a.sha}/detail_960.webp" alt="${escape(a.alt).replaceAll('&#039;','&apos;')}" class="wp-image-${a.id}" /><figcaption>${escape(a.caption)}</figcaption></figure>`;
  const {id,weactNextCms,uuid,version,sha}=a;
  return `<!-- wp:image ${JSON.stringify({id,weactNextCms,uuid,version,sha})} -->\n${markup?markup(figure):figure}\n<!-- /wp:image -->`;
}
function wire(overrides:Partial<typeof attrs>={}) {
  const a={...attrs,...overrides};
  const src='/api/cms/media?'+new URLSearchParams({resource:context.resource,id:context.id,attachment:String(a.id),uuid:a.uuid,version:String(a.version),sha:a.sha,variant:'detail_960'});
  return `<figure data-weact-photo="1" data-attachment="${a.id}" data-uuid="${a.uuid}" data-version="${a.version}" data-sha="${a.sha}"><img src="${escape(src)}" alt="${escape(a.alt)}"><figcaption>${escape(a.caption)}</figcaption></figure>`;
}
function node(html:string) {return parseFragment(html).childNodes[0]!;}

describe('fixture photo canonical editor conversion',()=>{
  it('recognizes native identity, produces exact bound BFF wire shape, and hashes original bytes',()=>{
    const raw='<p>첫 본문</p>'+native()+'<p>마지막</p>';
    expect(convertNativePhotos(raw,context)).toBe('<p>첫 본문</p>'+wire()+'<p>마지막</p>');
    const result=prepareForEditor(raw,context);
    expect(result.compatibility.editable).toBe(true);
    expect(result.html).toContain('data-attachment="20"');
    expect(result.html).not.toMatch(/wp:image|wp-json|_wpnonce/);
    expect(result.sourceSha256).toBe(createHash('sha256').update(raw).digest('hex'));
  });
  it('preserves multiple photo order and escaped Korean captions without native source mutations',()=>{
    const first=native({caption:'첫째 & <현장> "인용" \'소개\' 😀\n다음 줄'});
    const second=native({id:21,caption:'둘째'});
    const result=prepareForEditor(first+'<p>사이</p>'+second,context);
    expect(result.compatibility.editable).toBe(true);
    expect(result.html.indexOf('data-attachment="20"')).toBeLessThan(result.html.indexOf('data-attachment="21"'));
    expect(result.html).toContain('첫째 &amp; &lt;현장&gt;');
    expect(result.html).toContain('😀\n다음 줄');
  });
  it('accepts empty alt/caption and exact UTF-16 boundaries',()=>{
    for(const a of [{alt:'',caption:''},{alt:'😀'.repeat(1000),caption:'😀'.repeat(2000)}]) {
      expect(prepareForEditor(native(a),context).compatibility.editable).toBe(true);
    }
  });
  it('does not recognize without authoritative context',()=>{
    expect(convertNativePhotos(native())).toBe(native());
    expect(prepareForEditor(native()).compatibility.editable).toBe(false);
    expect(isEditorPhoto(node(wire()))).toBe(false);
  });
  it('accepts exact already prepared wire and never deletes valid identities in sanitizer',()=>{
    expect(isEditorPhoto(node(wire()),context)).toBe(true);
    const result=prepareForEditor(wire(),context);
    expect(result.compatibility.editable).toBe(true);
    expect(result.html).toContain('data-weact-photo="1"');
    expect(result.html).toContain('/api/cms/media?resource=stories.rescue');
  });
  it.each([
    ['unmarked', (raw:string)=>raw.replace('"weactNextCms":1,','')],
    ['extra block metadata', (raw:string)=>raw.replace('"weactNextCms":1','"weactNextCms":1,"metadata":{"private":"x"}')],
    ['text in native JSON metadata', (raw:string)=>raw.replace('"weactNextCms":1','"weactNextCms":1,"alt":"구조 동물","caption":"사진 설명"')],
    ['duplicate block key', (raw:string)=>raw.replace('"weactNextCms":1','"weactNextCms":1,"id":20')],
    ['wrong marker', (raw:string)=>raw.replace('"weactNextCms":1','"weactNextCms":2')],
    ['string ID', (raw:string)=>raw.replace('"id":20','"id":"20"')],
    ['decimal ID', (raw:string)=>raw.replace('"id":20','"id":20.0')],
    ['scientific version', (raw:string)=>raw.replace('"version":1','"version":1e0')],
    ['noncanonical image slash', (raw:string)=>raw.replace(' />','/>')],
    ['source owner mismatch', (raw:string)=>raw.replace('/cms-media/10/','/cms-media/11/')],
    ['source attachment mismatch', (raw:string)=>raw.replace('/10/20/','/10/21/')],
    ['nonce source', (raw:string)=>raw.replace('detail_960.webp','detail_960.webp?_wpnonce=abcdefghij')],
    ['external source', (raw:string)=>raw.replace('https://weact-new.devfor.link','https://evil.example')],
    ['original source variant', (raw:string)=>raw.replace('detail_960.webp','original.webp')],
    ['caption formatting', (raw:string)=>raw.replace('<figcaption>사진 설명</figcaption>','<figcaption><strong>사진 설명</strong></figcaption>')],
    ['caption comment', (raw:string)=>raw.replace('<figcaption>','<figcaption><!-- private -->')],
    ['extra image style', (raw:string)=>raw.replace('alt="구조 동물"','style="width:100%" alt="구조 동물"')],
    ['extra figure class', (raw:string)=>raw.replace('class="wp-block-image"','class="wp-block-image alignwide"')],
    ['extra figure content', (raw:string)=>raw.replace('</figure>','<p>extra</p></figure>')],
    ['duplicate src', (raw:string)=>raw.replace('<img src=','<img src="https://evil.example" src=')],
    ['unclosed marker', (raw:string)=>raw.replace('<!-- /wp:image -->','')],
    ['foreign close marker', (raw:string)=>raw.replace('<!-- /wp:image -->','<!-- /wp:gallery -->')],
  ])('keeps malformed native %s read-only without partial edit approval',(_label,mutate)=>{
    const raw=mutate(native());
    expect(convertNativePhotos(raw,context)).toBe(raw);
    expect(prepareForEditor(raw,context).compatibility.editable).toBe(false);
  });
  it.each([
    {id:0},{id:9007199254740992},{version:0},{version:9007199254740992},{uuid:attrs.uuid.toUpperCase()},{sha:'A'.repeat(64)},
    {alt:'a'.repeat(2001)},{caption:'a'.repeat(4001)},{alt:'\u0000'},{caption:'\u0001'},
    {alt:'\r'},{caption:'\r'},{alt:'[gallery ids="1"]'},{caption:'[gallery]'},{caption:'[/unsafe]'},
  ])('rejects malformed native attribute values %j',(a)=>{
    const raw=native(a);
    expect(convertNativePhotos(raw,context)).toBe(raw);
    expect(prepareForEditor(raw,context).compatibility.editable).toBe(false);
  });
  it.each([
    ['extra figure attribute',(raw:string)=>raw.replace('data-weact-photo="1"','data-weact-photo="1" class="x"')],
    ['missing identity',(raw:string)=>raw.replace(' data-sha="'+attrs.sha+'"','')],
    ['source owner mismatch',(raw:string)=>raw.replace('id=wp%3A10','id=wp%3A11')],
    ['source variant mismatch',(raw:string)=>raw.replace('variant=detail_960','variant=detail_1600')],
    ['source identity mismatch',(raw:string)=>raw.replace('attachment=20','attachment=21')],
    ['extra image attr',(raw:string)=>raw.replace('<img src=','<img class="wp-image-20" src=')],
    ['missing caption',(raw:string)=>raw.replace('<figcaption>사진 설명</figcaption>','')],
    ['caption formatting',(raw:string)=>raw.replace('사진 설명</figcaption>','<em>사진 설명</em></figcaption>')],
  ])('rejects malformed wire %s',(_label,mutate)=>{
    expect(isEditorPhoto(node(mutate(wire())),context)).toBe(false);
    expect(prepareForEditor(mutate(wire()),context).compatibility.editable).toBe(false);
  });
  it('does not turn mixed protected legacy metadata into an editable body',()=>{
    for(const unknown of ['<!-- hidden metadata -->','<!-- wp:gallery --><figure class="wp-block-gallery"></figure><!-- /wp:gallery -->','<table><caption>설명</caption></table>']) {
      const result=prepareForEditor(native()+unknown,context);
      expect(result.compatibility.editable).toBe(false);
      expect(result.html).toContain('data-attachment="20"');
    }
  });
  it('preserves literal HTML entity text rather than decoding its meaning twice',()=>{
    const result=prepareForEditor(native({alt:'literal &amp; &quot;',caption:'literal &amp; &#039; &lt; 😀'}),context);
    expect(result.compatibility.editable).toBe(true);
    expect(result.html).toContain('alt="literal &amp;amp; &amp;quot;"');
    expect(result.html).toContain('literal &amp;amp; &amp;#039; &amp;lt; 😀');
  });
  it('accepts native KSES apostrophe attributes and preserves plain caption numeric apostrophes',()=>{
    const raw=native({alt:"동물's &apos; &amp; < > \"quote\"",caption:"caption's &apos; &#039;"});
    expect(raw).toContain('alt="동물&apos;s &amp;apos;');
    expect(raw).toContain('caption&#039;s &amp;apos; &amp;#039;');
    const result=prepareForEditor(raw,context);
    expect(result.compatibility.editable).toBe(true);
    expect(result.html).toContain("동물's &amp;apos;");
    expect(result.html).toContain("caption's &amp;apos; &amp;#039;");
  });
  it('rejects duplicate wire attributes before a repairing HTML parser hides them',()=>{
    const raw=wire().replace('data-weact-photo="1"','data-weact-photo="1" data-weact-photo="1"');
    expect(prepareForEditor(raw,context).compatibility.editable).toBe(false);
  });
  it('does not approve wire markup with a repaired missing closing tag',()=>{
    for(const close of ['</figure>','</figcaption>']) expect(prepareForEditor(wire().replace(close,''),context).compatibility.editable).toBe(false);
  });
  it('accepts WordPress block comment Unicode escapes without interpreting caption text as markup',()=>{
    const raw=native({alt:'<animal> & "quote"',caption:'literal <!-- --> <script> 😀'});
    const corrected=raw.replace(attrs.uuid,attrs.uuid.replaceAll('-','\\u002d'));
    const result=prepareForEditor(corrected,context);
    expect(result.compatibility.editable).toBe(true);
    expect(result.html).toContain('&lt;script&gt;');
    expect(result.html).not.toContain('<script>');
  });
});
