import {afterEach,describe,expect,it} from 'vitest';
import {Editor} from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import {buildExtensions} from '../src/lib/editor/extensions';
import {prepareForEditor} from '../src/server/content-compatibility';
import {CmsLinkCard} from '../src/lib/editor/cms-link-card';
const editors:Editor[]=[];
function create(content:string|object){const e=new Editor({extensions:[StarterKit,CmsLinkCard],content});editors.push(e);return e;}
afterEach(()=>{editors.splice(0).forEach(e=>e.destroy());});
const wire='<aside data-weact-link-card="1"><a href="https://weact.org/news?q=1&amp;b=2"><strong>위액트 &amp; 소식</strong><span>weact.org</span></a></aside>';
describe('canonical static CMS link card atom',()=>{
 it('renders exact wire and round trips without extra attrs or title flattening',()=>{
  const e=create({type:'doc',content:[{type:'cmsLinkCard',attrs:{url:'https://weact.org/news?q=1&b=2',title:'위액트 & 소식'}}]});expect(e.getHTML()).toBe(wire);expect(create(wire).getJSON()).toEqual(e.getJSON());
 });
 it('derives YouTube host from its canonical URL and escapes literal text',()=>{
  const e=create({type:'doc',content:[{type:'cmsLinkCard',attrs:{url:'https://www.youtube.com/watch?v=Abcdef12_-3',title:"위액트 '영상' & 구조"}}]});expect(e.getHTML()).toContain('<span>www.youtube.com</span>');expect(e.getHTML()).toContain('&amp; 구조');expect(create(e.getHTML()).getJSON()).toEqual(e.getJSON());
 });
 it('ignores malformed, unsafe, noncanonical or structurally mismatched cards',()=>{
  for(const html of [wire.replace('data-weact-link-card="1"','data-weact-link-card="2"'),wire.replace('<aside ','<aside class="x" '),wire.replace('<strong>','<strong onclick="x">'),wire.replace('<a ','<a target="_blank" '),wire.replace('weact.org</span>','fake.org</span>'),wire.replace('https://weact.org/news','http://weact.org/news'),wire.replace('<strong>위액트 &amp; 소식</strong>','<strong><em>위액트</em></strong>'),wire.replace('</span>','</span><img src="x">'),wire.replace('위액트 &amp; 소식',' 위액트 &amp; 소식 '),wire.replace('/news?q=1','/a/../news?q=1')]) {
   expect(create(html).getJSON().content?.some(n=>n.type==='cmsLinkCard'),html).toBe(false);
  }
 });
 it('reopens href-only converted links and saves only href again',()=>{
  const html='<p><a href="https://weact.org/news?q=1&amp;b=2">구조 &amp; 소식</a></p>';
  const prepared=prepareForEditor(html);expect(prepared.compatibility.editable).toBe(true);
  const e=new Editor({extensions:buildExtensions(),content:prepared.html});editors.push(e);expect(e.getHTML()).toBe(html);expect(prepareForEditor(e.getHTML()).compatibility.editable).toBe(true);
  const ordinary=new Editor({extensions:buildExtensions(),content:'<p>일반 링크</p>'});editors.push(ordinary);ordinary.commands.setTextSelection({from:1,to:6});ordinary.commands.setLink({href:'https://weact.org/'});expect(ordinary.getHTML()).toBe('<p><a href="https://weact.org/">일반 링크</a></p>');
 });
 it('keeps atom content external and prevents following a card link inside the editor',()=>{
  const e=create(wire);const node=e.state.doc.firstChild!;expect(node.isAtom).toBe(true);expect(node.content.size).toBe(0);
  const link=e.view.dom.querySelector('a')!;const event=new MouseEvent('click',{bubbles:true,cancelable:true});link.dispatchEvent(event);expect(event.defaultPrevented).toBe(true);
 });
});
