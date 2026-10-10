// @vitest-environment node
import { createHash } from 'node:crypto';
import { parseFragment } from 'parse5';
import { describe,expect,it } from 'vitest';
import { convertNativePhotos,isEditorGallery } from '../src/server/cms-photo-body';
import { prepareForEditor } from '../src/server/content-compatibility';

const context={resource:'stories.rescue',id:'wp:10'};
const uuid='a1421946-9047-4c01-b648-994433365967',sha='a'.repeat(64);
const esc=(text:string)=>text.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#039;');
const attr=(text:string)=>esc(text).replaceAll('&#039;','&apos;');
function photo(id:number,alt='구조 동물',caption=`사진 ${id}`):string {
  const a={id,weactNextCms:1,uuid,version:1,sha};
  return `<!-- wp:image ${JSON.stringify(a)} -->\n<figure class="wp-block-image"><img src="https://weact-new.devfor.link/wp-json/weact/v1/cms-media/10/${id}/${uuid}/v1/${sha}/detail_960.webp" alt="${attr(alt)}" class="wp-image-${id}" /><figcaption>${esc(caption)}</figcaption></figure>\n<!-- /wp:image -->`;
}
function wirePhoto(id:number,alt='구조 동물',caption=`사진 ${id}`):string {
  const src='/api/cms/media?'+new URLSearchParams({resource:context.resource,id:context.id,attachment:String(id),uuid,version:'1',sha,variant:'detail_960'});
  return `<figure data-weact-photo="1" data-attachment="${id}" data-uuid="${uuid}" data-version="1" data-sha="${sha}"><img src="${esc(src)}" alt="${esc(alt)}"><figcaption>${esc(caption)}</figcaption></figure>`;
}
function gallery(children:string[]= [photo(20),photo(21)]):string {
  return `<!-- wp:gallery {"weactNextCms":1} -->\n<figure class="wp-block-gallery has-nested-images">${children.join('')}</figure>\n<!-- /wp:gallery -->`;
}
const wire=(children:string[]=[wirePhoto(20),wirePhoto(21)])=>`<div data-weact-gallery="1">${children.join('')}</div>`;
const node=(html:string)=>parseFragment(html,{sourceCodeLocationInfo:true}).childNodes[0]!;

