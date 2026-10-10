import {afterEach,beforeAll,expect,it,vi} from 'vitest';
import {act,fireEvent,render,screen,waitFor} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type {Editor} from '@tiptap/core';
import {TableMap} from '@tiptap/pm/tables';
import {BlogEditor} from '../src/components/blog-editor';
import type {EditorDocument,EditorSaveInput} from '../src/contracts/cms';
const holder=vi.hoisted(()=>({editor:null as Editor|null}));
vi.mock('@tiptap/react',async original=>{const real=await original<typeof import('@tiptap/react')>();return {...real,useEditor:(options:Parameters<typeof real.useEditor>[0])=>{const editor=real.useEditor(options);holder.editor=editor;return editor;}};});
const doc:EditorDocument={id:'wp:10',resource:'stories.rescue',source:'wordpress',sourceId:10,publicId:null,title:'초안',status:'draft',category:'rescue',author:null,createdAt:null,modifiedAt:null,publishedAt:null,publicUrl:null,version:'sha256:'+'a'.repeat(64),operations:{view:true,create:false,edit:true,delete:false},compatibility:{editable:true,warnings:[]},html:'<p>기존 본문</p>'};
beforeAll(()=>{const rect={x:0,y:0,top:0,left:0,right:0,bottom:0,width:0,height:0,toJSON:()=>({})} as DOMRect;window.Range.prototype.getBoundingClientRect=()=>rect;window.Range.prototype.getClientRects=()=>({item:()=>null,length:0,[Symbol.iterator]:[][Symbol.iterator]}) as unknown as DOMRectList;document.elementFromPoint=()=>null;});
afterEach(()=>{holder.editor=null;vi.restoreAllMocks();});
it('inserts canonical tables and offers fixed Korean row/column/header/merge/split/delete controls',async()=>{
 const save=vi.fn(async(input:EditorSaveInput)=>({...doc,html:input.html}));render(<BlogEditor initialDocument={doc} onSave={save}/>);await waitFor(()=>expect(holder.editor).toBeTruthy());await userEvent.click(screen.getByRole('button',{name:'표'}));await userEvent.click(screen.getByRole('button',{name:'표 넣기'}));
 await waitFor(()=>expect(document.querySelector('.ProseMirror table[data-weact-table="1"]')).toBeTruthy());const group=screen.getByRole('group',{name:'표 편집'});expect(document.querySelector('.be-sticky')?.contains(group)).toBe(true);
 for(const name of ['행 위에 추가','행 아래에 추가','행 삭제','열 왼쪽에 추가','열 오른쪽에 추가','열 삭제','셀 병합','셀 분할','머리글 행','머리글 열','머리글 셀','표 삭제'])expect(screen.getByRole('button',{name})).toBeTruthy();
 await userEvent.click(screen.getByRole('button',{name:'행 아래에 추가'}));expect(document.querySelectorAll('.ProseMirror tr')).toHaveLength(4);await userEvent.click(screen.getByRole('button',{name:'열 오른쪽에 추가'}));expect(document.querySelector('.ProseMirror tr')?.children).toHaveLength(4);
 await userEvent.click(screen.getByRole('button',{name:'머리글 행'}));await userEvent.click(screen.getByRole('button',{name:'임시 저장'}));expect(save.mock.calls[0]![0].html).toContain('data-weact-table="1"');expect(save.mock.calls[0]![0].html).not.toMatch(/colgroup|colwidth|style=/);expect(save.mock.calls[0]![0].html).toContain('기존 본문');
 await userEvent.click(screen.getByRole('button',{name:'표 삭제'}));expect(document.querySelector('.ProseMirror table')).toBeNull();expect(screen.queryByRole('group',{name:'표 편집'})).toBeNull();
});
it('merges and splits selected cells and retains exact table contents after failed saves',async()=>{
 const save=vi.fn(async()=>{throw new Error('failed');});render(<BlogEditor initialDocument={doc} onSave={save}/>);await waitFor(()=>expect(holder.editor).toBeTruthy());await userEvent.click(screen.getByRole('button',{name:'표'}));await userEvent.click(screen.getByRole('button',{name:'표 넣기'}));
 const editor=holder.editor!;let pos=0;editor.state.doc.forEach((node,offset)=>{if(node.type.name==='table')pos=offset;});const map=TableMap.get(editor.state.doc.nodeAt(pos)!);
 act(()=>{editor.commands.setCellSelection({anchorCell:pos+1+map.map[0]!,headCell:pos+1+map.map[1]!});});await userEvent.click(screen.getByRole('button',{name:'셀 병합'}));expect(document.querySelector('.ProseMirror th')?.getAttribute('colspan')).toBe('2');await userEvent.click(screen.getByRole('button',{name:'셀 분할'}));expect(document.querySelector('.ProseMirror th')?.getAttribute('colspan')).toBe('1');
 const before=editor.getHTML();await userEvent.click(screen.getByRole('button',{name:'임시 저장'}));await waitFor(()=>expect(save).toHaveBeenCalled());expect(editor.getHTML()).toBe(before);expect(document.querySelector('.be-status')?.textContent).toContain('저장하지 않은 변경');
});
it('locks table structure during IME/save and disables unsupported cell formats',async()=>{
 let finish!:(saved:EditorDocument)=>void;const save=vi.fn((input:EditorSaveInput)=>new Promise<EditorDocument>(resolve=>{finish=resolve;}));render(<BlogEditor initialDocument={doc} onSave={save}/>);await waitFor(()=>expect(holder.editor).toBeTruthy());await userEvent.click(screen.getByRole('button',{name:'표'}));await userEvent.click(screen.getByRole('button',{name:'표 넣기'}));
 for(const name of ['왼쪽','가운데','오른쪽','· 목록','1. 목록','링크'])expect(screen.getByRole('button',{name})).toHaveProperty('disabled',true);expect(screen.getByLabelText('글자 크기')).toHaveProperty('disabled',true);expect(screen.getByRole('button',{name:'표'})).toHaveProperty('disabled',true);
 fireEvent.compositionStart(document.querySelector('.ProseMirror')!);expect(screen.getByRole('button',{name:'행 아래에 추가'})).toHaveProperty('disabled',true);fireEvent.compositionEnd(document.querySelector('.ProseMirror')!);await userEvent.click(screen.getByRole('button',{name:'임시 저장'}));expect(screen.getByRole('button',{name:'행 아래에 추가'})).toHaveProperty('disabled',true);await act(async()=>finish({...doc,html:holder.editor!.getHTML()}));expect(screen.getByRole('button',{name:'행 아래에 추가'})).toHaveProperty('disabled',false);
});
it('preserves a protected legacy table read-only and exposes no mutation controls',()=>{
 const legacy='<table><tbody><tr><td><p>레거시 내용</p></td></tr></tbody></table>';render(<BlogEditor initialDocument={{...doc,html:legacy,compatibility:{editable:false,warnings:['원문 표 보호']}}}/>);expect(document.querySelector('.be-legacy table')?.textContent).toBe('레거시 내용');expect(screen.queryByRole('group',{name:'표 편집'})).toBeNull();expect(screen.queryByRole('button',{name:'표'})).toBeNull();
});
it('preserves actual BlogEditor cell whitespace, literal newline and explicit br on save/reopen',async()=>{
 const plain='  앞\t중간  끝\n다음  ';
 const html='<table data-weact-table="1"><tbody><tr><td colspan="1" rowspan="1"><p>'+plain+'<br> 마지막\t </p></td></tr></tbody></table>';
 const save=vi.fn(async(input:EditorSaveInput)=>({...doc,html:input.html}));const view=render(<BlogEditor initialDocument={{...doc,html}} onSave={save}/>);
 await waitFor(()=>expect(holder.editor).toBeTruthy());expect(holder.editor!.state.doc.firstChild?.firstChild?.firstChild?.firstChild?.textContent).toBe(plain+' 마지막\t ');expect(holder.editor!.state.doc.firstChild?.firstChild?.firstChild?.firstChild?.content.content.some(node=>node.type.name==='hardBreak')).toBe(true);
 await userEvent.click(screen.getByRole('button',{name:'임시 저장'}));await waitFor(()=>expect(save).toHaveBeenCalledOnce());const serialized=save.mock.calls[0]![0].html;expect(serialized).toBe(html);const json=holder.editor!.getJSON();view.unmount();
 render(<BlogEditor initialDocument={{...doc,html:serialized}} onSave={save}/>);await waitFor(()=>expect(holder.editor?.getJSON()).toEqual(json));expect(holder.editor!.getHTML()).toBe(serialized);
});
