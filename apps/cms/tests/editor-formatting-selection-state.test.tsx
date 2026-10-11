import {act,fireEvent,render,screen,waitFor,within} from '@testing-library/react';
import {afterEach,beforeAll,describe,expect,it,vi} from 'vitest';
import type {Editor} from '@tiptap/core';
import type {EditorDocument,EditorSaveInput} from '@/contracts/cms';
import {BlogEditor} from '@/components/blog-editor';

const holder=vi.hoisted(()=>({editor:null as Editor|null}));
vi.mock('@tiptap/react',async original=>{
 const real=await original<typeof import('@tiptap/react')>();
 return {...real,useEditor:(options:Parameters<typeof real.useEditor>[0])=>{const editor=real.useEditor(options);holder.editor=editor;return editor;}};
});
const doc:EditorDocument={id:'wp:10',source:'wordpress',sourceId:10,publicId:null,resource:'stories.rescue',title:'기존 글',status:'draft',category:'rescue',author:null,createdAt:null,modifiedAt:null,publishedAt:null,publicUrl:null,version:'sha256:'+'a'.repeat(64),operations:{view:true,edit:true,create:false,delete:false},html:'<p>한글 본문</p>',compatibility:{editable:true,warnings:[]}};
beforeAll(()=>{
 const rect={x:0,y:0,top:0,left:0,right:0,bottom:0,width:0,height:0,toJSON:()=>({})} as DOMRect;
 window.Range.prototype.getBoundingClientRect=()=>rect;
 window.Range.prototype.getClientRects=()=>({item:()=>null,length:0,[Symbol.iterator]:[][Symbol.iterator]}) as unknown as DOMRectList;
 document.elementFromPoint=()=>null;
});
afterEach(()=>{holder.editor=null;vi.restoreAllMocks();});
async function ready(){await waitFor(()=>expect(holder.editor).toBeTruthy());return holder.editor!;}
function tool(name:string){return within(screen.getByRole('toolbar',{name:'서식 도구'})).getByRole('button',{name});}
function select(editor:Editor,from=1,to=6){act(()=>{editor.commands.setTextSelection({from,to});});}
function selectText(editor:Editor,text:string){let from=-1;editor.state.doc.descendants((node,pos)=>{if(node.isText && node.text===text)from=pos;});expect(from).toBeGreaterThan(0);select(editor,from,from+text.length);}
function dirty(){fireEvent.change(screen.getByLabelText('제목'),{target:{value:'수정 제목'}});}
function capture(element:HTMLElement){const key=Object.keys(element).find(key=>key.startsWith('__reactProps$'))!;return (element as unknown as Record<string,{onClick:(event:{currentTarget:HTMLElement})=>void}>)[key].onClick;}

