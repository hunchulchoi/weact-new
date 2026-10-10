import {afterEach,describe,expect,it} from 'vitest';
import {Editor} from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import {validateLinkCardThumbnail} from '../src/lib/link-card-thumbnail';
import {CmsLinkCard,parseCmsLinkCard} from '../src/lib/editor/cms-link-card';
import {prepareForEditor} from '../src/server/content-compatibility';
import {createHash} from 'node:crypto';
const owner={resource:'stories.rescue',id:'wp:42'};
const time='2026-10-10T06:00:00.000Z',uuid='12345678-1234-1234-1234-123456789abc',sha='a'.repeat(64);
const src='/api/cms/media?'+new URLSearchParams({resource:owner.resource,id:owner.id,attachment:'81',uuid,version:'2',sha,variant:'detail_960'});
const photo={attachment:81,uuid,version:2,sha,src,alt:"구조 & '동물'",caption:''};
const esc=(value:string)=>value.replaceAll('&','&amp;').replaceAll('"','&quot;').replaceAll("'",'&#039;');
const figure=`<figure data-weact-photo="1" data-attachment="81" data-uuid="${uuid}" data-version="2" data-sha="${sha}"><img src="${esc(src)}" alt="${esc(photo.alt)}"><figcaption></figcaption></figure>`;
const anchor='<a href="https://weact.org/"><strong>위액트</strong><span>weact.org</span><p>설명</p></a>';
const wire=`<aside data-weact-link-card="3" data-fetched-at="${time}">${figure}${anchor}</aside>`;
const nativeFigure=`<figure class="wp-block-image"><img src="https://weact-new.devfor.link/wp-json/weact/v1/cms-media/42/81/${uuid}/v2/${sha}/detail_960.webp" alt="구조 &amp; &apos;동물&apos;" class="wp-image-81" /><figcaption></figcaption></figure>`;
const marker={weactNextCms:1,weactLinkCard:3,thumbnail:{id:81,weactNextCms:1,uuid,version:2,sha}};
const native=`<!-- wp:html ${JSON.stringify(marker)} -->\n<aside class="weact-link-card" data-fetched-at="${time}">${nativeFigure}${anchor.replace('<a href="https://weact.org/">','<a href="https://weact.org/" rel="noopener noreferrer">')}</aside>\n<!-- /wp:html -->`;
const editors:Editor[]=[];
function create(content:string|object){const editor=new Editor({extensions:[StarterKit,CmsLinkCard],content});editors.push(editor);return editor;}
afterEach(()=>editors.splice(0).forEach(editor=>editor.destroy()));
function parse(html:string){const div=document.createElement('div');div.innerHTML=html;return parseCmsLinkCard(div.firstElementChild as HTMLElement);}
describe('link card thumbnail identity',()=>{
 it('accepts exact owner-bound photo with empty caption and permits nullable defaults',()=>{
  expect(validateLinkCardThumbnail(null)).toBeNull();expect(validateLinkCardThumbnail(photo,owner)).toEqual(photo);expect(validateLinkCardThumbnail(photo)).toEqual(photo);
 });
 it.each([{},[],undefined,{...photo,caption:'caption'},{...photo,attachment:82},{...photo,version:3},{...photo,uuid:uuid.toUpperCase()},{...photo,sha:'b'.repeat(64)},{...photo,alt:'[gallery]'},{...photo,src:src.replace('detail_960','card_320')},{...photo,src:'https://weact.org/image.webp'},{...photo,src:src+'&nonce=secret'},{...photo,extra:true}])('rejects invalid or expanded thumbnail %j',value=>expect(validateLinkCardThumbnail(value,owner)).toBeNull());
 it('rejects another owner/resource and safe integer overflow',()=>{
  expect(validateLinkCardThumbnail(photo,{...owner,id:'wp:43'})).toBeNull();expect(validateLinkCardThumbnail(photo,{...owner,resource:'stories.press'})).toBeNull();expect(validateLinkCardThumbnail({...photo,attachment:Number.MAX_SAFE_INTEGER+1},owner)).toBeNull();
 });
});
describe('v3 card thumbnail editable format',()=>{
 it('reopens v3 atom with complete photo identity and private sameorigin nodeview',()=>{
  const editor=create(wire);expect(editor.state.doc.firstChild?.type.name).toBe('cmsLinkCard');expect(editor.state.doc.firstChild?.attrs.thumbnail).toEqual(photo);
  const html=editor.getHTML();expect(parse(html)).toMatchObject({thumbnail:photo});expect(create(html).getJSON()).toEqual(editor.getJSON());
  expect(editor.view.dom.querySelector('img')?.getAttribute('src')).toBe(src);expect(editor.view.dom.querySelector('img')?.getAttribute('alt')).toBe(photo.alt);expect(editor.view.dom.textContent).not.toContain(time);
 });
 it('converts exact native thumbnail and preserves original source hash',()=>{
  const prepared=prepareForEditor(native,owner);expect(prepared.compatibility.editable).toBe(true);expect(prepared.html).toContain('data-weact-link-card="3"');expect(prepared.html).toContain(esc(src));expect(prepared.sourceSha256).toBe(createHash('sha256').update(native).digest('hex'));
  const editor=create(prepared.html);expect(editor.state.doc.firstChild?.attrs.thumbnail).toEqual(photo);expect(prepareForEditor(editor.getHTML(),owner).compatibility.editable).toBe(true);
 });
 it.each([wire,native])('requires current owner context for compatibility',html=>{
  expect(prepareForEditor(html).compatibility.editable).toBe(false);expect(prepareForEditor(html,{...owner,id:'wp:43'}).compatibility.editable).toBe(false);expect(prepareForEditor(html,{...owner,resource:'stories.press'}).compatibility.editable).toBe(html===native);
 });
 it.each([wire.replace('data-weact-link-card="3"','data-weact-link-card="2"'),wire.replace(` data-fetched-at="${time}"`,''),wire.replace('<figcaption></figcaption>','<figcaption>caption</figcaption>'),wire.replace('data-attachment="81"','data-attachment="82"'),wire.replace('</figcaption>','</figcaption><!--x-->'),wire.replace('<img ','<img class="x" '),wire.replace(figure,''),wire.replace(figure,figure+figure),wire.replace('detail_960','detail_1600'),native.replace('"id":81','"id":82'),native.replace('/42/81/','/43/81/'),native.replace('"weactLinkCard":3','"weactLinkCard": 3')])('protects invalid structure or native proof bytes',html=>expect(prepareForEditor(html,owner).compatibility.editable).toBe(false));
 it('preserves literal closing tags in quoted alt and nullable descriptions without scanning them as structure',()=>{
  const thumbnail={...photo,alt:'사진 </figure></aside> & \'설명\''};
  const editor=create({type:'doc',content:[{type:'cmsLinkCard',attrs:{url:'https://weact.org/',title:'위액트',description:null,fetchedAt:time,thumbnail}}]});
  const html=editor.getHTML();expect(prepareForEditor(html,owner).compatibility.editable).toBe(true);expect(create(html).state.doc.firstChild?.attrs.thumbnail).toEqual(thumbnail);expect(html).not.toContain('<p>');
 });
 it('keeps thumbnail nested inside the atom through a title-only node update',()=>{
  const editor=create(wire),node=editor.state.doc.firstChild!;
  editor.view.dispatch(editor.state.tr.setNodeMarkup(0,undefined,{...node.attrs,title:'수정한 제목'}));
  expect(editor.state.doc.firstChild?.attrs.thumbnail).toEqual(photo);expect(editor.getHTML()).toContain('<strong>수정한 제목</strong>');expect(prepareForEditor(editor.getHTML(),owner).compatibility.editable).toBe(true);
 });
 it('does not silently downgrade thumbnail without fetched metadata',()=>{
  const editor=create({type:'doc',content:[{type:'cmsLinkCard',attrs:{url:'https://weact.org/',title:'위액트',thumbnail:photo}}]});expect(()=>editor.getHTML()).toThrow();
 });
});
