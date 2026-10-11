import {StrictMode} from 'react';
import {act,fireEvent,render,screen,waitFor,within} from '@testing-library/react';
import {afterEach,beforeAll,expect,it,vi} from 'vitest';
import type {Editor} from '@tiptap/core';
import type {EditorDocument} from '@/contracts/cms';
import {BlogEditor} from '@/components/blog-editor';
const holder=vi.hoisted(()=>({editor:null as Editor|null}));
vi.mock('@tiptap/react',async original=>{const real=await original<typeof import('@tiptap/react')>();return {...real,useEditor:(options:Parameters<typeof real.useEditor>[0])=>{const editor=real.useEditor(options);holder.editor=editor;return editor;}};});
const doc:EditorDocument={id:'wp:10',source:'wordpress',sourceId:10,publicId:null,resource:'stories.rescue',title:'원래 글',status:'draft',category:'rescue',author:null,createdAt:null,modifiedAt:null,publishedAt:null,publicUrl:null,version:'sha256:'+'a'.repeat(64),operations:{view:true,create:false,edit:true,delete:false},html:'<p>한글 본문</p>',compatibility:{editable:true,warnings:[]}};
beforeAll(()=>{const rect={x:0,y:0,top:0,left:0,right:0,bottom:0,width:0,height:0,toJSON:()=>({})} as DOMRect;window.Range.prototype.getBoundingClientRect=()=>rect;window.Range.prototype.getClientRects=()=>({item:()=>null,length:0,[Symbol.iterator]:[][Symbol.iterator]}) as unknown as DOMRectList;document.elementFromPoint=()=>null;});
afterEach(()=>{holder.editor=null;vi.restoreAllMocks();});
async function ready(){await waitFor(()=>expect(holder.editor).toBeTruthy());const editor=holder.editor!;act(()=>editor.commands.setTextSelection({from:1,to:6}));return editor;}
function toolbar(){return screen.getByRole('toolbar',{name:'서식 도구'});}
function button(name:string){return within(toolbar()).getByRole('button',{name});}
it('preserves body, selection, stored marks and history when formatting is clicked during composition',async()=>{const dirty=vi.fn();render(<BlogEditor initialDocument={doc} onDirtyChange={dirty}/>);const editor=await ready(),html=editor.getHTML(),selection=editor.state.selection.toJSON(),marks=editor.state.storedMarks,undo=editor.can().undo();fireEvent.compositionStart(editor.view.dom);fireEvent.click(button('굵게'));fireEvent.change(within(toolbar()).getByRole('combobox',{name:'글자 크기'}),{target:{value:'h2'}});fireEvent.click(button('· 목록'));expect(editor.getHTML()).toBe(html);expect(editor.state.selection.toJSON()).toEqual(selection);expect(editor.state.storedMarks).toEqual(marks);expect(editor.can().undo()).toBe(undo);expect(dirty).not.toHaveBeenCalledWith(true);});
it('rejects an old formatting callback after same editor changes owner',async()=>{const view=render(<BlogEditor initialDocument={doc} previewScopeToken="actor1"/>),editor=await ready(),old=button('굵게'),key=Object.keys(old).find(k=>k.startsWith('__reactProps$'))!;const click=(old as unknown as Record<string,{onClick:(event:{currentTarget:HTMLElement})=>void}>)[key].onClick;view.rerender(<BlogEditor initialDocument={{...doc,id:'wp:11',sourceId:11,html:'<p>새 소유자</p>'}} previewScopeToken="actor2"/>);await waitFor(()=>expect(editor.getHTML()).toBe('<p>새 소유자</p>'));act(()=>editor.commands.setTextSelection({from:1,to:5}));const html=editor.getHTML();act(()=>click({currentTarget:old}));expect(editor.getHTML()).toBe(html);expect(editor.can().undo()).toBe(false);});
it('blocks formatting on an externally inert editor without resetting the current selection',async()=>{render(<BlogEditor initialDocument={doc}/>);const editor=await ready(),html=editor.getHTML(),selection=editor.state.selection.toJSON();editor.view.dom.parentElement!.setAttribute('inert','');fireEvent.click(button('기울임'));fireEvent.click(button('가운데'));expect(editor.getHTML()).toBe(html);expect(editor.state.selection.toJSON()).toEqual(selection);});

