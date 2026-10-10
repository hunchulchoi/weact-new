import {afterEach,beforeAll,describe,it,expect,vi} from 'vitest';
import {act,fireEvent,render,screen,waitFor} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type {Editor} from '@tiptap/core';
import {NodeSelection} from '@tiptap/pm/state';
import {BlogEditor} from '../src/components/blog-editor';
import type {EditorDocument,EditorSaveInput} from '../src/contracts/cms';
import type {LinkThumbnailInput} from '../src/contracts/link-thumbnail';
import type {CmsMediaUploadResult} from '../src/contracts/media-upload';
import {prepareForEditor} from '../src/server/content-compatibility';
const holder=vi.hoisted(()=>({editor:null as Editor|null}));
vi.mock('@tiptap/react',async original=>{const real=await original<typeof import('@tiptap/react')>();return {...real,useEditor:(options:Parameters<typeof real.useEditor>[0])=>{const e=real.useEditor(options);holder.editor=e;return e;}};});
const url='https://weact.org/news',version='sha256:'+'a'.repeat(64),fetchedAt='2026-10-10T06:00:00.123Z';
const doc:EditorDocument={id:'wp:10',source:'wordpress',sourceId:10,publicId:null,resource:'stories.rescue',title:'제목',status:'draft',category:'rescue',author:null,createdAt:null,modifiedAt:null,publishedAt:null,publicUrl:null,version,operations:{view:true,edit:true,create:false,delete:false},compatibility:{editable:true,warnings:[]},html:'<p></p>'};
const metadata={url,title:'구조 소식',description:'소식 설명',source:'weact.org',provider:'web' as const,videoId:null,fetchedAt};
function upload(input:LinkThumbnailInput,id=21):CmsMediaUploadResult {const image={resource:input.resource,id:input.id,attachment:id,uuid:'12345678-1234-1234-1234-123456789012',version:1,sha:'c'.repeat(64),variant:'detail_960' as const};return {resource:input.resource,id:input.id,mutationId:input.mutationId,pending:true,expiresAt:Date.now()+60000,asset:{id,alt:'',caption:'',width:320,height:180,image,thumbnail:{...image,variant:'card_320',sha:'d'.repeat(64)}}};}
beforeAll(()=>{const r={x:0,y:0,top:0,left:0,right:0,bottom:0,width:0,height:0,toJSON:()=>({})} as DOMRect;window.Range.prototype.getBoundingClientRect=()=>r;window.Range.prototype.getClientRects=()=>({item:()=>null,length:0,[Symbol.iterator]:[][Symbol.iterator]}) as unknown as DOMRectList;document.elementFromPoint=()=>null;});
afterEach(()=>{holder.editor=null;vi.restoreAllMocks();});
async function editor(){await waitFor(()=>expect(holder.editor).toBeTruthy());return holder.editor!;}
function paste(e:Editor){fireEvent.paste(e.view.dom,{clipboardData:{types:['text/plain'],files:[],items:[],getData:(t:string)=>t==='text/plain'?url:''}});}
function select(e:Editor){act(()=>e.view.dispatch(e.state.tr.setSelection(NodeSelection.create(e.state.doc,0))));}
describe('managed thumbnail in blog editor',()=>{
 it('shows text immediately, fetches once and persists only bound managed thumbnail through save and reopen',async()=>{
  let resolve!:(v:CmsMediaUploadResult)=>void;const thumb=vi.fn((input:LinkThumbnailInput,_signal:AbortSignal)=>new Promise<CmsMediaUploadResult>(done=>{resolve=done;}));const save=vi.fn(async(input:EditorSaveInput)=>({...doc,html:input.html}));const view=render(<BlogEditor initialDocument={doc} onSave={save} onLinkMetadata={async()=>metadata} onLinkThumbnail={thumb}/>);const e=await editor();paste(e);await waitFor(()=>expect(thumb).toHaveBeenCalledTimes(1));expect(e.state.doc.nodeAt(0)?.attrs.title).toBe(metadata.title);expect(e.state.doc.nodeAt(0)?.attrs.thumbnail).toBeNull();expect(screen.getByRole('status',{name:'링크 썸네일 상태'}).textContent).toContain('중');await act(async()=>resolve(upload(thumb.mock.calls[0]![0])));expect(e.view.dom.querySelector('aside img')?.getAttribute('src')).toMatch(/^\/api\/cms\/media\?/);expect(e.getHTML()).toContain('data-weact-link-card="3"');await userEvent.click(screen.getByRole('button',{name:'임시 저장'}));await waitFor(()=>expect(save).toHaveBeenCalledTimes(1));const html=save.mock.calls[0]![0].html;expect(prepareForEditor(html,{resource:doc.resource,id:doc.id}).compatibility.editable).toBe(true);view.unmount();render(<BlogEditor initialDocument={{...doc,html}} onLinkThumbnail={thumb}/>);const reopened=await editor();expect(reopened.state.doc.nodeAt(0)?.attrs.thumbnail.attachment).toBe(21);expect(thumb).toHaveBeenCalledTimes(1);
 });
 it('keeps text-only card and save available on capture failure',async()=>{const save=vi.fn(async(input:EditorSaveInput)=>({...doc,html:input.html}));render(<BlogEditor initialDocument={doc} onSave={save} onLinkMetadata={async()=>metadata} onLinkThumbnail={async()=>{throw new Error('secret cookie');}}/>);const e=await editor();paste(e);await screen.findByText(/썸네일을 가져오지 못했습니다/);expect(e.getHTML()).toContain('data-weact-link-card="2"');expect(document.body.textContent).not.toContain('secret');expect(screen.getByRole('button',{name:'썸네일 다시 가져오기'})).toBeTruthy();await userEvent.click(screen.getByRole('button',{name:'임시 저장'}));await waitFor(()=>expect(save).toHaveBeenCalledTimes(1));});
 it('retries a nonselected failed card at its new position without updating an identical neighboring card',async()=>{
  let resolve!:(value:CmsMediaUploadResult)=>void;let calls=0;
  const thumb=vi.fn((input:LinkThumbnailInput,_signal:AbortSignal):Promise<CmsMediaUploadResult>=>{
   if(++calls===1)return Promise.reject(new Error('capture failed'));
   return new Promise(done=>{resolve=done;});
  });
  render(<BlogEditor initialDocument={doc} onLinkMetadata={async()=>metadata} onLinkThumbnail={thumb}/>);
  const e=await editor();paste(e);await screen.findByText(/썸네일을 가져오지 못했습니다/);expect(thumb).toHaveBeenCalledTimes(1);
  const original=e.state.doc.firstChild!,prefix=e.schema.nodes.paragraph!.create(null,e.schema.text('앞에 추가한 본문'));
  const neighbor=e.schema.nodes.cmsLinkCard!.create({...original.attrs});
  act(()=>{e.view.dispatch(e.state.tr.insert(0,prefix).insert(prefix.nodeSize+original.nodeSize,neighbor));e.commands.setTextSelection(1);});
  expect(e.state.doc.nodeAt(prefix.nodeSize)).toBe(original);expect(e.state.doc.nodeAt(prefix.nodeSize+original.nodeSize)).toBe(neighbor);
  expect(screen.queryByLabelText('링크 카드 편집')).toBeNull();
  await userEvent.click(screen.getByRole('button',{name:'썸네일 다시 가져오기'}));
  await waitFor(()=>expect(thumb).toHaveBeenCalledTimes(2));expect(thumb.mock.calls[1]![0]).toMatchObject({resource:doc.resource,id:doc.id,version:doc.version,url});
  await act(async()=>resolve(upload(thumb.mock.calls[1]![0],22)));
  expect(e.state.doc.nodeAt(prefix.nodeSize)?.attrs.thumbnail?.attachment).toBe(22);
  expect(e.state.doc.nodeAt(prefix.nodeSize+original.nodeSize)).toBe(neighbor);expect(neighbor.attrs.thumbnail).toBeNull();
  expect(e.state.doc.firstChild?.textContent).toBe('앞에 추가한 본문');expect(e.view.dom.querySelectorAll('aside img')).toHaveLength(1);expect(e.state.selection.from).toBe(1);
 });
 it('does not retry a deleted failure target against a newly created card with identical attrs',async()=>{
  const thumb=vi.fn(async(_input:LinkThumbnailInput,_signal:AbortSignal):Promise<CmsMediaUploadResult>=>{throw new Error('capture failed');});
  render(<BlogEditor initialDocument={doc} onLinkMetadata={async()=>metadata} onLinkThumbnail={thumb}/>);
  const e=await editor();paste(e);await screen.findByText(/썸네일을 가져오지 못했습니다/);
  const original=e.state.doc.firstChild!,replacement=e.schema.nodes.cmsLinkCard!.create({...original.attrs});
  act(()=>{e.view.dispatch(e.state.tr.replaceWith(0,original.nodeSize,replacement));e.commands.setTextSelection(e.state.doc.content.size-1);});
  expect(e.state.doc.firstChild).toBe(replacement);expect(replacement).not.toBe(original);
  await userEvent.click(screen.getByRole('button',{name:'썸네일 다시 가져오기'}));
  expect(thumb).toHaveBeenCalledTimes(1);expect(e.state.doc.firstChild).toBe(replacement);expect(replacement.attrs.thumbnail).toBeNull();
  expect(screen.queryByRole('button',{name:'썸네일 다시 가져오기'})).toBeNull();expect(e.view.dom.querySelector('aside img')).toBeNull();
 });
 it('does not fabricate a missing image',async()=>{render(<BlogEditor initialDocument={doc} onLinkMetadata={async()=>metadata} onLinkThumbnail={async()=>null}/>);const e=await editor();paste(e);await screen.findByText('제공된 썸네일이 없습니다.');expect(e.view.dom.querySelector('aside img')).toBeNull();expect(e.state.doc.nodeAt(0)?.attrs.thumbnail).toBeNull();});
 it('aborts after deleting a target and never recreates it from a late upload',async()=>{let done!:(v:CmsMediaUploadResult)=>void;const thumb=vi.fn((input:LinkThumbnailInput,_signal:AbortSignal)=>new Promise<CmsMediaUploadResult>(r=>done=r));render(<BlogEditor initialDocument={doc} onLinkMetadata={async()=>metadata} onLinkThumbnail={thumb}/>);const e=await editor();paste(e);await waitFor(()=>expect(thumb).toHaveBeenCalledTimes(1));select(e);await userEvent.click(screen.getByRole('button',{name:'카드 삭제'}));expect(thumb.mock.calls[0]![1].aborted).toBe(true);await act(async()=>done(upload(thumb.mock.calls[0]![0])));expect(e.view.dom.querySelector('aside')).toBeNull();});
 it('keeps an existing image on refresh until explicit apply and supports removal without losing metadata',async()=>{let id=21;const thumb=vi.fn(async(input:LinkThumbnailInput)=>upload(input,id));render(<BlogEditor initialDocument={doc} onLinkMetadata={async()=>metadata} onLinkThumbnail={thumb}/>);const e=await editor();paste(e);await waitFor(()=>expect(e.state.doc.nodeAt(0)?.attrs.thumbnail?.attachment).toBe(21));id=22;select(e);await userEvent.click(screen.getByRole('button',{name:'썸네일 가져오기'}));await screen.findByRole('button',{name:'가져온 썸네일 적용'});expect(e.state.doc.nodeAt(0)?.attrs.thumbnail.attachment).toBe(21);await userEvent.click(screen.getByRole('button',{name:'가져온 썸네일 적용'}));expect(e.state.doc.nodeAt(0)?.attrs.thumbnail.attachment).toBe(22);await userEvent.click(screen.getByRole('button',{name:'썸네일 삭제'}));expect(e.state.doc.nodeAt(0)?.attrs.thumbnail).toBeNull();expect(e.state.doc.nodeAt(0)?.attrs.fetchedAt).toBe(fetchedAt);expect(e.getHTML()).toContain('data-weact-link-card="2"');});
 it('rejects a thumbnail attached to a different owner',async()=>{render(<BlogEditor initialDocument={doc} onLinkMetadata={async()=>metadata} onLinkThumbnail={async input=>upload({...input,id:'wp:11'})}/>);const e=await editor();paste(e);await screen.findByText(/썸네일을 가져오지 못했습니다/);expect(e.state.doc.nodeAt(0)?.attrs.thumbnail).toBeNull();});
});
