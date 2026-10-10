import {afterEach,beforeAll,describe,expect,it,vi} from 'vitest';
import {act,fireEvent,render,screen,waitFor} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type {Editor} from '@tiptap/core';
import {NodeSelection} from '@tiptap/pm/state';
import type {ComponentType} from 'react';
import {BlogEditor} from '../src/components/blog-editor';
import type {BlogEditorProps,EditorDocument,EditorSaveInput} from '../src/contracts/cms';
import type {LinkMetadataResult} from '../src/contracts/link-metadata';
const holder=vi.hoisted(()=>({editor:null as Editor|null}));
vi.mock('@tiptap/react',async original=>{const real=await original<typeof import('@tiptap/react')>();return {...real,useEditor:(options:Parameters<typeof real.useEditor>[0])=>{const editor=real.useEditor(options);holder.editor=editor;return editor;}};});
type Input={resource:string;id:string;version:string;url:string};
type Lookup=(input:Input,signal:AbortSignal)=>Promise<LinkMetadataResult>;
const WithLookup=BlogEditor as ComponentType<BlogEditorProps & {onLinkMetadata?:Lookup}>;
const url='https://weact.org/news';
const doc:EditorDocument={id:'wp:10',resource:'stories.rescue',source:'wordpress',sourceId:10,publicId:null,title:'제목',status:'draft',category:'rescue',author:null,createdAt:null,modifiedAt:null,publishedAt:null,publicUrl:null,version:'sha256:'+'a'.repeat(64),operations:{view:true,edit:true,create:false,delete:false},compatibility:{editable:true,warnings:[]},html:'<p></p>'};
const result=(title='가져온 소식'):LinkMetadataResult=>({url,title,description:'외부 설명',source:'weact.org',provider:'web',videoId:null,fetchedAt:'2026-10-10T01:02:03.004Z'});
const pending=()=>{let finish!:(value:LinkMetadataResult)=>void;let fail!:(error:Error)=>void;const lookup=vi.fn((_input:Input,_signal:AbortSignal)=>new Promise<LinkMetadataResult>((yes,no)=>{finish=yes;fail=no;}));return {lookup,finish:(value=result())=>finish(value),fail:()=>fail(new Error('untrusted remote details'))};};
beforeAll(()=>{const rect={x:0,y:0,top:0,left:0,right:0,bottom:0,width:0,height:0,toJSON:()=>({})} as DOMRect;window.Range.prototype.getBoundingClientRect=()=>rect;window.Range.prototype.getClientRects=()=>({item:()=>null,length:0,[Symbol.iterator]:[][Symbol.iterator]}) as unknown as DOMRectList;document.elementFromPoint=()=>null;});
afterEach(()=>{holder.editor=null;vi.unstubAllGlobals();vi.restoreAllMocks();});
async function editor(){await waitFor(()=>expect(holder.editor).toBeTruthy());return holder.editor!;}
function paste(e:Editor,text=url){fireEvent.paste(e.view.dom,{clipboardData:{types:['text/plain'],files:[],items:[],getData:(type:string)=>type==='text/plain'?text:''}});}
const cards=(e:Editor)=>{const rows:{pos:number;title:string;url:string}[]=[];e.state.doc.forEach((node,pos)=>{if(node.type.name==='cmsLinkCard')rows.push({pos,title:node.attrs.title,url:node.attrs.url});});return rows;};
function select(e:Editor,index=0){const item=cards(e)[index]!;act(()=>e.view.dispatch(e.state.tr.setSelection(NodeSelection.create(e.state.doc,item.pos))));}
async function form(){await waitFor(()=>expect(screen.getByRole('button',{name:'링크 카드'})).toHaveProperty('disabled',false));await userEvent.click(screen.getByRole('button',{name:'링크 카드'}));fireEvent.change(screen.getByLabelText('링크 카드 URL'),{target:{value:url}});}
describe('independent metadata preservation with real Tiptap',()=>{
 it('synchronizes the selected title draft after manual edit undo/redo and never undoes redo on blur',async()=>{
  render(<WithLookup initialDocument={{...doc,html:'<aside data-weact-link-card="1"><a href="https://weact.org/news"><strong>이전 제목</strong><span>weact.org</span></a></aside><p></p>'}}/>);const e=await editor();select(e);const input=screen.getByLabelText('선택한 카드 제목');fireEvent.change(input,{target:{value:'변경 제목'}});expect(cards(e)[0]!.title).toBe('변경 제목');act(()=>{expect(e.commands.undo()).toBe(true);});expect(screen.getByLabelText('선택한 카드 제목')).toHaveProperty('value','이전 제목');act(()=>{expect(e.commands.redo()).toBe(true);});expect(screen.getByLabelText('선택한 카드 제목')).toHaveProperty('value','변경 제목');fireEvent.blur(screen.getByLabelText('선택한 카드 제목'));expect(cards(e)[0]!.title).toBe('변경 제목');
 });
 it('preserves an existing URL title with unknown authorship and offers explicit fetched-title application',async()=>{
  const request=pending();render(<WithLookup initialDocument={{...doc,html:'<aside data-weact-link-card="1"><a href="https://weact.org/news"><strong>https://weact.org/news</strong><span>weact.org</span></a></aside><p></p>'}} onLinkMetadata={request.lookup}/>);const e=await editor();select(e);await userEvent.click(screen.getByRole('button',{name:'링크 정보 가져오기'}));await act(async()=>request.finish());expect(cards(e)[0]!.title).toBe(url);await userEvent.click(screen.getByRole('button',{name:'가져온 제목 적용'}));expect(cards(e)[0]!.title).toBe('가져온 소식');expect(cards(e)[0]!.url).toBe(url);
 });
 it('uses the current owner/version and never overwrites a human form title while metadata is pending',async()=>{
  const request=pending();render(<WithLookup initialDocument={doc} onLinkMetadata={request.lookup}/>);await form();await userEvent.click(screen.getByRole('button',{name:'링크 정보 가져오기'}));expect(request.lookup).toHaveBeenCalledTimes(1);expect(request.lookup.mock.calls[0]![0]).toEqual({resource:doc.resource,id:doc.id,version:doc.version,url});expect(request.lookup.mock.calls[0]![1]).toBeInstanceOf(AbortSignal);fireEvent.change(screen.getByLabelText('링크 카드 제목'),{target:{value:'사용자가 입력한 제목'}});await act(async()=>request.finish());expect(screen.getByLabelText('링크 카드 제목')).toHaveProperty('value','사용자가 입력한 제목');
 });
 it('updates the original pasted card after selection moves, without changing its URL or other prose',async()=>{
  const request=pending();render(<WithLookup initialDocument={doc} onLinkMetadata={request.lookup}/>);const e=await editor();paste(e);await waitFor(()=>expect(request.lookup).toHaveBeenCalledTimes(1));act(()=>{e.commands.insertContent('이어 쓰는 본문');e.commands.setTextSelection(e.state.doc.content.size-1);});const before=e.state.selection.from;await act(async()=>request.finish());expect(cards(e)).toEqual([{pos:0,url,title:'가져온 소식'}]);expect(e.getText()).toContain('이어 쓰는 본문');expect(e.state.selection.from).toBe(before);expect(e.getHTML()).toContain('<p>외부 설명</p>');
 });
 it('maps a pending card position through inserted preceding prose without disturbing cursor or neighboring cards',async()=>{
  const request=pending();render(<WithLookup initialDocument={doc} onLinkMetadata={request.lookup}/>);const e=await editor();paste(e);await waitFor(()=>expect(request.lookup).toHaveBeenCalledTimes(1));act(()=>{e.commands.insertContentAt(0,{type:'paragraph',content:[{type:'text',text:'앞에 추가한 본문'}]});e.commands.insertContentAt(e.state.doc.content.size,{type:'cmsLinkCard',attrs:{url:'https://weact.org/other',title:'다른 카드'}});e.commands.setTextSelection('앞에 추가한 본문'.length+1);});const selection=e.state.selection.from;await act(async()=>request.finish());expect(cards(e).map(card=>({url:card.url,title:card.title}))).toEqual([{url,title:'가져온 소식'},{url:'https://weact.org/other',title:'다른 카드'}]);expect(cards(e)[0]!.pos).toBe('앞에 추가한 본문'.length+2);expect(e.state.selection.from).toBe(selection);expect(e.state.doc.firstChild?.textContent).toBe('앞에 추가한 본문');
 });
 it('retains active stored marks for continued typing when an async title changes another node',async()=>{
  const request=pending();render(<WithLookup initialDocument={doc} onLinkMetadata={request.lookup}/>);const e=await editor();act(()=>{e.commands.toggleBold();e.commands.toggleItalic();});paste(e);await waitFor(()=>expect(request.lookup).toHaveBeenCalledTimes(1));const before=e.state.storedMarks;expect(before?.map(mark=>mark.type.name)).toEqual(['bold','italic']);await act(async()=>request.finish());expect(e.state.storedMarks).toEqual(before);act(()=>{e.view.dispatch(e.state.tr.insertText('이어쓰기'));});expect(e.getHTML()).toContain('<p><strong><em>이어쓰기</em></strong></p>');expect(cards(e)[0]!.title).toBe('가져온 소식');
 });
 it('does not apply a deleted card request to a newly created card with the same URL/title at the same position',async()=>{
  const request=pending();render(<WithLookup initialDocument={doc} onLinkMetadata={request.lookup}/>);const e=await editor();paste(e);await waitFor(()=>expect(request.lookup).toHaveBeenCalledTimes(1));act(()=>{e.view.dispatch(e.state.tr.delete(0,1));e.commands.insertContentAt(0,{type:'cmsLinkCard',attrs:{url,title:url}});});await act(async()=>request.finish());expect(cards(e)).toEqual([{pos:0,url,title:url}]);
 });
 it('invalidates pending metadata when paste is undone even if redo reuses the same card node',async()=>{
  const request=pending();render(<WithLookup initialDocument={doc} onLinkMetadata={request.lookup}/>);const e=await editor();paste(e);await waitFor(()=>expect(request.lookup).toHaveBeenCalledTimes(1));act(()=>{expect(e.commands.undo()).toBe(true);expect(e.commands.redo()).toBe(true);});await act(async()=>request.finish());expect(cards(e)).toEqual([{pos:0,url,title:url}]);
 });
 it('preserves a selected custom title edited during lookup and does not send metadata in saved wire',async()=>{
  const request=pending();const save=vi.fn(async(input:EditorSaveInput)=>({...doc,html:input.html}));render(<WithLookup initialDocument={doc} onSave={save} onLinkMetadata={request.lookup}/>);const e=await editor();act(()=>{e.commands.insertContentAt(0,{type:'cmsLinkCard',attrs:{url,title:url}});});select(e);await userEvent.click(screen.getByRole('button',{name:'링크 정보 가져오기'}));fireEvent.change(screen.getByLabelText('선택한 카드 제목'),{target:{value:'현장 편집 제목'}});await act(async()=>request.finish());expect(cards(e)[0]!.title).toBe('현장 편집 제목');await userEvent.click(screen.getByRole('button',{name:'임시 저장'}));await waitFor(()=>expect(save).toHaveBeenCalledTimes(1));expect(save.mock.calls[0]![0].html).toContain('<strong>현장 편집 제목</strong><span>weact.org</span>');expect(save.mock.calls[0]![0].html).not.toContain('fetchedAt');expect(save.mock.calls[0]![0].html).not.toContain('외부 설명');
 });
 it('aborts or ignores an unmounted editor request',async()=>{
  const request=pending();const view=render(<WithLookup initialDocument={doc} onLinkMetadata={request.lookup}/>);const e=await editor();paste(e);await waitFor(()=>expect(request.lookup).toHaveBeenCalledTimes(1));const original=e.getHTML();view.unmount();expect(request.lookup.mock.calls[0]![1].aborted).toBe(true);await act(async()=>request.finish());expect(e.getHTML()).toBe(original);
 });
 it('does not overwrite a card when its document version changes during lookup',async()=>{
  const request=pending();const save=vi.fn(async(input:EditorSaveInput)=>({...doc,version:'sha256:'+'b'.repeat(64),html:input.html}));render(<WithLookup initialDocument={doc} onSave={save} onLinkMetadata={request.lookup}/>);const e=await editor();paste(e);await waitFor(()=>expect(request.lookup).toHaveBeenCalledTimes(1));await userEvent.click(screen.getByRole('button',{name:'임시 저장'}));await waitFor(()=>expect(save).toHaveBeenCalledTimes(1));await waitFor(()=>expect(screen.getAllByRole('status').some(item=>item.textContent?.includes('임시 저장했습니다.'))).toBe(true));await act(async()=>request.finish());expect(cards(e)[0]!.title).toBe(url);
 });
 it('keeps failed lookup cards saveable and allows explicit retry without changing their URL',async()=>{
  const request=pending();const save=vi.fn(async(input:EditorSaveInput)=>({...doc,html:input.html}));render(<WithLookup initialDocument={doc} onSave={save} onLinkMetadata={request.lookup}/>);const e=await editor();paste(e);await waitFor(()=>expect(request.lookup).toHaveBeenCalledTimes(1));await act(async()=>request.fail());select(e);const retry=await screen.findByRole('button',{name:'링크 정보 다시 가져오기'});expect(screen.getByRole('button',{name:'임시 저장'})).toHaveProperty('disabled',false);const original=e.getHTML();await userEvent.click(screen.getByRole('button',{name:'임시 저장'}));await waitFor(()=>expect(save).toHaveBeenCalledTimes(1));expect(save.mock.calls[0]![0].html).toBe(original);await userEvent.click(retry);expect(request.lookup).toHaveBeenCalledTimes(2);await act(async()=>request.finish());expect(cards(e)[0]!.url).toBe(url);
 });
 it.each(['composition','busy','inert'] as const)('does not apply a pending title during %s',async gate=>{
  const request=pending();let finishSave!:(value:EditorDocument)=>void;const save=vi.fn(()=>new Promise<EditorDocument>(yes=>finishSave=yes));const view=render(<div inert={false}><WithLookup initialDocument={doc} onSave={save} onLinkMetadata={request.lookup}/></div>);const e=await editor();paste(e);await waitFor(()=>expect(request.lookup).toHaveBeenCalledTimes(1));
  if(gate==='composition')fireEvent.compositionStart(screen.getByLabelText('제목'));
  if(gate==='busy')await userEvent.click(screen.getByRole('button',{name:'임시 저장'}));
  if(gate==='inert')view.rerender(<div inert><WithLookup initialDocument={doc} onSave={save} onLinkMetadata={request.lookup}/></div>);
  await act(async()=>request.finish());expect(cards(e)[0]!.title).toBe(url);
  if(gate==='composition')fireEvent.compositionEnd(screen.getByLabelText('제목'));
  if(gate==='busy')await act(async()=>finishSave({...doc,html:e.getHTML()}));
 });
 it('checks composition and outer inert gates before starting lookup even if a synthetic click bypasses browser focus rules',async()=>{
  const lookup=vi.fn(async(_input:Input,_signal:AbortSignal)=>result());const view=render(<div inert={false}><WithLookup initialDocument={doc} onLinkMetadata={lookup}/></div>);const e=await editor();act(()=>{e.commands.insertContentAt(0,{type:'cmsLinkCard',attrs:{url,title:url}});});select(e);fireEvent.compositionStart(screen.getByLabelText('제목'));fireEvent.click(screen.getByRole('button',{name:'링크 정보 가져오기'}));expect(lookup).not.toHaveBeenCalled();fireEvent.compositionEnd(screen.getByLabelText('제목'));view.rerender(<div inert><WithLookup initialDocument={doc} onLinkMetadata={lookup}/></div>);fireEvent.click(screen.getByRole('button',{name:'링크 정보 가져오기'}));expect(lookup).not.toHaveBeenCalled();
 });
 it('leaves metadata optional and makes no remote request when no callback is configured',async()=>{
  const fetch=vi.fn();vi.stubGlobal('fetch',fetch);render(<WithLookup initialDocument={doc}/>);const e=await editor();paste(e);select(e);expect(screen.queryByRole('button',{name:/링크 정보/})).toBeNull();await form();expect(screen.queryByRole('button',{name:/링크 정보/})).toBeNull();expect(cards(e)[0]!.title).toBe(url);expect(fetch).not.toHaveBeenCalled();
 });
});
