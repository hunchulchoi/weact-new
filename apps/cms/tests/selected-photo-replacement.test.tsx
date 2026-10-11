import {afterEach,beforeAll,describe,it,expect,vi} from 'vitest';
import {act,fireEvent,render,screen,waitFor,within} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type {Editor} from '@tiptap/core';
import {BlogEditor} from '@/components/blog-editor';
import {SelectedPhotoReplacement} from '@/components/SelectedPhotoReplacement';
import type {EditorDocument,EditorSaveInput} from '@/contracts/cms';
import type {CmsMediaLibraryItem} from '@/contracts/media-library';
const holder=vi.hoisted(()=>({editor:null as Editor|null}));
vi.mock('@tiptap/react',async original=>{const real=await original<typeof import('@tiptap/react')>();return {...real,useEditor:(...args:Parameters<typeof real.useEditor>)=>{const editor=real.useEditor(...args);holder.editor=editor;return editor;}};});
const owner={resource:'stories.rescue',id:'wp:10'};
function asset(id:number):CmsMediaLibraryItem{const identity={...owner,attachment:id,uuid:'a1421946-9047-4c01-b648-994433365967',version:1,sha:'b'.repeat(64)};return {id,alt:'사진 ALT '+id,caption:'사진 설명 '+id,width:640,height:480,thumbnail:{...identity,variant:'card_320'},image:{...identity,variant:'detail_960'}};}
const doc:EditorDocument={...owner,source:'wordpress',sourceId:10,publicId:null,title:'원래 제목',status:'draft',category:'rescue',author:null,createdAt:null,modifiedAt:null,publishedAt:null,publicUrl:null,version:'sha256:'+'a'.repeat(64),operations:{view:true,create:false,edit:true,delete:false},compatibility:{editable:true,warnings:[]},html:'<p>기존 본문</p>'};
const library={...owner,page:1,perPage:20,total:1,hasMore:false,items:[asset(5)]};
beforeAll(()=>{const rect={x:0,y:0,top:0,left:0,right:0,bottom:0,width:0,height:0,toJSON:()=>({})} as DOMRect;window.Range.prototype.getBoundingClientRect=()=>rect;window.Range.prototype.getClientRects=()=>({item:()=>null,length:0,[Symbol.iterator]:[][Symbol.iterator]}) as unknown as DOMRectList;document.elementFromPoint=()=>null;});
afterEach(()=>{vi.unstubAllGlobals();vi.restoreAllMocks();holder.editor=null;});
async function choose(){await userEvent.click(screen.getByRole('button',{name:'선택한 사진 교체'}));await userEvent.click(within(screen.getByRole('region',{name:'선택한 사진 교체'})).getByRole('button',{name:'사진 목록'}));return await screen.findByRole('button',{name:'이 사진으로 교체'});}
describe('Korean selected photo replacement feature',()=>{
 it('opens the existing owner library only on request with an explicit replacement action',async()=>{
  const fetcher=vi.fn(async()=>Response.json(library));vi.stubGlobal('fetch',fetcher);const replace=vi.fn(()=>true);
  render(<SelectedPhotoReplacement resource={owner.resource} id={owner.id} enabled onReplace={replace}/>);expect(fetcher).not.toHaveBeenCalled();
  await userEvent.click(await choose());expect(replace).toHaveBeenCalledWith(asset(5));expect(screen.queryByRole('region',{name:'선택한 사진 교체'})).toBeNull();expect(fetcher.mock.calls[0]).toBeTruthy();
 });
 it('retains a safe retry message if the original node no longer matches',async()=>{
  vi.stubGlobal('fetch',vi.fn(async()=>Response.json(library)));render(<SelectedPhotoReplacement {...owner} enabled onReplace={()=>false}/>);
  await userEvent.click(await choose());expect(screen.getByRole('alert').textContent).toBe('사진을 교체할 수 없습니다. 현재 사진을 다시 선택해 주세요.');
 });
 it('masks and aborts a pending library when editing is blocked; late response is discarded',async()=>{
  let resolve!:(r:Response)=>void;let signal!:AbortSignal;const replace=vi.fn(()=>true);vi.stubGlobal('fetch',vi.fn((_url:string,init:RequestInit)=>{signal=init.signal!;return new Promise<Response>(r=>{resolve=r;});}));
  const view=render(<SelectedPhotoReplacement {...owner} enabled onReplace={replace}/>);await userEvent.click(screen.getByRole('button',{name:'선택한 사진 교체'}));await userEvent.click(screen.getByRole('button',{name:'사진 목록'}));
  view.rerender(<SelectedPhotoReplacement {...owner} enabled={false} onReplace={replace}/>);expect(signal.aborted).toBe(true);await act(async()=>resolve(Response.json(library)));expect(screen.queryByRole('button',{name:'이 사진으로 교체'})).toBeNull();expect(replace).not.toHaveBeenCalled();
 });
 it('replaces selected body identity and persists the original ALT/caption and featured photo unchanged',async()=>{
  vi.stubGlobal('fetch',vi.fn(async()=>Response.json(library)));const save=vi.fn(async(input:EditorSaveInput)=>({...doc,html:input.html}));
  render(<BlogEditor initialDocument={{...doc,featuredPhoto:asset(3)}} onSave={save} photoToInsert={{token:'one',asset:asset(3)}}/>);
  await screen.findByLabelText('사진 설명');fireEvent.change(screen.getByLabelText('사진 설명'),{target:{value:'내가 쓴 설명 < &'}});fireEvent.click(screen.getByRole('button',{name:'사진 설명 적용'}));fireEvent.change(screen.getByLabelText('사진 대체 텍스트'),{target:{value:'현재 ALT'}});
  await userEvent.click(await choose());expect(document.querySelector('.ProseMirror figure')?.getAttribute('data-attachment')).toBe('5');expect(screen.getByLabelText('사진 설명')).toHaveProperty('value','내가 쓴 설명 < &');
  expect(screen.getByRole('region',{name:'대표 사진'}).querySelector('img')?.getAttribute('src')).toContain('attachment=3');
  await userEvent.click(screen.getByRole('button',{name:'임시 저장'}));expect(save.mock.calls[0]![0]).not.toHaveProperty('featuredMedia');const html=save.mock.calls[0]![0].html;expect(html).toContain('data-attachment="5"');expect(html).toContain('기존 본문');expect(html).toContain('내가 쓴 설명 &lt; &amp;');
 });
 it('disables structural replacement while composing or saving without consuming typed ALT',async()=>{
  let finish!:(d:EditorDocument)=>void;const save=vi.fn(()=>new Promise<EditorDocument>(r=>{finish=r;}));render(<BlogEditor initialDocument={doc} onSave={save} photoToInsert={{token:'one',asset:asset(3)}}/>);
  const caption=await screen.findByLabelText('사진 설명');fireEvent.compositionStart(caption);expect(screen.getByRole('button',{name:'선택한 사진 교체'})).toHaveProperty('disabled',true);fireEvent.compositionEnd(caption);
  await userEvent.click(screen.getByRole('button',{name:'임시 저장'}));expect(screen.getByRole('button',{name:'선택한 사진 교체'})).toHaveProperty('disabled',true);await act(async()=>finish({...doc,html:holder.editor!.getHTML()}));expect(screen.getByRole('button',{name:'선택한 사진 교체'})).toHaveProperty('disabled',false);
 });
 it('drops a pending replacement when selection changes to prose',async()=>{
  let resolve!:(r:Response)=>void;vi.stubGlobal('fetch',vi.fn(()=>new Promise<Response>(r=>{resolve=r;})));render(<BlogEditor initialDocument={doc} photoToInsert={{token:'one',asset:asset(3)}}/>);await screen.findByLabelText('사진 설명');
  await userEvent.click(screen.getByRole('button',{name:'선택한 사진 교체'}));await userEvent.click(screen.getByRole('button',{name:'사진 목록'}));act(()=>{holder.editor!.commands.setTextSelection(1);});await act(async()=>resolve(Response.json(library)));
  expect(screen.queryByRole('button',{name:'이 사진으로 교체'})).toBeNull();expect(document.querySelector('.ProseMirror figure')?.getAttribute('data-attachment')).toBe('3');
 });
 it('does not expose replacement in view-only or incompatible documents',()=>{
  render(<BlogEditor initialDocument={{...doc,operations:{...doc.operations,edit:false}}}/>);expect(screen.queryByRole('button',{name:'선택한 사진 교체'})).toBeNull();
 });
 it('discards a pending library when current edit authority is revoked',async()=>{
  let resolve!:(r:Response)=>void;let signal!:AbortSignal;vi.stubGlobal('fetch',vi.fn((_url:string,init:RequestInit)=>{signal=init.signal!;return new Promise<Response>(r=>{resolve=r;});}));
  const view=render(<BlogEditor initialDocument={doc} photoToInsert={{token:'one',asset:asset(3)}}/>);await screen.findByLabelText('사진 설명');
  await userEvent.click(screen.getByRole('button',{name:'선택한 사진 교체'}));await userEvent.click(screen.getByRole('button',{name:'사진 목록'}));
  view.rerender(<BlogEditor initialDocument={{...doc,operations:{...doc.operations,edit:false}}}/>);expect(signal.aborted).toBe(true);await act(async()=>resolve(Response.json(library)));
  expect(screen.queryByRole('button',{name:'이 사진으로 교체'})).toBeNull();expect(screen.queryByRole('region',{name:'선택한 사진 교체'})).toBeNull();
 });
 it('drops the picker on a new current document version before old results resolve',async()=>{
  let resolve!:(r:Response)=>void;vi.stubGlobal('fetch',vi.fn(()=>new Promise<Response>(r=>{resolve=r;})));
  const view=render(<BlogEditor initialDocument={doc} photoToInsert={{token:'one',asset:asset(3)}}/>);await screen.findByLabelText('사진 설명');
  await userEvent.click(screen.getByRole('button',{name:'선택한 사진 교체'}));await userEvent.click(screen.getByRole('button',{name:'사진 목록'}));
  view.rerender(<BlogEditor initialDocument={{...doc,version:'sha256:'+'c'.repeat(64)}}/>);await act(async()=>resolve(Response.json(library)));
  expect(screen.queryByRole('button',{name:'이 사진으로 교체'})).toBeNull();expect(document.querySelector('.ProseMirror figure')?.getAttribute('data-attachment')).toBe('3');
 });
 it('keeps body identity and safely explains an unauthorized library response',async()=>{
  vi.stubGlobal('fetch',vi.fn(async()=>Response.json({error:{code:'FORBIDDEN',message:'private nonce'}},{status:403})));
  render(<BlogEditor initialDocument={doc} photoToInsert={{token:'one',asset:asset(3)}}/>);await screen.findByLabelText('사진 설명');
  await userEvent.click(screen.getByRole('button',{name:'선택한 사진 교체'}));await userEvent.click(screen.getByRole('button',{name:'사진 목록'}));
  expect((await screen.findByRole('alert')).textContent).toBe('사진을 볼 권한이 없습니다.');expect(document.body.textContent).not.toContain('private nonce');expect(document.querySelector('.ProseMirror figure')?.getAttribute('data-attachment')).toBe('3');
 });
 it('cancels the stale picker if the selected caption changes while library lookup is pending',async()=>{
  let resolve!:(r:Response)=>void;vi.stubGlobal('fetch',vi.fn(()=>new Promise<Response>(r=>{resolve=r;})));
  render(<BlogEditor initialDocument={doc} photoToInsert={{token:'one',asset:asset(3)}}/>);await screen.findByLabelText('사진 설명');
  await userEvent.click(screen.getByRole('button',{name:'선택한 사진 교체'}));await userEvent.click(screen.getByRole('button',{name:'사진 목록'}));
  fireEvent.change(screen.getByLabelText('사진 설명'),{target:{value:'조회 중 새로 쓴 설명'}});fireEvent.click(screen.getByRole('button',{name:'사진 설명 적용'}));await act(async()=>resolve(Response.json(library)));
  expect(screen.queryByRole('button',{name:'이 사진으로 교체'})).toBeNull();expect(screen.getByLabelText('사진 설명')).toHaveProperty('value','조회 중 새로 쓴 설명');expect(document.querySelector('.ProseMirror figure')?.getAttribute('data-attachment')).toBe('3');
 });
 it('preserves the replacement and caption after an existing save failure',async()=>{
  vi.stubGlobal('fetch',vi.fn(async()=>Response.json(library)));const save=vi.fn(async()=>{throw new Error('private server failure');});
  render(<BlogEditor initialDocument={doc} onSave={save} photoToInsert={{token:'one',asset:asset(3)}}/>);await screen.findByLabelText('사진 설명');await userEvent.click(await choose());
  await userEvent.click(screen.getByRole('button',{name:'임시 저장'}));await waitFor(()=>expect(save).toHaveBeenCalledOnce());
  expect(document.querySelector('.ProseMirror figure')?.getAttribute('data-attachment')).toBe('5');expect(screen.getByLabelText('사진 설명')).toHaveProperty('value','사진 설명 3');expect(document.querySelector('.be-status')?.textContent).toContain('저장하지 않은 변경');expect(document.body.textContent).not.toContain('private server failure');
 });
});
