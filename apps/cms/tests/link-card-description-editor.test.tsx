import {afterEach,beforeAll,it,expect,vi} from 'vitest';
import {act,fireEvent,render,screen,waitFor} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type {Editor} from '@tiptap/core';
import {BlogEditor} from '@/components/blog-editor';
import type {EditorDocument,EditorSaveInput} from '@/contracts/cms';
const holder=vi.hoisted(()=>({editor:null as Editor|null}));
vi.mock('@tiptap/react',async original=>{const real=await original<typeof import('@tiptap/react')>();return {...real,useEditor:(...args:Parameters<typeof real.useEditor>)=>{const editor=real.useEditor(...args);holder.editor=editor;return editor;}};});
const time='2026-10-10T06:00:00.000Z';
const doc:EditorDocument={id:'wp:10',resource:'stories.rescue',source:'wordpress',sourceId:10,publicId:null,title:'본문 제목',status:'draft',category:'rescue',author:null,createdAt:null,modifiedAt:null,publishedAt:null,publicUrl:null,version:'sha256:'+'a'.repeat(64),operations:{view:true,create:false,edit:true,delete:false},compatibility:{editable:true,warnings:[]},html:'<aside data-weact-link-card="2" data-fetched-at="'+time+'"><a href="https://weact.org/story"><strong>수동 제목</strong><span>weact.org</span><p>원래 설명</p></a></aside><p>주변 본문</p>'};
beforeAll(()=>{const rect={x:0,y:0,top:0,left:0,right:0,bottom:0,width:0,height:0,toJSON:()=>({})} as DOMRect;window.Range.prototype.getBoundingClientRect=()=>rect;window.Range.prototype.getClientRects=()=>({item:()=>null,length:0,[Symbol.iterator]:[][Symbol.iterator]}) as unknown as DOMRectList;document.elementFromPoint=()=>null;});
afterEach(()=>{holder.editor=null;vi.restoreAllMocks();});
async function select(){await waitFor(()=>expect(holder.editor).toBeTruthy());act(()=>{holder.editor!.commands.setNodeSelection(0);});}
it('connects local description editing without a metadata provider and saves through the existing body',async()=>{
 const save=vi.fn(async(input:EditorSaveInput)=>({...doc,html:input.html,version:'sha256:'+'b'.repeat(64)}));render(<BlogEditor initialDocument={doc} onSave={save}/>);await select();
 fireEvent.change(screen.getByLabelText('선택한 카드 설명'),{target:{value:'직접 작성한 설명'}});await userEvent.click(screen.getByRole('button',{name:'설명 적용'}));expect(save).not.toHaveBeenCalled();
 expect(holder.editor!.getHTML()).toContain('직접 작성한 설명');expect(holder.editor!.state.doc.nodeAt(0)!.attrs).toMatchObject({title:'수동 제목',url:'https://weact.org/story',fetchedAt:time});
 await userEvent.click(screen.getByRole('button',{name:'임시 저장'}));expect(save).toHaveBeenCalledOnce();expect(save.mock.calls[0]![0].html).toContain('직접 작성한 설명');expect(save.mock.calls[0]![0].html).toContain('주변 본문');
});
it('keeps manually written description through metadata refresh until explicit proposal acceptance',async()=>{
 const lookup=vi.fn(async()=>({url:'https://weact.org/story',title:'원격 제목',description:'원격 설명',source:'weact.org',provider:'web' as const,videoId:null,fetchedAt:'2026-10-11T06:00:00.000Z'}));render(<BlogEditor initialDocument={doc} onLinkMetadata={lookup}/>);await select();
 fireEvent.change(screen.getByLabelText('선택한 카드 설명'),{target:{value:'보존할 수동 설명'}});await userEvent.click(screen.getByRole('button',{name:'설명 적용'}));await userEvent.click(screen.getByRole('button',{name:'링크 정보 가져오기'}));await screen.findByRole('button',{name:'가져온 설명 적용'});
 expect(holder.editor!.state.doc.nodeAt(0)!.attrs.description).toBe('보존할 수동 설명');expect(holder.editor!.state.doc.nodeAt(0)!.attrs.title).toBe('수동 제목');expect(lookup).toHaveBeenCalledOnce();
});
it('does not apply a description draft after menu edit permission is revoked',async()=>{
 const v=render(<BlogEditor initialDocument={doc}/>);await select();fireEvent.change(screen.getByLabelText('선택한 카드 설명'),{target:{value:'이전 초안'}});const button=screen.getByRole('button',{name:'설명 적용'});v.rerender(<BlogEditor initialDocument={{...doc,operations:{...doc.operations,edit:false}}}/>);fireEvent.click(button);expect(holder.editor!.getHTML()).not.toContain('이전 초안');
});