function captured(element:HTMLElement){const key=Object.keys(element).find(k=>k.startsWith('__reactProps$'))!;return (element as unknown as Record<string,{onClick:(event:{currentTarget:HTMLElement})=>void}>)[key].onClick;}
it.each(['resource','source','scope','version','view','edit','compatibility'])('rejects captured formatting after %s authority changes',async kind=>{
 const view=render(<BlogEditor initialDocument={doc} previewScopeToken="first"/>),editor=await ready(),old=button('굵게'),click=captured(old);
 const next:EditorDocument=kind==='resource'?{...doc,resource:'stories.press',category:'press'}:kind==='source'?{...doc,source:'domain'}:kind==='version'?{...doc,version:'sha256:'+'b'.repeat(64)}:kind==='view'?{...doc,operations:{...doc.operations,view:false,edit:false}}:kind==='edit'?{...doc,operations:{...doc.operations,edit:false}}:kind==='compatibility'?{...doc,compatibility:{editable:false,warnings:['보호된 본문']}}:doc;
 view.rerender(<BlogEditor initialDocument={next} previewScopeToken={kind==='scope'?'second':'first'}/>);
 const html=editor.getHTML(),selection=editor.state.selection.toJSON();act(()=>click({currentTarget:old}));expect(editor.getHTML()).toBe(html);expect(editor.state.selection.toJSON()).toEqual(selection);expect(editor.can().undo()).toBe(false);
});
it.each(['title','native'])('keeps every basic control inactive during %s composition and resumes afterward',async kind=>{
 render(<BlogEditor initialDocument={doc}/>);const editor=await ready();
 if(kind==='title')fireEvent.compositionStart(screen.getByLabelText('제목'));else Object.defineProperty(editor.view,'composing',{configurable:true,value:true});
 const html=editor.getHTML(),selection=editor.state.selection.toJSON();
 for(const name of ['굵게','기울임','왼쪽','가운데','오른쪽','· 목록','1. 목록'])fireEvent.click(button(name));
 fireEvent.change(within(toolbar()).getByRole('combobox',{name:'글자 크기'}),{target:{value:'h3'}});
 expect(editor.getHTML()).toBe(html);expect(editor.state.selection.toJSON()).toEqual(selection);expect(editor.can().undo()).toBe(false);
 if(kind==='title')fireEvent.compositionEnd(screen.getByLabelText('제목'));else Object.defineProperty(editor.view,'composing',{configurable:true,value:false});
 fireEvent.click(button('굵게'));expect(editor.getHTML()).toContain('<strong>한글 본문</strong>');
});
it.each(['toolbar-inert','toolbar-disabled','editor-disabled'])('rejects actual %s DOM boundary, then permits the same current control after removal',async kind=>{
 render(<BlogEditor initialDocument={doc}/>);const editor=await ready(),target=kind==='editor-disabled'?editor.view.dom:toolbar(),attribute=kind==='toolbar-inert'?'inert':'aria-disabled';target.setAttribute(attribute,attribute==='inert'?'':'true');
 fireEvent.click(button('굵게'));expect(editor.getHTML()).toBe(doc.html);target.removeAttribute(attribute);fireEvent.click(button('굵게'));expect(editor.getHTML()).toContain('<strong>');
});
it('keeps ordinary formatting and undo/redo after StrictMode and same-owner version acknowledgment',async()=>{
 const view=render(<StrictMode><BlogEditor initialDocument={doc}/></StrictMode>),editor=await ready();fireEvent.click(button('굵게'));const html=editor.getHTML();expect(html).toContain('<strong>');
 view.rerender(<StrictMode><BlogEditor initialDocument={{...doc,version:'sha256:'+'b'.repeat(64)}}/></StrictMode>);expect(editor.getHTML()).toBe(html);fireEvent.click(button('실행 취소'));expect(editor.getHTML()).toBe(doc.html);fireEvent.click(button('다시 실행'));expect(editor.getHTML()).toBe(html);
 fireEvent.change(within(toolbar()).getByRole('combobox',{name:'글자 크기'}),{target:{value:'h2'}});expect(editor.getHTML()).toContain('<h2>');fireEvent.change(within(toolbar()).getByRole('combobox',{name:'글자 크기'}),{target:{value:'p'}});fireEvent.click(button('가운데'));expect(editor.getHTML()).toContain('text-align: center');fireEvent.click(button('1. 목록'));expect(editor.getHTML()).toContain('<ol>');
});
it('blocks toolbar commands during save while preserving normal engine typing and its undo history',async()=>{
 let finish!:(value:EditorDocument)=>void;const save=vi.fn(()=>new Promise<EditorDocument>(resolve=>finish=resolve));render(<BlogEditor initialDocument={doc} onSave={save}/>);const editor=await ready();fireEvent.click(screen.getByRole('button',{name:'임시 저장'}));expect(save).toHaveBeenCalledTimes(1);
 for(const name of ['굵게','기울임','왼쪽','가운데','오른쪽','· 목록','1. 목록']){expect(button(name)).toHaveProperty('disabled',true);fireEvent.click(button(name));}expect(editor.getHTML()).toBe(doc.html);
 act(()=>editor.view.dispatch(editor.state.tr.insertText('이어쓰기',editor.state.doc.content.size-1)));const html=editor.getHTML();await act(async()=>finish({...doc,version:'sha256:'+'b'.repeat(64)}));expect(editor.getHTML()).toBe(html);expect(editor.can().undo()).toBe(true);expect(button('굵게')).toHaveProperty('disabled',false);
});
it('allows inline marks inside a valid table but blocks block-format commands without changing table HTML',async()=>{
 render(<BlogEditor initialDocument={doc}/>);const editor=await ready();act(()=>{editor.commands.insertTable({rows:2,cols:2,withHeaderRow:true});editor.commands.insertContent('표 안');});
 fireEvent.click(button('굵게'));expect(editor.isActive('bold')).toBe(true);const html=editor.getHTML();for(const name of ['왼쪽','가운데','오른쪽','· 목록','1. 목록']){expect(button(name)).toHaveProperty('disabled',true);fireEvent.click(button(name));}expect(within(toolbar()).getByRole('combobox',{name:'글자 크기'})).toHaveProperty('disabled',true);expect(editor.getHTML()).toBe(html);expect(html).toContain('data-weact-table="1"');
});
it('rejects a captured callback after unmount without dispatching into the old editor',async()=>{
 const view=render(<BlogEditor initialDocument={doc}/>),editor=await ready(),old=button('굵게'),click=captured(old),dispatch=vi.spyOn(editor.view,'dispatch');view.unmount();dispatch.mockClear();act(()=>click({currentTarget:old}));expect(dispatch).not.toHaveBeenCalled();
});
