import {afterEach,describe,expect,it,vi} from 'vitest';
import {act,fireEvent,render,screen} from '@testing-library/react';
import {DocumentMedia} from '@/components/document-media';
const resource='stories.rescue',id='wp:10';
const identity={resource,id,attachment:3,uuid:'01234567-89ab-cdef-0123-456789abcdef',version:1,sha:'a'.repeat(64),variant:'detail_960' as const};
const item={id:3,alt:'원래 ALT',caption:'저장된 설명',width:640,height:1200,image:identity,thumbnail:{...identity,variant:'card_320' as const}};
const page={resource,id,page:1,perPage:20,total:1,hasMore:false,items:[item]};
const toggle=()=>screen.getByRole('button',{name:'사진 목록'});
afterEach(()=>{vi.useRealTimers();vi.unstubAllGlobals();vi.restoreAllMocks();});
describe('current document library GET recovery',()=>{
 it('ends an ignored-abort header wait and lets the operator retry while preserving editor input',async()=>{
 vi.useFakeTimers();const fetcher=vi.fn((_url:string,_init?:RequestInit)=>new Promise<Response>(()=>{}));vi.stubGlobal('fetch',fetcher);
  const insert=vi.fn();render(<><input aria-label="작성 중인 제목" defaultValue="보존할 입력"/><DocumentMedia resource={resource} id={id} enabled onInsert={insert}/></>);
  fireEvent.click(toggle());await act(async()=>{await vi.advanceTimersByTimeAsync(15000);});
  expect(screen.getByRole('alert').textContent).toContain('사진 목록을');expect(screen.getByRole('button',{name:'다시 시도'})).toBeTruthy();expect(fetcher.mock.calls[0]![1]!.signal!.aborted).toBe(true);
  fetcher.mockImplementationOnce(async()=>Response.json(page));await act(async()=>{fireEvent.click(screen.getByRole('button',{name:'다시 시도'}));});
  expect(screen.getByText(item.caption)).toBeTruthy();expect(screen.getByRole('textbox',{name:'작성 중인 제목'})).toHaveProperty('value','보존할 입력');expect(fetcher).toHaveBeenCalledTimes(2);
  fireEvent.click(screen.getByRole('button',{name:'본문에 넣기'}));expect(insert).toHaveBeenCalledTimes(1);expect(insert.mock.calls[0]![0]).toEqual(item);expect(insert.mock.calls[0]![1]).toMatch(/^[a-f0-9-]{36}$/);
 });
 it('uses one deadline for headers plus body and recovers despite a nonsettling stream cancellation',async()=>{
  vi.useFakeTimers();let resolve!:(response:Response)=>void;const cancel=vi.fn(()=>new Promise<void>(()=>{}));
  const fetcher=vi.fn((_url:string,_init?:RequestInit)=>new Promise<Response>(r=>{resolve=r;}));vi.stubGlobal('fetch',fetcher);
  render(<DocumentMedia resource={resource} id={id}/>);fireEvent.click(toggle());
  await act(async()=>{await vi.advanceTimersByTimeAsync(10000);resolve(new Response(new ReadableStream<Uint8Array>({cancel}),{headers:{'Content-Type':'application/json'}}));});
  await act(async()=>{await vi.advanceTimersByTimeAsync(4999);});expect(screen.queryByRole('alert')).toBeNull();
  await act(async()=>{await vi.advanceTimersByTimeAsync(1);});expect(screen.getByRole('alert')).toBeTruthy();expect(cancel).toHaveBeenCalledTimes(1);expect(screen.getByRole('button',{name:'다시 시도'})).toBeTruthy();
 });
 it('cancels an ignored late header body and never overwrites the successful retry',async()=>{
  vi.useFakeTimers();let late!:(response:Response)=>void;const fetcher=vi.fn((_url:string,_init?:RequestInit)=>new Promise<Response>(r=>{late=r;}));vi.stubGlobal('fetch',fetcher);
  render(<DocumentMedia resource={resource} id={id}/>);fireEvent.click(toggle());await act(async()=>{await vi.advanceTimersByTimeAsync(15000);});
  fetcher.mockImplementationOnce(async()=>Response.json(page));await act(async()=>{fireEvent.click(screen.getByRole('button',{name:'다시 시도'}));});
  const cancel=vi.fn(()=>new Promise<void>(()=>{}));await act(async()=>late(new Response(new ReadableStream<Uint8Array>({cancel}),{headers:{'Content-Type':'application/json'}})));
  expect(cancel).toHaveBeenCalledTimes(1);expect(screen.getByText(item.caption)).toBeTruthy();expect(screen.queryByRole('alert')).toBeNull();expect(fetcher).toHaveBeenCalledTimes(2);expect(vi.getTimerCount()).toBe(0);
 });
 it.each(['close','owner','unmount'] as const)('cancels ignored late fetch after %s without private result revival',async(reason)=>{
  vi.useFakeTimers();let late!:(response:Response)=>void;const fetcher=vi.fn((_url:string,_init?:RequestInit)=>new Promise<Response>(r=>{late=r;}));vi.stubGlobal('fetch',fetcher);
  const view=render(<DocumentMedia resource={resource} id={id} enabled onInsert={vi.fn()}/>);fireEvent.click(toggle());const signal=fetcher.mock.calls[0]![1]!.signal!;
  await act(async()=>{if(reason==='close')fireEvent.click(toggle());else if(reason==='owner')view.rerender(<DocumentMedia resource={resource} id="wp:20" enabled onInsert={vi.fn()}/>);else view.unmount();});
  expect(signal.aborted).toBe(true);expect(vi.getTimerCount()).toBe(0);
  const cancel=vi.fn();await act(async()=>late(new Response(new ReadableStream<Uint8Array>({cancel}),{headers:{'Content-Type':'application/json'}})));
  expect(cancel).toHaveBeenCalledTimes(1);expect(screen.queryByText(item.caption)).toBeNull();expect(screen.queryByRole('alert')).toBeNull();expect(screen.queryByRole('button',{name:'본문에 넣기'})).toBeNull();
 });
 it('retries only the current second page and keeps old gallery choices cleared',async()=>{
  vi.useFakeTimers();const secondItem={...item,id:4,caption:'두 번째 페이지 사진',image:{...identity,attachment:4},thumbnail:{...identity,attachment:4,variant:'card_320' as const}};
  const insert=vi.fn(),first={...page,total:21,hasMore:true},second={...page,page:2,total:21,items:[secondItem]};
  const fetcher=vi.fn((_url:string,_init?:RequestInit)=>Promise.resolve(Response.json(first)));fetcher.mockImplementationOnce(async()=>Response.json(first)).mockImplementationOnce(()=>new Promise<Response>(()=>{})).mockImplementationOnce(async()=>Response.json(second));vi.stubGlobal('fetch',fetcher);
  render(<DocumentMedia resource={resource} id={id} enabled onInsertGallery={insert}/>);await act(async()=>{fireEvent.click(toggle());});fireEvent.click(screen.getByRole('checkbox'));fireEvent.click(screen.getByRole('button',{name:'다음 사진'}));
  await act(async()=>{await vi.advanceTimersByTimeAsync(15000);});expect(screen.queryByRole('checkbox')).toBeNull();
  await act(async()=>{fireEvent.click(screen.getByRole('button',{name:'다시 시도'}));});
  expect(fetcher.mock.calls[2]![0]).toBe('/api/cms/media-library?resource=stories.rescue&id=wp%3A10&page=2&perPage=20');expect(screen.getByRole('checkbox')).toHaveProperty('checked',false);expect(screen.getByText(secondItem.caption)).toBeTruthy();expect(insert).not.toHaveBeenCalled();expect(screen.getByRole('button',{name:'선택한 사진을 갤러리로 넣기'})).toHaveProperty('disabled',true);
 });
 it('allows read-only retry after edit permission is withdrawn without exposing insert controls',async()=>{
  vi.useFakeTimers();const fetcher=vi.fn((_url:string,_init?:RequestInit)=>new Promise<Response>(()=>{}));vi.stubGlobal('fetch',fetcher);const insert=vi.fn();
  const view=render(<DocumentMedia resource={resource} id={id} enabled onInsert={insert}/>);fireEvent.click(toggle());await act(async()=>{await vi.advanceTimersByTimeAsync(15000);});
  view.rerender(<DocumentMedia resource={resource} id={id} enabled={false} onInsert={insert}/>);fetcher.mockImplementationOnce(async()=>Response.json(page));await act(async()=>{fireEvent.click(screen.getByRole('button',{name:'다시 시도'}));});
  expect(screen.getByText(item.caption)).toBeTruthy();expect(screen.queryByRole('button',{name:'본문에 넣기'})).toBeNull();expect(insert).not.toHaveBeenCalled();
 });
 it.each([401,403,404,503])('uses safe status %s without waiting for or displaying the error body',async(status)=>{
  const cancel=vi.fn(()=>new Promise<void>(()=>{}));vi.stubGlobal('fetch',vi.fn(async()=>new Response(new ReadableStream<Uint8Array>({cancel}),{status,headers:{'Content-Type':'text/html'}})));
  render(<DocumentMedia resource={resource} id={id}/>);await act(async()=>{fireEvent.click(toggle());});
  expect(screen.getByRole('alert').textContent).toBe(status===401?'로그인이 필요합니다.':status===403?'사진을 볼 권한이 없습니다.':status===404?'사진을 찾을 수 없습니다.':'사진을 불러올 수 없습니다. 다시 시도해 주세요.');expect(cancel).toHaveBeenCalledTimes(1);expect(screen.getByRole('button',{name:'다시 시도'})).toBeTruthy();
 });
 it.each(['gzip','br','deflate','identity'])('accepts a bounded decoded %s JSON page and preserves photo identity',async(encoding)=>{
  const text=JSON.stringify(page),length=encoding==='identity'?new TextEncoder().encode(text).length:12;
  const fetcher=vi.fn(async(_url:string,_init?:RequestInit)=>new Response(text,{headers:{'Content-Type':'application/json; charset=UTF-8','Content-Encoding':encoding,'Content-Length':String(length)}}));vi.stubGlobal('fetch',fetcher);const insert=vi.fn();
  render(<DocumentMedia resource={resource} id={id} enabled onInsert={insert}/>);await act(async()=>{fireEvent.click(toggle());});fireEvent.click(screen.getByRole('button',{name:'본문에 넣기'}));expect(insert.mock.calls[0]![0]).toEqual(item);
  expect(fetcher.mock.calls[0]![0]).toBe('/api/cms/media-library?resource=stories.rescue&id=wp%3A10&page=1&perPage=20');expect(fetcher.mock.calls[0]![1]).toMatchObject({credentials:'same-origin',cache:'no-store',redirect:'error'});
 });
 it.each(['mime','wireLimit','decodedLimit','identityLength','encoding','utf8','bom'] as const)('rejects %s with safe recoverable feedback',async(failure)=>{
  const headers:Record<string,string>={'Content-Type':'application/json'};let bytes:Uint8Array=new TextEncoder().encode(JSON.stringify(page));
  if(failure==='mime')headers['Content-Type']='text/html';
  if(failure==='wireLimit')headers['Content-Length']=String(2*1024*1024+1);
  if(failure==='decodedLimit'){headers['Content-Encoding']='gzip';headers['Content-Length']='12';bytes=new Uint8Array(2*1024*1024+1);}
  if(failure==='identityLength')headers['Content-Length']='12';
  if(failure==='encoding')headers['Content-Encoding']='unknown';
  if(failure==='utf8')bytes=new Uint8Array([255]);if(failure==='bom'){const combined=new Uint8Array(bytes.length+3);combined.set([239,187,191]);combined.set(bytes,3);bytes=combined;}
  vi.stubGlobal('fetch',vi.fn(async()=>new Response(bytes.slice().buffer,{headers})));
  render(<DocumentMedia resource={resource} id={id}/>);await act(async()=>{fireEvent.click(toggle());});expect(screen.getByRole('alert').textContent).toBe('사진을 불러올 수 없습니다. 다시 시도해 주세요.');expect(screen.queryByText(item.caption)).toBeNull();expect(screen.getByRole('button',{name:'다시 시도'})).toBeTruthy();
 });
});
