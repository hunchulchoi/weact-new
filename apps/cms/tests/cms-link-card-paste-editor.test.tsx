import {afterEach,beforeAll,describe,expect,it,vi} from 'vitest';
import {act,fireEvent,render,screen,waitFor} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {BlogEditor} from '../src/components/blog-editor';
import type {EditorDocument,EditorSaveInput} from '../src/contracts/cms';
const doc:EditorDocument={id:'wp:10',resource:'stories.rescue',source:'wordpress',sourceId:10,publicId:null,title:'제목',status:'draft',category:'rescue',author:null,createdAt:null,modifiedAt:null,publishedAt:null,publicUrl:null,version:'sha256:'+'a'.repeat(64),operations:{view:true,edit:true,create:false,delete:false},compatibility:{editable:true,warnings:[]},html:'<p></p>'};
beforeAll(()=>{const rect={x:0,y:0,top:0,left:0,right:0,bottom:0,width:0,height:0,toJSON:()=>({})} as DOMRect;window.Range.prototype.getBoundingClientRect=()=>rect;window.Range.prototype.getClientRects=()=>({item:()=>null,length:0,[Symbol.iterator]:[][Symbol.iterator]}) as unknown as DOMRectList;document.elementFromPoint=()=>null;});
afterEach(()=>{vi.unstubAllGlobals();vi.restoreAllMocks();});
async function body(){await waitFor(()=>expect(document.querySelector('.ProseMirror')).toBeTruthy());return document.querySelector('.ProseMirror') as HTMLElement;}
function paste(dom:HTMLElement,text='https://weact.org/news') {fireEvent.paste(dom,{clipboardData:{types:['text/plain'],files:[],items:[],getData:(type:string)=>type==='text/plain'?text:''}});}
describe('URL paste authority in the actual blog editor',()=>{
 it.each([
  {label:'뉴스 OG',input:'https://weact.org/news?source=share',url:'https://weact.org/news?source=share',title:'구조 소식',source:'weact.org',description:'현장 구조 기록입니다.'},
  {label:'YouTube',input:'https://youtu.be/Abcdef12_-3?t=42',url:'https://www.youtube.com/watch?v=Abcdef12_-3',title:'구조 영상',source:'www.youtube.com',description:'현장 기록 영상입니다.'},
 ])('automatically enriches a pasted $label URL as a metadata card',async sample=>{
  const metadata={url:sample.url,title:sample.title,description:sample.description,source:sample.source,provider:sample.label==='YouTube'?'youtube' as const:'web' as const,videoId:sample.label==='YouTube'?'Abcdef12_-3':null,fetchedAt:'2026-10-10T06:00:00.000Z'};
  const lookup=vi.fn(async()=>metadata);render(<BlogEditor initialDocument={doc} onLinkMetadata={lookup}/>);const dom=await body();paste(dom,sample.input);
  await waitFor(()=>expect(dom.querySelector('aside p')?.textContent).toBe(sample.description));
  expect(lookup).toHaveBeenCalledWith({id:doc.id,resource:doc.resource,version:doc.version,url:sample.url},expect.any(AbortSignal));
  expect(dom.querySelector('aside strong')?.textContent).toBe(sample.title);expect(dom.querySelector('aside span')?.textContent).toBe(sample.source);
  expect(dom.children[1]?.tagName).toBe('P');
 });
 it('inserts a single static card, continues in the following paragraph and saves native-compatible wire',async()=>{
  const fetch=vi.fn();vi.stubGlobal('fetch',fetch);const save=vi.fn(async(input:EditorSaveInput)=>({...doc,html:input.html}));render(<BlogEditor initialDocument={doc} onSave={save}/>);const dom=await body();paste(dom);expect(dom.querySelectorAll('aside')).toHaveLength(1);expect(dom.children[1]?.tagName).toBe('P');await userEvent.click(screen.getByRole('button',{name:'임시 저장'}));await waitFor(()=>expect(save).toHaveBeenCalledTimes(1));expect(save.mock.calls[0]![0].html).toContain('<strong>https://weact.org/news</strong><span>weact.org</span>');expect(fetch).not.toHaveBeenCalled();
 });
 it('uses the synchronous title composition gate while retaining literal default paste',async()=>{
  render(<BlogEditor initialDocument={doc}/>);const dom=await body();const title=screen.getByLabelText('제목');fireEvent.compositionStart(title);paste(dom);expect(dom.querySelector('aside,a')).toBeNull();expect(dom.textContent).toBe('https://weact.org/news');fireEvent.compositionEnd(title);expect(dom.querySelector('aside')).toBeNull();
 });
 it('does not convert during editor composition or resume automatically after compositionend',async()=>{
  render(<BlogEditor initialDocument={doc}/>);const dom=await body();fireEvent.compositionStart(dom);paste(dom);expect(dom.querySelector('aside')).toBeNull();fireEvent.compositionEnd(dom);expect(dom.querySelector('aside')).toBeNull();
 });
 it('preserves pasted plaintext and dirty input while a save is pending or fails',async()=>{
  let reject!:(cause:Error)=>void;const save=vi.fn(()=>new Promise<EditorDocument>((_yes,no)=>reject=no));render(<BlogEditor initialDocument={doc} onSave={save}/>);const dom=await body();await userEvent.click(screen.getByRole('button',{name:'임시 저장'}));paste(dom);expect(dom.querySelector('aside,a')).toBeNull();expect(dom.textContent).toBe('https://weact.org/news');await act(async()=>reject(new Error('privatefailure')));expect(dom.textContent).toBe('https://weact.org/news');expect(document.querySelector('.be-status')?.textContent).toContain('저장하지 않은 변경');
 });
 it('reads refreshed edit authority rather than the initial granted document',async()=>{
  const view=render(<BlogEditor initialDocument={doc}/>);const dom=await body();view.rerender(<BlogEditor initialDocument={{...doc,operations:{...doc.operations,edit:false}}}/>);await screen.findByLabelText('읽기 전용 원문');paste(dom);expect(dom.querySelector('aside')).toBeNull();expect(screen.queryByRole('button',{name:'임시 저장'})).toBeNull();
 });
 it('does not convert while the workspace is inert for another mutation',async()=>{
  render(<div inert><BlogEditor initialDocument={doc}/></div>);const dom=await body();paste(dom);expect(dom.querySelector('aside,a')).toBeNull();expect(dom.textContent).toBe('https://weact.org/news');
 });
});
