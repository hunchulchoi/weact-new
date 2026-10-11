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
function capture(element:HTMLElement){const key=Object.keys(element).find(key=>key.startsWith('__reactProps$'))!;return (element as unknown as Record<string,{onClick:(event:{currentTarget:HTMLElement})=>void}>)[key].onClick;}

describe('Korean controls for existing native-supported inline marks',()=>{
 it.each([['밑줄','underline','u'],['취소선','strike','s']])('applies and removes %s on the real selected text',async(label,mark,tag)=>{
  render(<BlogEditor initialDocument={doc}/>);const editor=await ready();select(editor);
  const button=tool(label);expect(button.getAttribute('aria-pressed')).toBe('false');
  fireEvent.click(button);expect(editor.isActive(mark)).toBe(true);expect(editor.getHTML()).toBe(`<p><${tag}>한글 본문</${tag}></p>`);expect(button.getAttribute('aria-pressed')).toBe('true');
  fireEvent.click(button);expect(editor.getHTML()).toBe(doc.html);expect(button.getAttribute('aria-pressed')).toBe('false');
 });
 it('removes imported underline and strike separately without losing linked or bold text',async()=>{
  const imported={...doc,html:'<p><strong><u><s><a href="https://weact.org/">한글 본문</a></s></u></strong></p>'};
  render(<BlogEditor initialDocument={imported}/>);const editor=await ready();select(editor);
  expect(tool('밑줄').getAttribute('aria-pressed')).toBe('true');expect(tool('취소선').getAttribute('aria-pressed')).toBe('true');
  fireEvent.click(tool('밑줄'));expect(editor.isActive('underline')).toBe(false);expect(editor.isActive('strike')).toBe(true);expect(editor.isActive('bold')).toBe(true);expect(editor.getHTML()).toContain('href="https://weact.org/"');
  fireEvent.click(tool('취소선'));expect(editor.isActive('strike')).toBe(false);expect(editor.isActive('bold')).toBe(true);expect(editor.getText()).toBe('한글 본문');
 });
 it('updates pressed state as the selection moves and retains cursor marks for following typing',async()=>{
  render(<BlogEditor initialDocument={{...doc,html:'<p><u>한글</u> 본문</p>'}}/>);const editor=await ready();select(editor,1,3);
  expect(tool('밑줄').getAttribute('aria-pressed')).toBe('true');select(editor,4,6);expect(tool('밑줄').getAttribute('aria-pressed')).toBe('false');
  act(()=>editor.commands.setTextSelection(6));fireEvent.click(tool('밑줄'));act(()=>editor.commands.insertContent(' 추가'));
  expect(editor.getHTML()).toContain('<u> 추가</u>');expect(editor.getText()).toBe('한글 본문 추가');
 });
 it('restores the same marked bytes through actual undo and redo',async()=>{
  render(<BlogEditor initialDocument={doc}/>);const editor=await ready();select(editor);fireEvent.click(tool('밑줄'));fireEvent.click(tool('취소선'));const html=editor.getHTML();
  fireEvent.click(tool('실행 취소'));expect(editor.isActive('strike')).toBe(false);expect(editor.isActive('underline')).toBe(true);fireEvent.click(tool('실행 취소'));expect(editor.getHTML()).toBe(doc.html);fireEvent.click(tool('다시 실행'));fireEvent.click(tool('다시 실행'));expect(editor.getHTML()).toBe(html);
 });
 it('saves existing marks through the ordinary save-only path without altering publication',async()=>{
  const saveOnly={...doc,status:'publish' as const,editingScope:'save-only' as const};
  const save=vi.fn(async(input:EditorSaveInput)=>({...saveOnly,html:input.html,version:'sha256:'+'b'.repeat(64)}));
  render(<BlogEditor initialDocument={saveOnly} onSave={save}/>);const editor=await ready();select(editor);fireEvent.click(tool('밑줄'));fireEvent.click(tool('취소선'));const html=editor.getHTML();
  fireEvent.click(screen.getByRole('button',{name:'저장'}));await waitFor(()=>expect(save).toHaveBeenCalledTimes(1));
  expect(save.mock.calls[0]![0].html).toBe(html);expect(save.mock.calls[0]![0].intent).toBe('save');expect(Object.hasOwn(save.mock.calls[0]![0],'featuredMedia')).toBe(false);expect(editor.getText()).toBe('한글 본문');
 });
 it.each(['밑줄','취소선'])('blocks %s during composition and resumes after it ends',async label=>{
  render(<BlogEditor initialDocument={doc}/>);const editor=await ready();select(editor);const html=editor.getHTML(),selection=editor.state.selection.toJSON();
  fireEvent.compositionStart(editor.view.dom);expect(tool(label)).toHaveProperty('disabled',true);fireEvent.click(tool(label));expect(editor.getHTML()).toBe(html);expect(editor.state.selection.toJSON()).toEqual(selection);
  fireEvent.compositionEnd(editor.view.dom);fireEvent.click(tool(label));expect(editor.getHTML()).not.toBe(html);
 });
 it('blocks formatting while a save is pending without losing current marks',async()=>{
  let finish!:(value:EditorDocument)=>void;const save=vi.fn((_input:EditorSaveInput)=>new Promise<EditorDocument>(yes=>{finish=yes;}));
  render(<BlogEditor initialDocument={doc} onSave={save}/>);const editor=await ready();select(editor);fireEvent.click(tool('밑줄'));const html=editor.getHTML();fireEvent.click(screen.getByRole('button',{name:'임시 저장'}));
  expect(tool('밑줄')).toHaveProperty('disabled',true);expect(tool('취소선')).toHaveProperty('disabled',true);fireEvent.click(tool('취소선'));expect(editor.getHTML()).toBe(html);
  await act(async()=>finish({...doc,html,version:'sha256:'+'b'.repeat(64)}));expect(tool('취소선')).toHaveProperty('disabled',false);
 });
 it('does not change inert content or its selection',async()=>{
  render(<BlogEditor initialDocument={doc}/>);const editor=await ready();select(editor);const selection=editor.state.selection.toJSON();editor.view.dom.parentElement!.setAttribute('inert','');
  fireEvent.click(tool('밑줄'));fireEvent.click(tool('취소선'));expect(editor.getHTML()).toBe(doc.html);expect(editor.state.selection.toJSON()).toEqual(selection);
 });
 it.each(['owner','version','scope','permission'])('rejects captured mark callbacks after %s changes',async kind=>{
  const view=render(<BlogEditor initialDocument={doc} previewScopeToken="first"/>);const editor=await ready();select(editor);const old=tool('밑줄'),click=capture(old);
  const next=kind==='owner'?{...doc,id:'wp:11',sourceId:11,html:'<p>다른 본문</p>'}:kind==='version'?{...doc,version:'sha256:'+'b'.repeat(64)}:kind==='permission'?{...doc,operations:{...doc.operations,edit:false}}:doc;
  view.rerender(<BlogEditor initialDocument={next} previewScopeToken={kind==='scope'?'second':'first'}/>);const html=editor.getHTML();act(()=>click({currentTarget:old}));expect(editor.getHTML()).toBe(html);
 });
 it('has no editable mark controls for a read-only document',async()=>{
  render(<BlogEditor initialDocument={{...doc,operations:{...doc.operations,edit:false}}}/>);await ready();expect(screen.queryByRole('button',{name:'밑줄'})).toBeNull();expect(screen.queryByRole('button',{name:'취소선'})).toBeNull();
 });
});
