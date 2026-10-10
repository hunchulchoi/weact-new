import {afterEach,beforeAll,describe,expect,it,vi} from 'vitest';
import {act,fireEvent,render,screen,waitFor} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type {Editor} from '@tiptap/core';
import {NodeSelection} from '@tiptap/pm/state';
import {BlogEditor} from '../src/components/blog-editor';
import {prepareForEditor} from '../src/server/content-compatibility';
import type {EditorDocument,EditorSaveInput} from '../src/contracts/cms';
import type {LinkMetadataInput,LinkMetadataResult} from '../src/contracts/link-metadata';
const holder=vi.hoisted(()=>({editor:null as Editor|null}));
vi.mock('@tiptap/react',async original=>{const real=await original<typeof import('@tiptap/react')>();return {...real,useEditor:(options:Parameters<typeof real.useEditor>[0])=>{const editor=real.useEditor(options);holder.editor=editor;return editor;}};});
const url='https://weact.org/news',fetchedAt='2026-10-10T06:00:00.000Z';
const doc:EditorDocument={id:'wp:10',source:'wordpress',sourceId:10,publicId:null,resource:'stories.rescue',title:'제목',status:'draft',category:'rescue',author:null,createdAt:null,modifiedAt:null,publishedAt:null,publicUrl:null,version:'sha256:'+'a'.repeat(64),operations:{view:true,edit:true,create:false,delete:false},compatibility:{editable:true,warnings:[]},html:'<p></p>'};
const metadata:LinkMetadataResult={url,title:'조회한 제목',description:'조회한 설명 & 동행 🐶',source:'weact.org',provider:'web',videoId:null,fetchedAt};
const wire='<aside data-weact-link-card="2" data-fetched-at="'+fetchedAt+'"><a href="'+url+'"><strong>직접 쓴 제목</strong><span>weact.org</span><p>기존 설명</p></a></aside><p></p>';
beforeAll(()=>{const rect={x:0,y:0,top:0,left:0,right:0,bottom:0,width:0,height:0,toJSON:()=>({})} as DOMRect;window.Range.prototype.getBoundingClientRect=()=>rect;window.Range.prototype.getClientRects=()=>({item:()=>null,length:0,[Symbol.iterator]:[][Symbol.iterator]}) as unknown as DOMRectList;document.elementFromPoint=()=>null;});
afterEach(()=>{holder.editor=null;vi.restoreAllMocks();vi.unstubAllGlobals();});
async function editor(){await waitFor(()=>expect(holder.editor).toBeTruthy());return holder.editor!;}
function paste(e:Editor){fireEvent.paste(e.view.dom,{clipboardData:{types:['text/plain'],files:[],items:[],getData:(type:string)=>type==='text/plain'?url:''}});}
function cardNode(e:Editor){let card:ReturnType<Editor['state']['doc']['nodeAt']>=null;e.state.doc.descendants(node=>{if(node.type.name==='cmsLinkCard')card=node;});return card!;}
function select(e:Editor){act(()=>e.view.dispatch(e.state.tr.setSelection(NodeSelection.create(e.state.doc,0))));}
async function form(){await waitFor(()=>expect(screen.getByRole('button',{name:'링크 카드'})).toHaveProperty('disabled',false));await userEvent.click(screen.getByRole('button',{name:'링크 카드'}));fireEvent.change(screen.getByLabelText('링크 카드 URL'),{target:{value:url}});}
describe('structured link metadata in editor wire',()=>{
 it('persists fetched description/time with title and reopens supported v2 without any new lookup',async()=>{
  const lookup=vi.fn(async(_input:LinkMetadataInput,_signal:AbortSignal)=>metadata),save=vi.fn(async(input:EditorSaveInput)=>({...doc,html:input.html}));const view=render(<BlogEditor initialDocument={doc} onSave={save} onLinkMetadata={lookup}/>);const e=await editor();paste(e);await waitFor(()=>expect(e.state.doc.nodeAt(0)?.attrs.fetchedAt).toBe(fetchedAt));expect(e.state.doc.nodeAt(0)?.attrs.description).toBe(metadata.description);expect(e.view.dom.querySelector('aside p')?.textContent).toBe(metadata.description);await userEvent.click(screen.getByRole('button',{name:'임시 저장'}));await waitFor(()=>expect(save).toHaveBeenCalledTimes(1));const html=save.mock.calls[0]![0].html;expect(html).toContain('data-weact-link-card="2" data-fetched-at="'+fetchedAt+'"');expect(html).toContain('<p>조회한 설명 &amp; 동행 🐶</p>');expect(prepareForEditor(html).compatibility.editable).toBe(true);view.unmount();render(<BlogEditor initialDocument={{...doc,html}} onLinkMetadata={lookup}/>);const reopened=await editor();expect(reopened.state.doc.nodeAt(0)?.attrs.description).toBe(metadata.description);expect(reopened.state.doc.nodeAt(0)?.attrs.fetchedAt).toBe(fetchedAt);expect(lookup).toHaveBeenCalledTimes(1);
 });
 it('retains a human form title while storing provided metadata in a new card',async()=>{
  const lookup=vi.fn(async()=>metadata);render(<BlogEditor initialDocument={doc} onLinkMetadata={lookup}/>);await form();fireEvent.change(screen.getByLabelText('링크 카드 제목'),{target:{value:'직접 쓴 제목'}});await userEvent.click(screen.getByRole('button',{name:'링크 정보 가져오기'}));await screen.findByText('입력한 제목을 유지했습니다.');await userEvent.click(screen.getByRole('button',{name:'카드 넣기'}));const e=await editor(),node=cardNode(e);expect(node.attrs.title).toBe('직접 쓴 제목');expect(node.attrs.description).toBe(metadata.description);expect(node.attrs.fetchedAt).toBe(fetchedAt);
 });
 it('stores a successful lookup timestamp with nullable missing title/description while retaining the URL title',async()=>{
  const lookup=vi.fn(async()=>({...metadata,title:null,description:null}));render(<BlogEditor initialDocument={doc} onLinkMetadata={lookup}/>);const e=await editor();paste(e);await waitFor(()=>expect(e.state.doc.nodeAt(0)?.attrs.fetchedAt).toBe(fetchedAt));expect(e.state.doc.nodeAt(0)?.attrs.title).toBe(url);expect(e.state.doc.nodeAt(0)?.attrs.description).toBeNull();expect(e.view.dom.querySelector('aside p')).toBeNull();
 });
 it('preserves existing title/description/time on refresh and applies new description only by explicit choice',async()=>{
  const newer={...metadata,description:'새 설명',fetchedAt:'2026-10-11T06:00:00.000Z'};render(<BlogEditor initialDocument={{...doc,html:wire}} onLinkMetadata={async()=>newer}/>);const e=await editor();select(e);await userEvent.click(screen.getByRole('button',{name:'링크 정보 가져오기'}));await screen.findByText('입력한 제목을 유지했습니다.');expect(e.state.doc.nodeAt(0)?.attrs).toMatchObject({title:'직접 쓴 제목',description:'기존 설명',fetchedAt});await userEvent.click(screen.getByLabelText('선택한 카드 제목'));await userEvent.click(screen.getByRole('button',{name:'가져온 설명 적용'}));expect(e.state.doc.nodeAt(0)?.attrs).toMatchObject({title:'직접 쓴 제목',description:'새 설명',fetchedAt:newer.fetchedAt});await userEvent.click(screen.getByRole('button',{name:'가져온 제목 적용'}));expect(e.state.doc.nodeAt(0)?.attrs).toMatchObject({title:metadata.title,description:'새 설명',fetchedAt:newer.fetchedAt});fireEvent.change(screen.getByLabelText('선택한 카드 제목'),{target:{value:'수정한 제목'}});expect(e.state.doc.nodeAt(0)?.attrs).toMatchObject({title:'수정한 제목',description:'새 설명',fetchedAt:newer.fetchedAt});
 });
 it('clears form metadata when its URL changes so metadata cannot be moved to another destination',async()=>{
  render(<BlogEditor initialDocument={doc} onLinkMetadata={async()=>metadata}/>);await form();await userEvent.click(screen.getByRole('button',{name:'링크 정보 가져오기'}));await waitFor(()=>expect(screen.getByLabelText('링크 카드 제목')).toHaveProperty('value',metadata.title));fireEvent.change(screen.getByLabelText('링크 카드 URL'),{target:{value:'https://weact.org/other'}});await userEvent.click(screen.getByRole('button',{name:'카드 넣기'}));const e=await editor();expect(cardNode(e).attrs.description).toBeNull();expect(cardNode(e).attrs.fetchedAt).toBeNull();expect(e.getHTML()).toContain('data-weact-link-card="1"');
 });
 it('rejects invalid description/time before changing any card title or metadata',async()=>{
  render(<BlogEditor initialDocument={doc} onLinkMetadata={async()=>({...metadata,description:'<script>bad</script>'})}/>);const e=await editor();paste(e);await screen.findByText(/링크 정보를 가져오지 못했습니다/);expect(e.state.doc.nodeAt(0)?.attrs.title).toBe(url);expect(e.state.doc.nodeAt(0)?.attrs.description).toBeNull();expect(e.getHTML()).toContain('data-weact-link-card="1"');
 });
});
