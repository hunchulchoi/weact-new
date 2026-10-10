import {afterEach,describe,it,expect,vi} from 'vitest';
import {act,fireEvent,render,screen} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {Editor} from '@tiptap/core';
import {buildExtensions} from '@/lib/editor/extensions';
import {SelectedLinkCardUrl} from '@/components/SelectedLinkCardUrl';
import type {LinkMetadataInput,LinkMetadataResult} from '@/contracts/link-metadata';
const owner={resource:'stories.rescue',id:'wp:10',version:'sha256:'+'a'.repeat(64)};
const metadata:LinkMetadataResult={url:'https://weact.org/new',title:'새 소식 제목',description:'실제 제공된 설명',source:'weact.org',provider:'web',videoId:null,fetchedAt:'2026-10-10T06:00:00.000Z'};
let editor:Editor;
function setup(lookup:(input:LinkMetadataInput,signal:AbortSignal)=>Promise<LinkMetadataResult>,extra:Record<string,unknown>={}){
 editor=new Editor({element:document.createElement('div'),extensions:buildExtensions(),content:'<aside data-weact-link-card="1"><a href="https://weact.org/old"><strong>내 제목</strong><span>weact.org</span></a></aside><p>기존 본문</p>'});editor.commands.setNodeSelection(0);
 const props={editor,target:{pos:0,node:editor.state.doc.nodeAt(0)!},owner,scopeToken:{},enabled:true,canAct:()=>true,onRequest:lookup,...extra};return {props,view:render(<SelectedLinkCardUrl {...props}/>)};
}
async function request(){fireEvent.change(screen.getByLabelText('새 카드 주소'),{target:{value:'https://weact.org/new'}});await userEvent.click(screen.getByRole('button',{name:'새 주소 정보 가져오기'}));}
afterEach(()=>{editor?.destroy();vi.restoreAllMocks();vi.useRealTimers();});
describe('selected link URL review workflow',()=>{
 it('looks up the new URL with current owner/version but changes no body until explicit review',async()=>{
  const lookup=vi.fn(async()=>metadata);setup(lookup);const before=editor.getHTML();await request();expect(lookup).toHaveBeenCalledWith({...owner,url:metadata.url},expect.any(AbortSignal));
  expect(screen.getByText('실제 제공된 설명')).toBeTruthy();expect(editor.getHTML()).toBe(before);expect(screen.getByRole('checkbox',{name:'가져온 제목도 적용'})).toHaveProperty('checked',false);
  await userEvent.click(screen.getByRole('button',{name:'검토한 주소로 교체'}));expect(editor.getHTML()).toContain('https://weact.org/new');expect(editor.getHTML()).toContain('<strong>내 제목</strong>');expect(editor.getHTML()).toContain('기존 본문');
 });
 it('applies a fetched title only after explicit checkbox consent',async()=>{
  setup(async()=>metadata);await request();await userEvent.click(screen.getByRole('checkbox',{name:'가져온 제목도 적용'}));await userEvent.click(screen.getByRole('button',{name:'검토한 주소로 교체'}));expect(editor.getHTML()).toContain('<strong>새 소식 제목</strong>');
 });
 it('shows the exact fetched address after a source-validated redirect and applies only that reviewed URL',async()=>{
  setup(async()=>({...metadata,url:'https://www.weact.org/redirected',source:'www.weact.org'}));await request();expect(screen.getByText('조회 후 주소')).toBeTruthy();expect(screen.getByText('https://www.weact.org/redirected')).toBeTruthy();await userEvent.click(screen.getByRole('button',{name:'검토한 주소로 교체'}));expect(editor.getHTML()).toContain('https://www.weact.org/redirected');
 });
 it('offers safe failure and retry without changing the current URL or revealing exceptions',async()=>{
  const lookup=vi.fn().mockRejectedValueOnce(new Error('secret nonce cookie')).mockResolvedValue(metadata);setup(lookup);const before=editor.getHTML();await request();expect((await screen.findByRole('alert')).textContent).toBe('링크 정보를 가져오지 못했습니다. 기존 카드는 그대로 유지됩니다.');expect(document.body.textContent).not.toContain('secret');expect(editor.getHTML()).toBe(before);await userEvent.click(screen.getByRole('button',{name:'새 주소 정보 가져오기'}));await screen.findByRole('button',{name:'검토한 주소로 교체'});
 });
 it('rejects forbidden raw URLs before requesting metadata',async()=>{
  const lookup=vi.fn(async()=>metadata);setup(lookup);fireEvent.change(screen.getByLabelText('새 카드 주소'),{target:{value:'http://127.0.0.1/private'}});await userEvent.click(screen.getByRole('button',{name:'새 주소 정보 가져오기'}));expect(lookup).not.toHaveBeenCalled();expect(screen.getByRole('alert').textContent).toBe('다른 공개 HTTPS 주소를 입력해 주세요.');
 });
 it('cancels a pending old URL when another URL is typed, ignoring late metadata',async()=>{
  let resolve!:(value:LinkMetadataResult)=>void;let signal!:AbortSignal;setup((_input,next)=>{signal=next;return new Promise(r=>{resolve=r;});});await request();fireEvent.change(screen.getByLabelText('새 카드 주소'),{target:{value:'https://weact.org/other'}});expect(signal.aborted).toBe(true);await act(async()=>resolve(metadata));expect(screen.queryByRole('button',{name:'검토한 주소로 교체'})).toBeNull();expect(editor.getHTML()).toContain('https://weact.org/old');
 });
 it('cancels and masks the proposal on owner/version/scope/permission refresh',async()=>{
  let resolve!:(value:LinkMetadataResult)=>void;let signal!:AbortSignal;const {props,view}=setup((_input,next)=>{signal=next;return new Promise(r=>{resolve=r;});});await request();view.rerender(<SelectedLinkCardUrl {...props} owner={{...owner,version:'sha256:'+'b'.repeat(64)}} scopeToken={{}} enabled={false}/>);expect(signal.aborted).toBe(true);await act(async()=>resolve(metadata));expect(screen.queryByText(metadata.description!)).toBeNull();expect(screen.queryByRole('button',{name:'검토한 주소로 교체'})).toBeNull();
 });
 it('requires fresh current selection and authority again at application time',async()=>{
  const canAct=vi.fn(()=>true);setup(async()=>metadata,{canAct});await request();canAct.mockReturnValue(false);await userEvent.click(screen.getByRole('button',{name:'검토한 주소로 교체'}));expect(editor.getHTML()).toContain('https://weact.org/old');expect(screen.queryByText(metadata.description!)).toBeNull();
 });
 it('keeps Korean composing URL input editable while structural actions are blocked',async()=>{
  const lookup=vi.fn(async()=>metadata),composition=vi.fn();setup(lookup,{onComposition:composition});const input=screen.getByLabelText('새 카드 주소');fireEvent.compositionStart(input);fireEvent.change(input,{target:{value:'https://weact.org/한글'}});expect(input).toHaveProperty('disabled',false);expect(screen.getByRole('button',{name:'새 주소 정보 가져오기'})).toHaveProperty('disabled',true);expect(lookup).not.toHaveBeenCalled();fireEvent.compositionEnd(input);expect(composition.mock.calls.map(args=>args[0])).toEqual([true,false]);
 });
 it('bounds an ignored metadata callback and cancels without replacing the card',async()=>{
  vi.useFakeTimers();let signal!:AbortSignal;setup((_input,next)=>{signal=next;return new Promise(()=>{});});fireEvent.change(screen.getByLabelText('새 카드 주소'),{target:{value:metadata.url}});fireEvent.click(screen.getByRole('button',{name:'새 주소 정보 가져오기'}));await act(async()=>vi.advanceTimersByTimeAsync(15000));expect(signal.aborted).toBe(true);expect(screen.getByRole('alert')).toBeTruthy();expect(editor.getHTML()).toContain('https://weact.org/old');
 });
 it('shows actual missing metadata and keeps the manual title on review and apply',async()=>{
  setup(async()=>({...metadata,title:null,description:null}));await request();expect(screen.getByText('제목 정보가 없습니다. 현재 제목을 유지합니다.')).toBeTruthy();expect(screen.getByText('설명 정보가 없습니다.')).toBeTruthy();expect(screen.queryByRole('checkbox')).toBeNull();
  await userEvent.click(screen.getByRole('button',{name:'검토한 주소로 교체'}));expect(editor.state.doc.firstChild?.attrs.title).toBe('내 제목');expect(editor.state.doc.firstChild?.attrs.description).toBeNull();
 });
 it('rejects inconsistent service metadata without rendering or applying its alleged result',async()=>{
  setup(async()=>({...metadata,source:'hidden-private-source'}));await request();expect(await screen.findByRole('alert')).toBeTruthy();expect(document.body.textContent).not.toContain('hidden-private-source');expect(screen.queryByRole('button',{name:'검토한 주소로 교체'})).toBeNull();
 });
 it('does not duplicate a metadata request even when the handler is triggered twice immediately',async()=>{
  let resolve!:(value:LinkMetadataResult)=>void;const lookup=vi.fn(()=>new Promise<LinkMetadataResult>(r=>{resolve=r;}));setup(lookup);
  fireEvent.change(screen.getByLabelText('새 카드 주소'),{target:{value:metadata.url}});const button=screen.getByRole('button',{name:'새 주소 정보 가져오기'});act(()=>{fireEvent.click(button);fireEvent.click(button);});await act(async()=>Promise.resolve());expect(lookup).toHaveBeenCalledOnce();await act(async()=>resolve(metadata));
 });
});