describe('marked gallery native and editor conversion',()=>{
  it('converts a canonical gallery into one ordered wire container, preserving raw source SHA',()=>{
    const raw='<p>전</p>'+gallery()+'<p>후</p>';
    expect(convertNativePhotos(raw,context)).toBe('<p>전</p>'+wire()+'<p>후</p>');
    const result=prepareForEditor(raw,context);
    expect(result.compatibility.editable).toBe(true);
    expect(result.html).toContain('data-weact-gallery="1"');
    expect(result.html.indexOf('data-attachment="20"')).toBeLessThan(result.html.indexOf('data-attachment="21"'));
    expect(result.html).not.toMatch(/wp:gallery|wp:image|wp-json|_wpnonce/);
    expect(result.sourceSha256).toBe(createHash('sha256').update(raw).digest('hex'));
  });
  it.each([2,20])('accepts %i canonical child photos',count=>{
    const result=prepareForEditor(gallery(Array.from({length:count},(_,i)=>photo(20+i))),context);
    expect(result.compatibility.editable).toBe(true);
    expect(result.html.match(/data-weact-photo="1"/g)).toHaveLength(count);
  });
  it.each([0,1,21])('protects out-of-range %i child galleries',count=>{
    const raw=gallery(Array.from({length:count},(_,i)=>photo(20+i)));
    expect(convertNativePhotos(raw,context)).toBe(raw);
    expect(prepareForEditor(raw,context).compatibility.editable).toBe(false);
  });
  it('preserves photo captions and fixed KSES attribute/text apostrophe escaping',()=>{
    const alt="animal's &apos; < > 😀",caption="caption's &amp; &#039; 😀\n다음 줄";
    expect(convertNativePhotos(gallery([photo(20,alt,caption),photo(21,'','')]),context)).toBe(wire([wirePhoto(20,alt,caption),wirePhoto(21,'','')]));
    expect(prepareForEditor(gallery([photo(20,alt,caption),photo(21)]),context).compatibility.editable).toBe(true);
  });
  it('handles multiple galleries and standalone photos without combining their order',()=>{
    const raw=photo(19)+gallery()+gallery([photo(22),photo(23)])+photo(24);
    expect(convertNativePhotos(raw,context)).toBe(wirePhoto(19)+wire()+wire([wirePhoto(22),wirePhoto(23)])+wirePhoto(24));
    expect(prepareForEditor(raw,context).compatibility.editable).toBe(true);
  });
  it('allows strict already prepared wire galleries',()=>{
    expect(isEditorGallery(node(wire()),context)).toBe(true);
    expect(prepareForEditor(wire(),context).compatibility.editable).toBe(true);
  });
  it('requires authoritative context for gallery identities',()=>{
    expect(convertNativePhotos(gallery())).toBe(gallery());
    expect(isEditorGallery(node(wire()))).toBe(false);
    expect(prepareForEditor(gallery()).compatibility.editable).toBe(false);
  });
  it.each([
    ['unmarked',(raw:string)=>raw.replace('{"weactNextCms":1}','{}')],
    ['extra gallery metadata',(raw:string)=>raw.replace('{"weactNextCms":1}','{"weactNextCms":1,"columns":2}')],
    ['duplicate marker',(raw:string)=>raw.replace('{"weactNextCms":1}','{"weactNextCms":1,"weactNextCms":1}')],
    ['wrong marker type',(raw:string)=>raw.replace('{"weactNextCms":1}','{"weactNextCms":"1"}')],
    ['wrong outer class',(raw:string)=>raw.replace('wp-block-gallery has-nested-images','wp-block-gallery')],
    ['extra outer attribute',(raw:string)=>raw.replace('class="wp-block-gallery','style="color:red" class="wp-block-gallery')],
    ['wrong outer close',(raw:string)=>raw.replace('<!-- /wp:gallery -->','<!-- /wp:group -->')],
    ['missing outer close',(raw:string)=>raw.replace('<!-- /wp:gallery -->','')],
    ['extra separator',(raw:string)=>raw.replace('<!-- /wp:image --><!-- wp:image','<!-- /wp:image -->\n<!-- wp:image')],
    ['extra outer text',(raw:string)=>raw.replace('has-nested-images">','has-nested-images">extra')],
    ['extra outer comment',(raw:string)=>raw.replace('has-nested-images">','has-nested-images"><!-- hidden -->')],
    ['child metadata',(raw:string)=>raw.replace('"id":20','"unknown":"x","id":20')],
    ['child source owner',(raw:string)=>raw.replace('/cms-media/10/20/','/cms-media/11/20/')],
    ['child source variant',(raw:string)=>raw.replace('detail_960.webp','detail_1600.webp')],
    ['child native slash',(raw:string)=>raw.replace(' />','/>')],
    ['child caption markup',(raw:string)=>raw.replace('<figcaption>사진 20','<figcaption><strong>사진 20</strong>')],
  ])('keeps invalid native gallery %s unchanged and read-only',(_label,mutate)=>{
    const raw=mutate(gallery());
    expect(convertNativePhotos(raw,context)).toBe(raw);
    expect(prepareForEditor(raw,context).compatibility.editable).toBe(false);
  });
  it('rejects native galleries containing wire photos or nested galleries',()=>{
    for(const raw of [gallery([wirePhoto(20),wirePhoto(21)]),gallery([photo(20),gallery()])]) {
      expect(convertNativePhotos(raw,context)).toBe(raw);
      expect(prepareForEditor(raw,context).compatibility.editable).toBe(false);
    }
  });
  it('allows galleries only at the document top level',()=>{
    for(const raw of ['<div>'+gallery()+'</div>','<div>'+wire()+'</div>']) expect(prepareForEditor(raw,context).compatibility.editable).toBe(false);
  });
  it.each([
    ['wrong marker',(raw:string)=>raw.replace('data-weact-gallery="1"','data-weact-gallery="2"')],
    ['extra attribute',(raw:string)=>raw.replace('data-weact-gallery="1"','data-weact-gallery="1" class="x"')],
    ['one child',()=>wire([wirePhoto(20)])],
    ['extra whitespace',(raw:string)=>raw.replace('gallery="1">','gallery="1">\n')],
    ['extra text',(raw:string)=>raw.replace('gallery="1">','gallery="1">text')],
    ['nested gallery',()=>wire([wire(),wirePhoto(20)])],
    ['missing child identity',(raw:string)=>raw.replace(' data-attachment="20"','')],
    ['different child owner',(raw:string)=>raw.replace('id=wp%3A10','id=wp%3A11')],
  ])('rejects invalid wire gallery %s',(_label,mutate)=>{
    const raw=mutate(wire());
    expect(isEditorGallery(node(raw),context)).toBe(false);
    expect(prepareForEditor(raw,context).compatibility.editable).toBe(false);
  });
  it('rejects repaired missing tags and duplicate wire attrs',()=>{
    for(const raw of [wire().replace('</div>',''),wire().replace('data-weact-gallery="1"','data-weact-gallery="1" data-weact-gallery="1"')]) expect(prepareForEditor(raw,context).compatibility.editable).toBe(false);
  });
  it('keeps mixed protected content read-only without flattening valid gallery identity',()=>{
    const result=prepareForEditor(gallery()+'<!-- private source metadata --><p>원문</p>',context);
    expect(result.compatibility.editable).toBe(false);
    expect(result.html).toContain('data-weact-gallery="1"');
    expect(result.html).toContain('data-attachment="20"');
  });
});
