import {StrictMode} from 'react';
import {afterEach,describe,expect,it,vi} from 'vitest';
import {act,fireEvent,render,screen,within} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {DocumentMedia} from '@/components/document-media';
const resource='stories.rescue',id='wp:10';
function asset(attachment=3){const image={resource,id,attachment,uuid:'01234567-89ab-cdef-0123-'+String(attachment).padStart(12,'0'),version:2,sha:'a'.repeat(64),variant:'detail_960' as const};return{id:attachment,alt:'원래 ALT '+attachment,caption:'저장된 설명 '+attachment+'\n두 번째 줄',width:640,height:1200,image,thumbnail:{...image,variant:'card_320' as const}};}
const items=[asset(),asset(4)],page={resource,id,page:1,perPage:20,total:2,hasMore:false,items};
const toggle=()=>screen.getByRole('button',{name:'사진 목록'});
const row=(attachment=3)=>screen.getByRole('listitem',{name:'사진 '+attachment});
const retry=(attachment=3)=>within(row(attachment)).getByRole('button',{name:'사진 '+attachment+' 썸네일 다시 불러오기'}) as HTMLButtonElement;
const image=(attachment=3)=>within(row(attachment)).getByRole('img') as HTMLImageElement;
async function setup(props:Partial<Parameters<typeof DocumentMedia>[0]>={}){
 const fetcher=vi.fn(async()=>Response.json(page));vi.stubGlobal('fetch',fetcher);const view=render(<DocumentMedia resource={resource} id={id} {...props}/>);
 await act(async()=>{fireEvent.click(toggle());});return{view,fetcher};
}
async function load(node:HTMLImageElement,decode:()=>Promise<void>=()=>Promise.resolve(),width=320,height=320){
 Object.defineProperties(node,{decode:{value:decode,configurable:true},naturalWidth:{value:width,configurable:true},naturalHeight:{value:height,configurable:true}});await act(async()=>{fireEvent.load(node);});
}
afterEach(()=>{vi.useRealTimers();vi.unstubAllGlobals();vi.restoreAllMocks();});
describe('saved library thumbnail recovery',()=>{
 it('explicitly retries the same identity in a read-only library, keeping caption and avoiding metadata refetch',async()=>{
  const {fetcher}=await setup();const old=image(),src=old.getAttribute('src');fireEvent.error(old);
  expect(within(row()).getByText('사진을 확인할 수 없습니다.')).toBeTruthy();expect(within(row()).getByText(items[0].caption,{normalizer:text=>text})).toBeTruthy();
  fireEvent.click(retry());const next=image();expect(next).not.toBe(old);expect(next.getAttribute('src')).toBe(src);expect(src).toContain('variant=card_320');
  expect(within(row()).getByRole('status').textContent).toBe('썸네일을 다시 불러오는 중…');expect(retry().disabled).toBe(true);await load(next);
  expect(within(row()).queryByRole('status')).toBeNull();expect(within(row()).queryByText('사진을 확인할 수 없습니다.')).toBeNull();expect(fetcher).toHaveBeenCalledTimes(1);
  expect(screen.queryByRole('button',{name:'본문에 넣기'})).toBeNull();
 });
 it('preserves exact assets and gallery click order while recovering only one thumbnail',async()=>{
  const gallery=vi.fn(),insert=vi.fn(),featured=vi.fn();await setup({enabled:true,onInsertGallery:gallery,onInsert:insert,onFeatured:featured});
  fireEvent.click(screen.getByRole('checkbox',{name:items[1].caption+' 갤러리 선택'}));fireEvent.click(screen.getByRole('checkbox',{name:items[0].caption+' 갤러리 선택'}));
  const unchanged=image(4);fireEvent.error(image());fireEvent.click(retry());await load(image());expect(image(4)).toBe(unchanged);expect(gallery).not.toHaveBeenCalled();expect(insert).not.toHaveBeenCalled();expect(featured).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button',{name:'선택한 사진을 갤러리로 넣기'}));expect(gallery.mock.calls[0]?.[0]).toEqual([items[1],items[0]]);
 });
 it('supports keyboard retry and returns focus to the same photo preview on success',async()=>{
  await setup();fireEvent.error(image());const user=userEvent.setup();retry().focus();await user.keyboard('{Enter}');await load(image());expect(document.activeElement).toBe(within(row()).getByRole('button',{name:'사진 3 크게 보기'}));
 });
 it('does not steal focus from another control after recovery',async()=>{
  await setup();fireEvent.error(image());fireEvent.click(retry());toggle().focus();await load(image());expect(document.activeElement).toBe(toggle());
 });
 it('keeps repeated failure retry explicit and sanitises decode errors',async()=>{
  const {fetcher}=await setup();fireEvent.error(image());fireEvent.click(retry());await load(image(),()=>Promise.reject(new Error('cookie s3 internal')));
  expect(document.body.textContent).not.toContain('cookie s3 internal');expect(retry().disabled).toBe(false);expect(within(row()).queryByRole('img')).toBeNull();expect(fetcher).toHaveBeenCalledTimes(1);
  fireEvent.click(retry());await load(image());expect(within(row()).queryByRole('status')).toBeNull();
 });
 it('bounds retry load plus ignored-abort decode to five seconds without restarting the deadline',async()=>{
  await setup();fireEvent.error(image());vi.useFakeTimers();fireEvent.click(retry());const pending=image();let finish!:()=>void;
  await act(async()=>{await vi.advanceTimersByTimeAsync(4000);});await load(pending,()=>new Promise<void>(resolve=>{finish=resolve;}));
  await act(async()=>{await vi.advanceTimersByTimeAsync(1000);});expect(retry().disabled).toBe(false);expect(within(row()).queryByRole('img')).toBeNull();expect(pending.getAttribute('src')).toBeNull();
  await act(async()=>{finish();fireEvent.error(pending);});expect(within(row()).getByText('사진을 확인할 수 없습니다.')).toBeTruthy();
 });
 it('keeps initial lazy images out of the explicit retry deadline',async()=>{
  await setup();vi.useFakeTimers();await act(async()=>{await vi.advanceTimersByTimeAsync(6000);});expect(image().getAttribute('loading')).toBe('lazy');expect(within(row()).queryByRole('status')).toBeNull();
 });
 it('allows recovery after a no-load timeout without reviving an older pending decode',async()=>{
  await setup();fireEvent.error(image());vi.useFakeTimers();fireEvent.click(retry());const older=image();let finish!:()=>void;await load(older,()=>new Promise<void>(resolve=>{finish=resolve;}));
  await act(async()=>{await vi.advanceTimersByTimeAsync(5000);});fireEvent.click(retry());const current=image();await act(async()=>{finish();fireEvent.error(older);});
  expect(image()).toBe(current);expect(retry().disabled).toBe(true);await act(async()=>{await vi.advanceTimersByTimeAsync(5000);});expect(retry().disabled).toBe(false);expect(current.getAttribute('src')).toBeNull();
 });
 it('keeps a separate large preview usable when its card thumbnail fails',async()=>{
  await setup();fireEvent.error(image());fireEvent.click(within(row()).getByRole('button',{name:'사진 3 크게 보기'}));
  const dialog=screen.getByRole('dialog',{name:'저장된 사진 크게 보기'});expect(within(dialog).getByRole('img').getAttribute('src')).toContain('variant=detail_960');
  expect(retry().disabled).toBe(false);fireEvent.click(within(dialog).getByRole('button',{name:'사진 닫기'}));expect(within(row()).getByText('사진을 확인할 수 없습니다.')).toBeTruthy();
 });
 it.each([[0,0],[321,321],[320,319]])('rejects malformed decoded card dimensions %sx%s',async(width,height)=>{
  await setup();fireEvent.error(image());fireEvent.click(retry());await load(image(),()=>Promise.resolve(),width,height);expect(retry().disabled).toBe(false);expect(within(row()).queryByRole('img')).toBeNull();
 });
 it('ignores detached old load/error callbacks when the current retry succeeds',async()=>{
  await setup();const old=image();fireEvent.error(old);fireEvent.click(retry());const fresh=image();await load(old);fireEvent.error(old);await load(fresh);expect(image()).toBe(fresh);expect(within(row()).queryByRole('status')).toBeNull();
 });
 it('blocks retry while inert, aria-disabled or composing',async()=>{
  await setup();fireEvent.error(image());const host=toggle().parentElement!;
  for(const attribute of ['inert','aria-disabled']){host.setAttribute(attribute,attribute==='inert'?'':'true');fireEvent.click(retry());expect(within(row()).queryByRole('img')).toBeNull();host.removeAttribute(attribute);}
  fireEvent.compositionStart(retry());fireEvent.click(retry());expect(within(row()).queryByRole('img')).toBeNull();fireEvent.compositionEnd(retry());fireEvent.click(retry());await load(image());
 });
 it('discards pending retry on enabled changes and ignores its late callbacks in the new read-only card',async()=>{
  const {view}=await setup({enabled:true});fireEvent.error(image());fireEvent.click(retry());const old=image();let finish!:()=>void;await load(old,()=>new Promise<void>(resolve=>{finish=resolve;}));
  view.rerender(<DocumentMedia resource={resource} id={id} enabled={false}/>);expect(old.getAttribute('src')).toBeNull();expect(image()).not.toBe(old);await act(async()=>{finish();fireEvent.error(old);});
  expect(within(row()).queryByText('사진을 확인할 수 없습니다.')).toBeNull();expect(within(row()).queryByRole('status')).toBeNull();
 });
 it('cleans pending retry on owner/version-key replacement without reviving the old image',async()=>{
  const {view}=await setup();fireEvent.error(image());fireEvent.click(retry());const old=image();view.rerender(<DocumentMedia key="new-version" resource={resource} id="wp:11"/>);
  expect(old.getAttribute('src')).toBeNull();fireEvent.error(old);expect(screen.queryByRole('img')).toBeNull();expect(toggle().getAttribute('aria-expanded')).toBe('false');
 });
 it('cleans retry on page membership changes and library close',async()=>{
  const fetcher=vi.fn().mockResolvedValueOnce(Response.json({...page,total:21,hasMore:true})).mockResolvedValueOnce(Response.json({...page,page:2,items:[asset(23)],total:21,hasMore:false}));vi.stubGlobal('fetch',fetcher);
  render(<DocumentMedia resource={resource} id={id}/>);await act(async()=>{fireEvent.click(toggle());});fireEvent.error(image());fireEvent.click(retry());const old=image();await act(async()=>{fireEvent.click(screen.getByRole('button',{name:'다음 사진'}));});
  expect(old.getAttribute('src')).toBeNull();fireEvent.error(old);expect(within(row(23)).queryByText('사진을 확인할 수 없습니다.')).toBeNull();fireEvent.error(image(23));fireEvent.click(retry(23));const closing=image(23);fireEvent.click(toggle());expect(closing.getAttribute('src')).toBeNull();
 });
 it('does not offer retry for foreign thumbnail identity',async()=>{
  vi.stubGlobal('fetch',async()=>Response.json({...page,total:1,items:[{...items[0],thumbnail:{...items[0].thumbnail,id:'wp:99'}}]}));render(<DocumentMedia resource={resource} id={id}/>);await act(async()=>{fireEvent.click(toggle());});
  expect(within(row()).queryByRole('img')).toBeNull();expect(within(row()).queryByRole('button',{name:'사진 3 썸네일 다시 불러오기'})).toBeNull();
 });
 it('cleans the retry timer and fixed src in StrictMode unmount',async()=>{
  vi.stubGlobal('fetch',async()=>Response.json(page));const view=render(<StrictMode><DocumentMedia resource={resource} id={id}/></StrictMode>);await act(async()=>{fireEvent.click(toggle());});fireEvent.error(image());
  vi.useFakeTimers();const timeout=vi.spyOn(globalThis,'setTimeout'),clear=vi.spyOn(globalThis,'clearTimeout');fireEvent.click(retry());const pending=image();const deadline=timeout.mock.calls.flatMap((call,index)=>call[1]===5000?[timeout.mock.results[index]?.value]:[]).at(-1);
  expect(deadline).toBeDefined();view.unmount();expect(clear).toHaveBeenCalledWith(deadline);expect(pending.getAttribute('src')).toBeNull();
 });
});
