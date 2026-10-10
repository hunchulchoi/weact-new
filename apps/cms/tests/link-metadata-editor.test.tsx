import {afterEach,beforeAll,describe,expect,it,vi} from 'vitest';
import {act,fireEvent,render,screen,waitFor} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {BlogEditor} from '../src/components/blog-editor';
import type {EditorDocument,EditorSaveInput} from '../src/contracts/cms';
import type {LinkMetadataInput,LinkMetadataResult} from '../src/contracts/link-metadata';
const doc:EditorDocument={id:'wp:10',resource:'stories.rescue',source:'wordpress',sourceId:10,publicId:null,title:'글 제목',status:'draft',category:'rescue',author:null,createdAt:null,modifiedAt:null,publishedAt:null,publicUrl:null,version:'sha256:'+'a'.repeat(64),operations:{view:true,edit:true,create:false,delete:false},compatibility:{editable:true,warnings:[]},html:'<p></p>'};
const metadata:LinkMetadataResult={url:'https://weact.org/news',title:'구조 현장의 소식',description:'제공된 설명',source:'weact.org',provider:'web',videoId:null,fetchedAt:'2026-10-10T06:00:00.000Z'};
function deferred(){let resolve!:(value:LinkMetadataResult)=>void,reject!:(error:Error)=>void;const promise=new Promise<LinkMetadataResult>((yes,no)=>{resolve=yes;reject=no;});return {promise,resolve,reject};}
beforeAll(()=>{const rect={x:0,y:0,top:0,left:0,right:0,bottom:0,width:0,height:0,toJSON:()=>({})} as DOMRect;window.Range.prototype.getBoundingClientRect=()=>rect;window.Range.prototype.getClientRects=()=>({item:()=>null,length:0,[Symbol.iterator]:[][Symbol.iterator]}) as unknown as DOMRectList;document.elementFromPoint=()=>null;});
afterEach(()=>{vi.unstubAllGlobals();vi.restoreAllMocks();});
async function body(){await waitFor(()=>expect(document.querySelector('.ProseMirror')).toBeTruthy());return document.querySelector('.ProseMirror') as HTMLElement;}
function paste(dom:HTMLElement){fireEvent.paste(dom,{clipboardData:{types:['text/plain'],files:[],items:[],getData:(type:string)=>type==='text/plain'?'https://weact.org/news':''}});}
async function form(){await waitFor(()=>expect(screen.getByRole('button',{name:'링크 카드'})).toHaveProperty('disabled',false));await userEvent.click(screen.getByRole('button',{name:'링크 카드'}));fireEvent.change(screen.getByLabelText('링크 카드 URL'),{target:{value:metadata.url}});}
describe('link metadata editor workflow',()=>{
 it('automatically looks up an approved plain URL paste and saves title only without changing URL or adding markup',async()=>{
  const pending=deferred(),lookup=vi.fn((_input:LinkMetadataInput,_signal:AbortSignal)=>pending.promise),save=vi.fn(async(input:EditorSaveInput)=>({...doc,html:input.html}));render(<BlogEditor initialDocument={doc} onSave={save} {...{onLinkMetadata:lookup}}/>);const dom=await body();paste(dom);
  expect(lookup).toHaveBeenCalledTimes(1);expect(lookup.mock.calls[0]?.[0]).toEqual({resource:doc.resource,id:doc.id,version:doc.version,url:metadata.url});expect(screen.getByText('링크 정보를 가져오는 중…')).toBeTruthy();
  await act(async()=>pending.resolve({...metadata,url:'https://www.weact.org/article',source:'www.weact.org'}));expect(dom.querySelector('strong')?.textContent).toBe(metadata.title);expect(dom.querySelector('a')?.getAttribute('href')).toBe(metadata.url);expect(dom.querySelector('img,iframe')).toBeNull();expect(dom.textContent).not.toContain(metadata.description);
  await userEvent.click(screen.getByRole('button',{name:'임시 저장'}));await waitFor(()=>expect(save).toHaveBeenCalledTimes(1));expect(save.mock.calls[0]![0].html).toContain('<strong>구조 현장의 소식</strong><span>weact.org</span>');
 });
 it('fills an empty insertion title on explicit lookup and shows loading without duplicate requests',async()=>{
  const pending=deferred(),lookup=vi.fn((_input:LinkMetadataInput,_signal:AbortSignal)=>pending.promise);render(<BlogEditor initialDocument={doc} {...{onLinkMetadata:lookup}}/>);await form();const button=screen.getByRole('button',{name:'링크 정보 가져오기'});act(()=>{fireEvent.click(button);fireEvent.click(button);});expect(lookup).toHaveBeenCalledTimes(1);expect(button).toHaveProperty('disabled',true);
  await act(async()=>pending.resolve(metadata));expect(screen.getByLabelText('링크 카드 제목')).toHaveProperty('value',metadata.title);await userEvent.click(screen.getByRole('button',{name:'카드 넣기'}));expect(document.querySelector('.ProseMirror strong')?.textContent).toBe(metadata.title);
 });
 it('keeps a title the user types while the insertion lookup is pending',async()=>{
  const pending=deferred(),lookup=vi.fn((_input:LinkMetadataInput,_signal:AbortSignal)=>pending.promise);render(<BlogEditor initialDocument={doc} {...{onLinkMetadata:lookup}}/>);await form();await userEvent.click(screen.getByRole('button',{name:'링크 정보 가져오기'}));fireEvent.change(screen.getByLabelText('링크 카드 제목'),{target:{value:'내가 쓴 제목'}});await act(async()=>pending.resolve(metadata));expect(screen.getByLabelText('링크 카드 제목')).toHaveProperty('value','내가 쓴 제목');expect(screen.getByText('입력한 제목을 유지했습니다.')).toBeTruthy();
 });
 it('cancels the old form request on URL change and ignores its late response',async()=>{
  const pending=deferred(),lookup=vi.fn((_input:LinkMetadataInput,_signal:AbortSignal)=>pending.promise);render(<BlogEditor initialDocument={doc} {...{onLinkMetadata:lookup}}/>);await form();await userEvent.click(screen.getByRole('button',{name:'링크 정보 가져오기'}));const signal=lookup.mock.calls[0]?.[1] as AbortSignal;fireEvent.change(screen.getByLabelText('링크 카드 URL'),{target:{value:'https://weact.org/other'}});expect(signal.aborted).toBe(true);await act(async()=>pending.resolve(metadata));expect(screen.getByLabelText('링크 카드 제목')).toHaveProperty('value','');
 });
 it('keeps a failed pasted card saveable and supports explicit retry with safe error text',async()=>{
  const lookup=vi.fn().mockRejectedValueOnce(new Error('secret cookie SQL https://hidden.org/')).mockResolvedValue(metadata);const save=vi.fn(async(input:EditorSaveInput)=>({...doc,html:input.html}));render(<BlogEditor initialDocument={doc} onSave={save} {...{onLinkMetadata:lookup}}/>);const dom=await body();paste(dom);await screen.findByText(/링크 정보를 가져오지 못했습니다/);expect(document.body.textContent).not.toContain('hidden.org');expect(dom.querySelector('strong')?.textContent).toBe(metadata.url);await userEvent.click(screen.getByRole('button',{name:'임시 저장'}));await waitFor(()=>expect(save).toHaveBeenCalledTimes(1));
  // Select the retained card through the normal insertion selection mechanism in the next test;
  // automatic paste failure does not lock saving or fabricate a title.
 });
 it('preserves custom selected titles on refresh, permits manual title edits and explicit retry',async()=>{
  const lookup=vi.fn().mockRejectedValueOnce(new Error('private')).mockResolvedValue(metadata);render(<BlogEditor initialDocument={doc} {...{onLinkMetadata:lookup}}/>);await form();fireEvent.change(screen.getByLabelText('링크 카드 제목'),{target:{value:'직접 쓴 제목'}});await userEvent.click(screen.getByRole('button',{name:'카드 넣기'}));await userEvent.click(screen.getByRole('button',{name:'링크 정보 가져오기'}));await screen.findByText(/링크 정보를 가져오지 못했습니다/);await userEvent.click(screen.getByRole('button',{name:'링크 정보 다시 가져오기'}));await screen.findByText('입력한 제목을 유지했습니다.');expect(document.querySelector('.ProseMirror strong')?.textContent).toBe('직접 쓴 제목');fireEvent.change(screen.getByLabelText('선택한 카드 제목'),{target:{value:'바꾼 제목'}});expect(document.querySelector('.ProseMirror strong')?.textContent).toBe('바꾼 제목');
 });
 it('aborts on source version refresh and never applies late metadata',async()=>{
  const pending=deferred(),lookup=vi.fn((_input:LinkMetadataInput,_signal:AbortSignal)=>pending.promise);const view=render(<BlogEditor initialDocument={doc} {...{onLinkMetadata:lookup}}/>);const dom=await body();paste(dom);expect(lookup).toHaveBeenCalledTimes(1);view.rerender(<BlogEditor initialDocument={{...doc,version:'sha256:'+'b'.repeat(64)}} {...{onLinkMetadata:lookup}}/>);expect((lookup.mock.calls[0]?.[1] as AbortSignal).aborted).toBe(true);await act(async()=>pending.resolve(metadata));expect(dom.querySelector('strong')?.textContent).toBe(metadata.url);
 });
 it('does not display lookup menus or fetch metadata when the callback is absent',async()=>{const fetch=vi.fn();vi.stubGlobal('fetch',fetch);render(<BlogEditor initialDocument={doc}/>);const dom=await body();paste(dom);expect(fetch).not.toHaveBeenCalled();await form();expect(screen.queryByRole('button',{name:'링크 정보 가져오기'})).toBeNull();});
 it('retains an empty selected-title draft and commits Korean composition only when composition ends',async()=>{
  render(<BlogEditor initialDocument={doc}/>);await form();fireEvent.change(screen.getByLabelText('링크 카드 제목'),{target:{value:'기존 제목'}});await userEvent.click(screen.getByRole('button',{name:'카드 넣기'}));const input=screen.getByLabelText('선택한 카드 제목');fireEvent.change(input,{target:{value:''}});expect(input).toHaveProperty('value','');expect(document.querySelector('.ProseMirror strong')?.textContent).toBe('기존 제목');fireEvent.compositionStart(input);expect(input).toHaveProperty('disabled',false);fireEvent.change(input,{target:{value:'구조 소식'}});expect(document.querySelector('.ProseMirror strong')?.textContent).toBe('기존 제목');fireEvent.compositionEnd(input,{target:{value:'구조 소식'}});expect(document.querySelector('.ProseMirror strong')?.textContent).toBe('구조 소식');
 });
 it('preserves a manually entered URL title when a form lookup starts afterwards',async()=>{
  const lookup=vi.fn(async(_input:LinkMetadataInput,_signal:AbortSignal)=>metadata);render(<BlogEditor initialDocument={doc} {...{onLinkMetadata:lookup}}/>);await form();fireEvent.change(screen.getByLabelText('링크 카드 제목'),{target:{value:metadata.url}});await userEvent.click(screen.getByRole('button',{name:'링크 정보 가져오기'}));await screen.findByText('입력한 제목을 유지했습니다.');expect(screen.getByLabelText('링크 카드 제목')).toHaveProperty('value',metadata.url);
 });
});
