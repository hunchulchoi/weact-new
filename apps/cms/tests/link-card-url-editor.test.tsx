import {afterEach,beforeAll,describe,it,expect,vi} from 'vitest';
import {act,fireEvent,render,screen,waitFor} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type {Editor} from '@tiptap/core';
import {BlogEditor} from '@/components/blog-editor';
import type {EditorDocument,EditorSaveInput} from '@/contracts/cms';
const holder=vi.hoisted(()=>({editor:null as Editor|null}));
vi.mock('@tiptap/react',async original=>{const real=await original<typeof import('@tiptap/react')>();return {...real,useEditor:(...args:Parameters<typeof real.useEditor>)=>{const editor=real.useEditor(...args);holder.editor=editor;return editor;}};});
const metadata={url:'https://weact.org/new',title:'조회된 제목',description:'새 주소 설명',source:'weact.org',provider:'web' as const,videoId:null,fetchedAt:'2026-10-10T06:00:00.000Z'};
const doc:EditorDocument={id:'wp:10',resource:'stories.rescue',source:'wordpress',sourceId:10,publicId:null,title:'본문 제목',status:'draft',category:'rescue',author:null,createdAt:null,modifiedAt:null,publishedAt:null,publicUrl:null,version:'sha256:'+'a'.repeat(64),operations:{view:true,create:false,edit:true,delete:false},compatibility:{editable:true,warnings:[]},html:'<aside data-weact-link-card="1"><a href="https://weact.org/old"><strong>직접 쓴 카드 제목</strong><span>weact.org</span></a></aside><p>주변 본문</p>'};
beforeAll(()=>{const rect={x:0,y:0,top:0,left:0,right:0,bottom:0,width:0,height:0,toJSON:()=>({})} as DOMRect;window.Range.prototype.getBoundingClientRect=()=>rect;window.Range.prototype.getClientRects=()=>({item:()=>null,length:0,[Symbol.iterator]:[][Symbol.iterator]}) as unknown as DOMRectList;document.elementFromPoint=()=>null;});
afterEach(()=>{holder.editor=null;vi.restoreAllMocks();});
async function select(){await waitFor(()=>expect(holder.editor).toBeTruthy());act(()=>{holder.editor!.commands.setNodeSelection(0);});}
describe('actual editor selected link URL replacement wiring',()=>{
 it('uses existing authenticated metadata and stores the exact reviewed URL through the existing save body',async()=>{
  const lookup=vi.fn(async()=>metadata),save=vi.fn(async(input:EditorSaveInput)=>({...doc,html:input.html}));render(<BlogEditor initialDocument={doc} onSave={save} onLinkMetadata={lookup}/>);await select();
  fireEvent.change(screen.getByLabelText('새 카드 주소'),{target:{value:metadata.url}});await userEvent.click(screen.getByRole('button',{name:'새 주소 정보 가져오기'}));await screen.findByRole('button',{name:'검토한 주소로 교체'});
  expect(holder.editor!.getHTML()).toContain('https://weact.org/old');expect(lookup).toHaveBeenCalledWith({id:doc.id,resource:doc.resource,version:doc.version,url:metadata.url},expect.any(AbortSignal));
  await userEvent.click(screen.getByRole('button',{name:'검토한 주소로 교체'}));await userEvent.click(screen.getByRole('button',{name:'임시 저장'}));
  const html=save.mock.calls[0]![0].html;expect(html).toContain('data-weact-link-card="2"');expect(html).toContain('https://weact.org/new');expect(html).toContain('직접 쓴 카드 제목');expect(html).toContain('새 주소 설명');expect(html).toContain('주변 본문');
 });
 it('retains a just-edited title through URL replacement, undo and redo',async()=>{
  render(<BlogEditor initialDocument={doc} onLinkMetadata={async()=>metadata}/>);await select();fireEvent.change(screen.getByLabelText('선택한 카드 제목'),{target:{value:'지금 작성한 제목'}});
  fireEvent.change(screen.getByLabelText('새 카드 주소'),{target:{value:metadata.url}});await userEvent.click(screen.getByRole('button',{name:'새 주소 정보 가져오기'}));await screen.findByRole('button',{name:'검토한 주소로 교체'});await userEvent.click(screen.getByRole('button',{name:'검토한 주소로 교체'}));
  act(()=>{holder.editor!.commands.undo();});expect(holder.editor!.getHTML()).toContain('https://weact.org/old');expect(holder.editor!.getHTML()).toContain('지금 작성한 제목');act(()=>{holder.editor!.commands.redo();});expect(holder.editor!.getHTML()).toContain('https://weact.org/new');expect(holder.editor!.getHTML()).toContain('지금 작성한 제목');
 });
 it('does not present new URL lookup when no authenticated metadata provider exists',async()=>{
  render(<BlogEditor initialDocument={doc}/>);await select();expect(screen.queryByLabelText('새 카드 주소')).toBeNull();
 });
 it('preserves the composing URL draft across actual editor composition state rerenders',async()=>{
  render(<BlogEditor initialDocument={doc} onLinkMetadata={async()=>metadata}/>);await select();const input=screen.getByLabelText('새 카드 주소');
  fireEvent.compositionStart(input);fireEvent.change(input,{target:{value:'https://weact.org/한글주소'}});expect(input).toHaveProperty('disabled',false);
  fireEvent.compositionEnd(input);expect(input).toHaveProperty('value','https://weact.org/한글주소');expect(screen.getByRole('button',{name:'새 주소 정보 가져오기'})).toHaveProperty('disabled',false);
 });
});