describe('existing formatting toolbar follows the current real editor selection',()=>{
 it.each([['굵게','bold'],['기울임','italic'],['· 목록','bulletList'],['1. 목록','orderedList']])('updates %s after removing it from an already dirty document',async(label,mark)=>{
  render(<BlogEditor initialDocument={doc}/>);const editor=await ready();select(editor);
  fireEvent.click(tool(label));expect(editor.isActive(mark)).toBe(true);expect(tool(label).getAttribute('aria-pressed')).toBe('true');
  fireEvent.click(tool(label));expect(editor.isActive(mark)).toBe(false);expect(tool(label).getAttribute('aria-pressed')).toBe('false');
 });
 it.each([['굵게','<strong>강조</strong>','bold'],['기울임','<em>강조</em>','italic'],['· 목록','<ul><li><p>강조</p></li></ul>','bulletList'],['1. 목록','<ol><li><p>강조</p></li></ol>','orderedList']])('updates %s when selection moves without modifying the body',async(label,marked,mark)=>{
  const html=marked.startsWith('<ul>') || marked.startsWith('<ol>')?marked+'<p>일반</p>':`<p>${marked}</p><p>일반</p>`;
  render(<BlogEditor initialDocument={{...doc,html}}/>);const editor=await ready();dirty();const before=editor.getHTML();
  selectText(editor,'강조');expect(editor.isActive(mark)).toBe(true);expect(tool(label).getAttribute('aria-pressed')).toBe('true');
  selectText(editor,'일반');expect(editor.isActive(mark)).toBe(false);expect(tool(label).getAttribute('aria-pressed')).toBe('false');expect(editor.getHTML()).toBe(before);
 });
 it('keeps the heading select synchronized through h2, h3 and paragraph changes',async()=>{
  render(<BlogEditor initialDocument={doc}/>);const editor=await ready();select(editor);const size=screen.getByRole('combobox',{name:'글자 크기'});
  for(const [value,tag] of [['h2','h2'],['h3','h3'],['p','p']]){fireEvent.change(size,{target:{value}});expect(editor.getHTML()).toContain(`<${tag}>한글 본문</${tag}>`);expect(size).toHaveProperty('value',value);}
 });
 it('shows the heading of the selected block without changing canonical HTML',async()=>{
  render(<BlogEditor initialDocument={{...doc,html:'<h2>큰제목</h2><h3>중제목</h3><p>본문</p>'}}/>);const editor=await ready();dirty();const html=editor.getHTML();
  for(const [text,value] of [['큰제목','h2'],['중제목','h3'],['본문','p']]){selectText(editor,text);expect(screen.getByRole('combobox',{name:'글자 크기'})).toHaveProperty('value',value);}
  expect(editor.getHTML()).toBe(html);
 });
 it('synchronizes all alignment buttons after multiple changes',async()=>{
  render(<BlogEditor initialDocument={doc}/>);const editor=await ready();select(editor);
  for(const [label,align] of [['가운데','center'],['오른쪽','right'],['왼쪽','left']]){fireEvent.click(tool(label));expect(editor.isActive({textAlign:align})).toBe(true);for(const other of ['왼쪽','가운데','오른쪽'])expect(tool(other).getAttribute('aria-pressed')).toBe(String(other===label));}
 });
 it('shows alignment of the selected paragraph without altering it',async()=>{
  render(<BlogEditor initialDocument={{...doc,html:'<p style="text-align:center">가운데문단</p><p style="text-align:right">오른쪽문단</p>'}}/>);const editor=await ready();dirty();const html=editor.getHTML();
  selectText(editor,'가운데문단');expect(tool('가운데').getAttribute('aria-pressed')).toBe('true');expect(tool('오른쪽').getAttribute('aria-pressed')).toBe('false');
  selectText(editor,'오른쪽문단');expect(tool('오른쪽').getAttribute('aria-pressed')).toBe('true');expect(tool('가운데').getAttribute('aria-pressed')).toBe('false');expect(editor.getHTML()).toBe(html);
 });
 it('reflects actual undo and redo and retains cursor marks for subsequent typing',async()=>{
  render(<BlogEditor initialDocument={doc}/>);const editor=await ready();select(editor);fireEvent.click(tool('굵게'));fireEvent.click(tool('기울임'));const html=editor.getHTML();
  act(()=>{editor.view.focus();fireEvent.keyDown(editor.view.dom,{key:'z',ctrlKey:true});});expect(editor.isActive('italic')).toBe(false);expect(tool('기울임').getAttribute('aria-pressed')).toBe('false');expect(tool('굵게').getAttribute('aria-pressed')).toBe('true');
  act(()=>fireEvent.keyDown(editor.view.dom,{key:'z',ctrlKey:true,shiftKey:true}));expect(editor.getHTML()).toBe(html);expect(tool('기울임').getAttribute('aria-pressed')).toBe('true');
  act(()=>editor.commands.setTextSelection(6));fireEvent.click(tool('기울임'));expect(tool('기울임').getAttribute('aria-pressed')).toBe('false');act(()=>editor.commands.insertContent(' 추가'));expect(editor.getHTML()).toBe('<p><strong><em>한글 본문</em> 추가</strong></p>');
 });
 it('updates existing link availability when selecting code or normal text',async()=>{
  render(<BlogEditor initialDocument={{...doc,html:'<p><code>코드</code> 일반</p>'}}/>);const editor=await ready();dirty();selectText(editor,'코드');expect(tool('링크')).toHaveProperty('disabled',true);
  selectText(editor,' 일반');expect(tool('링크')).toHaveProperty('disabled',false);
 });
 it('preserves existing IME and inert command guards',async()=>{
  render(<BlogEditor initialDocument={doc}/>);const editor=await ready();select(editor);const html=editor.getHTML(),selection=editor.state.selection.toJSON();
  fireEvent.compositionStart(editor.view.dom);for(const label of ['굵게','기울임','가운데','· 목록']){expect(tool(label)).toHaveProperty('disabled',true);fireEvent.click(tool(label));}expect(editor.getHTML()).toBe(html);expect(editor.state.selection.toJSON()).toEqual(selection);
  fireEvent.compositionEnd(editor.view.dom);editor.view.dom.parentElement!.setAttribute('inert','');fireEvent.click(tool('굵게'));expect(editor.getHTML()).toBe(html);editor.view.dom.parentElement!.removeAttribute('inert');fireEvent.click(tool('굵게'));expect(tool('굵게').getAttribute('aria-pressed')).toBe('true');
 });
 it('blocks formatting during save and preserves same-owner acknowledgment history',async()=>{
  let finish!:(value:EditorDocument)=>void;const save=vi.fn((_input:EditorSaveInput)=>new Promise<EditorDocument>(yes=>{finish=yes;}));
  render(<BlogEditor initialDocument={doc} onSave={save}/>);const editor=await ready();select(editor);fireEvent.click(tool('굵게'));const html=editor.getHTML();fireEvent.click(screen.getByRole('button',{name:'임시 저장'}));
  expect(tool('기울임')).toHaveProperty('disabled',true);fireEvent.click(tool('기울임'));expect(editor.getHTML()).toBe(html);
  await act(async()=>finish({...doc,html,version:'sha256:'+'b'.repeat(64)}));expect(tool('굵게').getAttribute('aria-pressed')).toBe('true');fireEvent.click(tool('실행 취소'));expect(editor.getHTML()).toBe(doc.html);expect(tool('굵게').getAttribute('aria-pressed')).toBe('false');
 });
 it.each(['owner','version','scope','permission'])('rejects old formatting callbacks after %s changes',async kind=>{
  const view=render(<BlogEditor initialDocument={doc} previewScopeToken="first"/>);const editor=await ready();select(editor);fireEvent.click(tool('굵게'));const old=tool('기울임'),click=capture(old);
  const next=kind==='owner'?{...doc,id:'wp:11',sourceId:11,html:'<p>다른 본문</p>'}:kind==='version'?{...doc,version:'sha256:'+'b'.repeat(64)}:kind==='permission'?{...doc,operations:{...doc.operations,edit:false}}:doc;
  view.rerender(<BlogEditor initialDocument={next} previewScopeToken={kind==='scope'?'second':'first'}/>);const html=editor.getHTML();act(()=>click({currentTarget:old}));expect(editor.getHTML()).toBe(html);
 });
});
