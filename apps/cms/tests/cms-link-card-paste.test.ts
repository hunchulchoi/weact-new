import {afterEach,describe,expect,it} from 'vitest';
import {Editor} from '@tiptap/core';
import {TextSelection} from '@tiptap/pm/state';
import {buildExtensions} from '../src/lib/editor/extensions';
import {handleCmsLinkCardPaste} from '../src/lib/editor/cms-link-card-paste';
const editors:Editor[]=[];
function create(content='<p></p>'){const e=new Editor({extensions:buildExtensions(),content});editors.push(e);return e;}
function paste(text:string,html='',files:File[]=[]):ClipboardEvent{const event=new Event('paste',{bubbles:true,cancelable:true});Object.defineProperty(event,'clipboardData',{value:{types:html?['text/plain','text/html']:['text/plain'],files,items:files.map(file=>({kind:'file',type:file.type})),getData:(type:string)=>type==='text/plain'?text:type==='text/html'?html:''}});return event as ClipboardEvent;}
afterEach(()=>editors.splice(0).forEach(e=>e.destroy()));
describe('single public URL paste',()=>{
 it('replaces only an empty root paragraph with one card and preserves its following paragraph/cursor',()=>{
  const e=create('<p>앞 본문</p><p></p><p>뒤 본문</p>');const pos=e.state.doc.child(0).nodeSize;e.commands.setTextSelection(pos+1);const event=paste('https://weact.org/news');expect(handleCmsLinkCardPaste(e.view,event)).toBe(true);expect(e.getHTML()).toBe('<p>앞 본문</p><aside data-weact-link-card="1"><a href="https://weact.org/news"><strong>https://weact.org/news</strong><span>weact.org</span></a></aside><p></p><p>뒤 본문</p>');expect(e.state.selection.$from.parent.type.name).toBe('paragraph');expect(e.state.selection.$from.parent.content.size).toBe(0);expect(e.state.selection.from).toBe(pos+2);expect(event.defaultPrevented).toBe(true);
  expect(handleCmsLinkCardPaste(e.view,event)).toBe(true);expect(e.state.doc.content.childCount).toBe(4);
 });
 it('preserves active inline formatting for typing after the pasted card',()=>{
  const e=create();e.commands.toggleBold();e.commands.toggleItalic();const marks=e.state.storedMarks;expect(marks?.map(mark=>mark.type.name)).toEqual(['bold','italic']);
  expect(handleCmsLinkCardPaste(e.view,paste('https://weact.org/'))).toBe(true);expect(e.state.storedMarks).toEqual(marks);e.commands.insertContent('이어 쓰기');expect(e.getHTML()).toContain('<p><strong><em>이어 쓰기</em></strong></p>');
 });
 it('normalizes approved YouTube URLs without requesting titles or thumbnails',()=>{
  const e=create();expect(handleCmsLinkCardPaste(e.view,paste('https://youtu.be/Abcdef12_-3?t=2'))).toBe(true);expect(e.state.doc.firstChild?.attrs).toEqual({url:'https://www.youtube.com/watch?v=Abcdef12_-3',title:'https://www.youtube.com/watch?v=Abcdef12_-3',description:null,fetchedAt:null,thumbnail:null});
 });
 it.each(['https://weact.org/\n','https://weact.org/ https://weact.org/',' http://weact.org/','http://weact.org/','https://localhost/','https://weact.org:443/','https://youtube.com/channel/Abcdef12_-3','https://weact.org/'+ 'x'.repeat(301)])('leaves unsupported text untouched: %s',text=>{const e=create();const before=e.getHTML(),event=paste(text);expect(handleCmsLinkCardPaste(e.view,event)).toBe(false);expect(e.getHTML()).toBe(before);expect(event.defaultPrevented).toBe(false);});
 it('does not intercept HTML, files, range selections, populated or nested paragraphs',()=>{
  for(const content of ['<p>본문</p>','<h2></h2>','<ul><li><p></p></li></ul>','<blockquote><p></p></blockquote>']){const e=create(content);const before=e.getHTML();expect(handleCmsLinkCardPaste(e.view,paste('https://weact.org/'))).toBe(false);expect(e.getHTML()).toBe(before);}
  const e=create('<p>선택한 본문</p>');e.view.dispatch(e.state.tr.setSelection(TextSelection.create(e.state.doc,1,3)));expect(handleCmsLinkCardPaste(e.view,paste('https://weact.org/'))).toBe(false);const empty=create();expect(handleCmsLinkCardPaste(empty.view,paste('https://weact.org/','<p>https://weact.org/</p>'))).toBe(false);expect(handleCmsLinkCardPaste(empty.view,paste('https://weact.org/','',[new File(['a'],'a.png',{type:'image/png'})]))).toBe(false);
 });
 it('does not convert while busy, composing, readonly or inside an inert workspace',()=>{
  const e=create();expect(handleCmsLinkCardPaste(e.view,paste('https://weact.org/'),false)).toBe(false);Object.defineProperty(e.view,'composing',{get:()=>true,configurable:true});expect(handleCmsLinkCardPaste(e.view,paste('https://weact.org/'))).toBe(false);Object.defineProperty(e.view,'composing',{get:()=>false,configurable:true});e.setEditable(false);expect(handleCmsLinkCardPaste(e.view,paste('https://weact.org/'))).toBe(false);e.setEditable(true);e.view.dom.setAttribute('inert','');expect(handleCmsLinkCardPaste(e.view,paste('https://weact.org/'))).toBe(false);expect(e.getHTML()).toBe('<p></p>');
 });
 it('preserves literal default plaintext fallback through the actual paste pipeline without automatic links',()=>{
  for(const text of ['https://127.0.0.1/','https://weact.org:443/','https://weact.org/'+ 'x'.repeat(301),'https://youtube.com/channel/Abcdef12_-3']){const e=create();e.view.pasteText(text,paste(text));expect(e.state.doc.firstChild?.type.name).toBe('paragraph');expect(e.getText()).toBe(text);expect(e.getHTML()).not.toContain('<a');}
  const populated=create('<p>본문</p>');populated.view.pasteText('https://weact.org/',paste('https://weact.org/'));expect(populated.getHTML()).not.toContain('<aside');expect(populated.getHTML()).not.toContain('<a');expect(populated.getText()).toContain('본문');
  const html=create();html.view.pasteHTML('<p><a href="https://weact.org/">기존 링크</a></p>',paste('기존 링크','<p><a href="https://weact.org/">기존 링크</a></p>'));expect(html.getHTML()).toContain('<a href="https://weact.org/">기존 링크</a>');
 });
 it('delegates the installed plugin to the same scoped callback without changing default text',()=>{
  let enabled=false;const e=new Editor({extensions:buildExtensions({canPasteLinkCard:()=>enabled}),content:'<p></p>'});editors.push(e);const event=paste('https://weact.org/');expect(e.view.someProp('handlePaste',handler=>handler(e.view,event,undefined!))).toBeFalsy();enabled=true;expect(e.view.someProp('handlePaste',handler=>handler(e.view,event,undefined!))).toBe(true);expect(e.state.doc.firstChild?.type.name).toBe('cmsLinkCard');
 });
});
