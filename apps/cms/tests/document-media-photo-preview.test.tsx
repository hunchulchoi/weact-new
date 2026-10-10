import {StrictMode} from 'react';
import {afterEach,describe,expect,it,vi} from 'vitest';
import {act,fireEvent,render,screen,within} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {DocumentMedia} from '@/components/document-media';
const resource='stories.rescue',id='wp:10';
function asset(attachment=3){const image={resource,id,attachment,uuid:'01234567-89ab-cdef-0123-'+String(attachment).padStart(12,'0'),version:2,sha:'a'.repeat(64),variant:'detail_960' as const};return{id:attachment,alt:'원래 ALT '+attachment,caption:'저장된 설명 '+attachment+'\n두 번째 줄',width:640,height:1200,image,thumbnail:{...image,variant:'card_320' as const}};}
const item=asset(),page={resource,id,page:1,perPage:20,total:2,hasMore:false,items:[item,asset(4)]};
const toggle=()=>screen.getByRole('button',{name:'사진 목록'});
const open=()=>screen.getByRole('button',{name:'사진 3 크게 보기'});
const dialog=()=>screen.getByRole('dialog',{name:'저장된 사진 크게 보기'});
const close=()=>within(dialog()).getByRole('button',{name:'사진 닫기'});
function loaded(image:HTMLImageElement,width=640,height=1200,decode:()=>Promise<void>=()=>Promise.resolve()){
 Object.defineProperties(image,{naturalWidth:{value:width,configurable:true},naturalHeight:{value:height,configurable:true},decode:{value:decode,configurable:true}});
 return act(async()=>{fireEvent.load(image);});
}
async function setup(props:Partial<Parameters<typeof DocumentMedia>[0]>={}){
 const fetcher=vi.fn(async()=>Response.json(page));vi.stubGlobal('fetch',fetcher);
 const view=render(<DocumentMedia resource={resource} id={id} {...props}/>);
 await act(async()=>{fireEvent.click(toggle());});return{view,fetcher};
}
afterEach(()=>{vi.useRealTimers();vi.unstubAllGlobals();vi.restoreAllMocks();});
describe('existing document photo detail preview',()=>{
 it('uses the exact saved detail identity only after explicit open, including in read-only libraries',async()=>{
  const {fetcher}=await setup();expect(screen.queryByRole('dialog')).toBeNull();expect(document.querySelector('img[src*="detail_960"]')).toBeNull();
  fireEvent.click(open());const image=within(dialog()).getByRole('img',{name:item.alt}) as HTMLImageElement;
  expect(image.getAttribute('src')).toBe('/api/cms/media?resource=stories.rescue&id=wp%3A10&attachment=3&uuid='+item.image.uuid+'&version=2&sha='+item.image.sha+'&variant=detail_960');
  expect(within(dialog()).getByText(item.caption,{normalizer:text=>text})).toBeTruthy();expect(within(dialog()).getByRole('status').textContent).toContain('불러오는 중');
  await loaded(image);expect(within(dialog()).queryByRole('status')).toBeNull();expect(fetcher).toHaveBeenCalledTimes(1);
  expect(screen.queryByRole('button',{name:'본문에 넣기'})).toBeNull();
 });
 it('preserves gallery click order and all original values without selecting or inserting on preview',async()=>{
  const gallery=vi.fn(),insert=vi.fn(),featured=vi.fn();await setup({enabled:true,onInsertGallery:gallery,onInsert:insert,onFeatured:featured});
  fireEvent.click(screen.getByRole('checkbox',{name:asset(4).caption+' 갤러리 선택'}));fireEvent.click(screen.getByRole('checkbox',{name:item.caption+' 갤러리 선택'}));
  fireEvent.click(open());await loaded(within(dialog()).getByRole('img') as HTMLImageElement);fireEvent.click(close());
  expect(insert).not.toHaveBeenCalled();expect(featured).not.toHaveBeenCalled();expect(gallery).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button',{name:'선택한 사진을 갤러리로 넣기'}));expect(gallery.mock.calls[0]?.[0]).toEqual([page.items[1],page.items[0]]);
 });
 it('opens with Enter, closes with Escape, and restores focus to the original preview button',async()=>{
  await setup();const user=userEvent.setup();open().focus();await user.keyboard('{Enter}');expect(document.activeElement).toBe(close());
  await user.keyboard('{Escape}');expect(screen.queryByRole('dialog')).toBeNull();expect(document.activeElement).toBe(open());
 });
 it('shows safe image error and retries the same fixed identity without metadata refetch',async()=>{
  const {fetcher}=await setup();fireEvent.click(open());const old=within(dialog()).getByRole('img') as HTMLImageElement,src=old.getAttribute('src');
  fireEvent.error(old);expect(within(dialog()).getByRole('alert').textContent).toBe('사진을 불러올 수 없습니다. 다시 시도해 주세요.');
  expect(within(dialog()).queryByRole('img')).toBeNull();fireEvent.click(within(dialog()).getByRole('button',{name:'사진 다시 불러오기'}));
  const current=within(dialog()).getByRole('img') as HTMLImageElement;expect(current).not.toBe(old);expect(current.getAttribute('src')).toBe(src);
  fireEvent.error(old);await loaded(current);expect(within(dialog()).queryByRole('alert')).toBeNull();expect(fetcher).toHaveBeenCalledTimes(1);
 });
 it('bounds an image that never loads to five seconds and leaves close/retry usable',async()=>{
  await setup();vi.useFakeTimers();fireEvent.click(open());await act(async()=>{await vi.advanceTimersByTimeAsync(4999);});expect(within(dialog()).queryByRole('alert')).toBeNull();
  await act(async()=>{await vi.advanceTimersByTimeAsync(1);});expect(within(dialog()).getByRole('alert')).toBeTruthy();fireEvent.click(close());expect(screen.queryByRole('dialog')).toBeNull();
 });
 it('does not restart the whole deadline when headers/load arrive late or decode ignores cancellation',async()=>{
  await setup();vi.useFakeTimers();fireEvent.click(open());const image=within(dialog()).getByRole('img') as HTMLImageElement;let finish!:()=>void;
  await act(async()=>{await vi.advanceTimersByTimeAsync(4000);});await loaded(image,640,1200,()=>new Promise<void>(resolve=>{finish=resolve;}));
  await act(async()=>{await vi.advanceTimersByTimeAsync(1000);});expect(within(dialog()).getByRole('alert')).toBeTruthy();await act(async()=>{finish();});
  expect(within(dialog()).queryByRole('img')).toBeNull();expect(within(dialog()).getByRole('alert')).toBeTruthy();
 });
 it.each([[961,1200],[640,16385],[639,1200],[640,1199],[0,0]])('rejects decoded dimensions %sx%s that do not match the current manifest',async(width,height)=>{
  await setup();fireEvent.click(open());await loaded(within(dialog()).getByRole('img') as HTMLImageElement,width,height);expect(within(dialog()).getByRole('alert')).toBeTruthy();
 });
 it('rejects decode failure without leaking its underlying error',async()=>{
  await setup();fireEvent.click(open());await loaded(within(dialog()).getByRole('img') as HTMLImageElement,640,1200,()=>Promise.reject(new Error('cookie internal s3')));
  expect(within(dialog()).getByRole('alert')).toBeTruthy();expect(document.body.textContent).not.toContain('cookie internal s3');
 });
 it('closes on enabled authority changes while leaving a fresh read-only preview available',async()=>{
  const {view}=await setup({enabled:true});fireEvent.click(open());const old=within(dialog()).getByRole('img') as HTMLImageElement;
  view.rerender(<DocumentMedia resource={resource} id={id} enabled={false}/>);expect(screen.queryByRole('dialog')).toBeNull();fireEvent.error(old);
  expect(screen.queryByRole('alert')).toBeNull();view.rerender(<DocumentMedia resource={resource} id={id} enabled/>);
  expect(screen.queryByRole('dialog')).toBeNull();fireEvent.click(open());expect(dialog()).toBeTruthy();
 });
 it('wipes a preview on owner/version-key replacement and never revives its late image',async()=>{
  const {view}=await setup();fireEvent.click(open());const old=within(dialog()).getByRole('img') as HTMLImageElement;let finish!:()=>void;
  await loaded(old,640,1200,()=>new Promise<void>(resolve=>{finish=resolve;}));
  view.rerender(<DocumentMedia key="new-version" resource={resource} id="wp:11"/>);expect(screen.queryByRole('dialog')).toBeNull();expect(old.getAttribute('src')).toBeNull();
  await act(async()=>{finish();fireEvent.error(old);});expect(screen.queryByRole('alert')).toBeNull();expect(toggle().getAttribute('aria-expanded')).toBe('false');
 });
 it('wipes on library close/requery and keeps late errors out of the next result',async()=>{
  const {fetcher}=await setup();fireEvent.click(open());const old=within(dialog()).getByRole('img') as HTMLImageElement;
  fireEvent.click(toggle());expect(screen.queryByRole('dialog')).toBeNull();expect(old.getAttribute('src')).toBeNull();
  await act(async()=>{fireEvent.click(toggle());});fireEvent.error(old);expect(screen.queryByRole('alert')).toBeNull();expect(fetcher).toHaveBeenCalledTimes(2);
 });
 it('guards opening, closing, retry and Escape while externally inert or composing',async()=>{
  await setup();const host=toggle().parentElement!;host.setAttribute('inert','');fireEvent.click(open());expect(screen.queryByRole('dialog')).toBeNull();host.removeAttribute('inert');
  fireEvent.compositionStart(open());fireEvent.click(open());expect(screen.queryByRole('dialog')).toBeNull();fireEvent.compositionEnd(open());fireEvent.click(open());
  fireEvent.compositionStart(close());fireEvent.keyDown(dialog(),{key:'Escape'});fireEvent.click(close());expect(dialog()).toBeTruthy();fireEvent.compositionEnd(close());
  fireEvent.keyDown(dialog(),{key:'Escape',isComposing:true,keyCode:229});expect(dialog()).toBeTruthy();host.setAttribute('inert','');fireEvent.click(close());expect(dialog()).toBeTruthy();
  host.removeAttribute('inert');fireEvent.click(close());expect(screen.queryByRole('dialog')).toBeNull();
 });
 it('does not generate a detail preview for foreign or malformed image identities',async()=>{
  const bad={...item,image:{...item.image,id:'wp:99'}};vi.stubGlobal('fetch',async()=>Response.json({...page,items:[bad],total:1}));
  render(<DocumentMedia resource={resource} id={id}/>);await act(async()=>{fireEvent.click(toggle());});expect(screen.queryByRole('button',{name:'사진 3 크게 보기'})).toBeNull();expect(screen.queryByRole('dialog')).toBeNull();
 });
 it('wipes a preview when page membership changes and ignores the former image',async()=>{
  const fetcher=vi.fn().mockResolvedValueOnce(Response.json({...page,total:21,hasMore:true})).mockResolvedValueOnce(Response.json({...page,page:2,total:21,items:[asset(23)],hasMore:false}));vi.stubGlobal('fetch',fetcher);
  render(<DocumentMedia resource={resource} id={id}/>);await act(async()=>{fireEvent.click(toggle());});fireEvent.click(open());const image=within(dialog()).getByRole('img') as HTMLImageElement;
  await act(async()=>{fireEvent.click(screen.getByRole('button',{name:'다음 사진'}));});expect(screen.queryByRole('dialog')).toBeNull();expect(image.getAttribute('src')).toBeNull();fireEvent.error(image);
  expect(screen.queryByRole('alert')).toBeNull();expect(screen.getByRole('button',{name:'사진 23 크게 보기'})).toBeTruthy();expect(fetcher).toHaveBeenCalledTimes(2);
 });
 it('blocks retry under inert or composition and retries only after the current interaction is allowed',async()=>{
  await setup();fireEvent.click(open());fireEvent.error(within(dialog()).getByRole('img'));const retry=within(dialog()).getByRole('button',{name:'사진 다시 불러오기'}),host=toggle().parentElement!;
  host.setAttribute('inert','');fireEvent.click(retry);expect(within(dialog()).queryByRole('img')).toBeNull();host.removeAttribute('inert');
  fireEvent.compositionStart(retry);fireEvent.click(retry);expect(within(dialog()).queryByRole('img')).toBeNull();fireEvent.compositionEnd(retry);fireEvent.click(retry);
  expect(within(dialog()).getByRole('img')).toBeTruthy();
 });
 it('preserves plain literal ALT/caption text without generating extra markup or network URLs',async()=>{
  const plain={...item,alt:'원문 <img src="https://foreign.test/">',caption:'<script>원문</script>\n[gallery]'};
  vi.stubGlobal('fetch',async()=>Response.json({...page,items:[plain],total:1}));render(<DocumentMedia resource={resource} id={id}/>);await act(async()=>{fireEvent.click(toggle());});fireEvent.click(open());
  expect(within(dialog()).getByRole('img').getAttribute('alt')).toBe(plain.alt);expect(within(dialog()).getByText(plain.caption,{normalizer:text=>text})).toBeTruthy();
  expect(dialog().querySelector('script,iframe,a')).toBeNull();expect(dialog().querySelectorAll('img')).toHaveLength(1);
 });
 it('restores the fixed src after StrictMode cleanup and cancels the timer on explicit close',async()=>{
  vi.stubGlobal('fetch',async()=>Response.json(page));render(<StrictMode><DocumentMedia resource={resource} id={id}/></StrictMode>);await act(async()=>{fireEvent.click(toggle());});
  vi.useFakeTimers();const timeout=vi.spyOn(globalThis,'setTimeout'),clear=vi.spyOn(globalThis,'clearTimeout');fireEvent.click(open());const image=within(dialog()).getByRole('img') as HTMLImageElement;
  const deadlines=timeout.mock.calls.flatMap((call,index)=>call[1]===5000?[timeout.mock.results[index]?.value]:[]);
  expect(image.getAttribute('src')).toContain('variant=detail_960');expect(deadlines.length).toBeGreaterThan(0);await loaded(image);expect(clear).toHaveBeenCalledWith(deadlines.at(-1));
  fireEvent.click(close());expect(image.getAttribute('src')).toBeNull();expect(screen.queryByRole('dialog')).toBeNull();
 });
});
