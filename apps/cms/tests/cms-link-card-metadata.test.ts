import {afterEach,describe,expect,it} from 'vitest';
import {Editor} from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import {validateLinkCardMetadata} from '../src/lib/link-card-metadata';
import {CmsLinkCard,parseCmsLinkCard} from '../src/lib/editor/cms-link-card';
const time='2026-10-10T06:00:00.000Z';
const editors:Editor[]=[];
function create(content:string|object){const editor=new Editor({extensions:[StarterKit,CmsLinkCard],content});editors.push(editor);return editor;}
afterEach(()=>editors.splice(0).forEach(editor=>editor.destroy()));
const v1='<aside data-weact-link-card="1"><a href="https://weact.org/"><strong>위액트</strong><span>weact.org</span></a></aside>';
const v2=(description:string|null='구조 &amp; 활동')=>`<aside data-weact-link-card="2" data-fetched-at="${time}"><a href="https://weact.org/"><strong>위액트</strong><span>weact.org</span>${description===null?'':`<p>${description}</p>`}</a></aside>`;
function parse(html:string){const div=document.createElement('div');div.innerHTML=html;return parseCmsLinkCard(div.firstElementChild as HTMLElement);}
describe('link card persisted metadata validation',()=>{
 it('keeps null/null v1 and timestamp-only v2 valid',()=>{
  expect(validateLinkCardMetadata(null,null)).toEqual({description:null,fetchedAt:null});
  expect(validateLinkCardMetadata(null,time)).toEqual({description:null,fetchedAt:time});
 });
 it('preserves NFD Unicode and maximum UTF16 description without normalization',()=>{
  for(const description of ['가 이야기','é & 구조', '가'.repeat(500),'😀'.repeat(250)])expect(validateLinkCardMetadata(description,time)).toEqual({description,fetchedAt:time});
 });
 it.each([undefined,0,[],{},'', ' 앞','뒤 ','두  칸','두\u00a0칸','a\tb','a\nb','a\rb','<text>','[gallery]','[foo x]','\u0000','\u0085','\u202e','\u2067','\ufffd','\ufdd0','\ufdef','\ufffe','\uffff','\u{1fffe}','\u{10ffff}','\ud800','가'.repeat(501),'😀'.repeat(251)])('rejects unsafe or noncanonical description %j',description=>expect(validateLinkCardMetadata(description,time)).toBeNull());
 it.each([undefined,0,{},'', '2026-10-10T06:00:00Z','2026-10-10T06:00:00.000+00:00','2026-02-30T06:00:00.000Z','2026-10-10T24:00:00.000Z','+010000-01-01T00:00:00.000Z','2026-10-10T06:00:60.000Z'])('rejects invalid timestamp %j',timestamp=>expect(validateLinkCardMetadata(null,timestamp)).toBeNull());
 it('requires time whenever description is present and supports Gregorian year zero',()=>{
  expect(validateLinkCardMetadata('설명',null)).toBeNull();expect(validateLinkCardMetadata(null,'0000-02-29T00:00:00.000Z')).not.toBeNull();
 });
});
describe('link card metadata atom roundtrip',()=>{
 it('retains v1 exact HTML and parser result',()=>{expect(create(v1).getHTML()).toBe(v1);expect(parse(v1)).toEqual({url:'https://weact.org/',title:'위액트'});});
 it.each(['구조 &amp; 활동',null])('reopens v2 exact HTML with nullable description %j',description=>{
  const html=v2(description),editor=create(html);expect(editor.state.doc.firstChild?.type.name).toBe('cmsLinkCard');expect(editor.getHTML()).toBe(html);expect(create(editor.getHTML()).getJSON()).toEqual(editor.getJSON());
  expect(editor.view.dom.querySelector('p')?.textContent??null).toBe(description===null?null:'구조 & 활동');expect(editor.view.dom.textContent).not.toContain(time);
 });
 it('renders escaped metadata from node attrs without flattening Unicode',()=>{
  const editor=create({type:'doc',content:[{type:'cmsLinkCard',attrs:{url:'https://weact.org/',title:'위액트',description:"가 & '설명'",fetchedAt:time}}]});expect(editor.getHTML()).toContain('<p>가 &amp; \'설명\'</p>');expect(create(editor.getHTML()).getJSON()).toEqual(editor.getJSON());
 });
 it.each([v2().replace(` data-fetched-at="${time}"`,''),v1.replace('data-weact-link-card="1"',`data-weact-link-card="1" data-fetched-at="${time}"`),v2(''),v2('<strong>설명</strong>'),v2().replace('<p>','<p class="x">'),v2().replace('</span>','</span><!-- extra -->'),v2().replace('</p>','</p><img src="x">'),v2(' 설명'),v2('[gallery]')])('rejects version/structure mutants',html=>expect(parse(html)).toBe(false));
});
