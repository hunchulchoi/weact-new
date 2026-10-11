import {StrictMode} from 'react';
import {act,fireEvent,render,screen,waitFor,within} from '@testing-library/react';
import {afterEach,describe,expect,it,vi} from 'vitest';
import {PendingMediaUploads} from '../src/components/PendingMediaUploads';

const props={resource:'stories.rescue',id:'wp:10',version:'sha256:'+'a'.repeat(64),enabled:true};
const file=(name:string)=>new File([new Uint8Array(12)],name,{type:'image/png'});
const input=()=>screen.getByLabelText('사진 파일 선택');
const row=(name:string)=>screen.getByRole('listitem',{name});
function data(url:string,attachment=3){const query=Object.fromEntries(new URL(url,'https://cms.example.test').searchParams),identity={resource:query.resource,id:query.id,attachment,uuid:'a1421946-9047-4c01-b648-994433365967',version:1,sha:'b'.repeat(64)};return {resource:query.resource,id:query.id,mutationId:query.mutationId,pending:true,expiresAt:Date.now()+900000,asset:{id:attachment,alt:'서버 비공개 대체 텍스트',caption:'서버 비공개 설명',width:640,height:480,thumbnail:{...identity,variant:'card_320'},image:{...identity,variant:'detail_960'}}};}
afterEach(()=>{vi.unstubAllGlobals();vi.restoreAllMocks();vi.useRealTimers();});
describe('server authority loss during a pending photo batch',()=>{
 it.each([401,403])('stops all queued POSTs after HTTP %s instead of automatically sending the next photo',async(status)=>{
  const fetcher=vi.fn(async(url:string)=>fetcher.mock.calls.length===1?Response.json({error:{code:status===401?'AUTH_REQUIRED':'FORBIDDEN'}},{status}):Response.json(data(url)));
  vi.stubGlobal('fetch',fetcher);render(<PendingMediaUploads {...props}/>);
  fireEvent.change(input(),{target:{files:[file('거절된 사진.png'),file('대기 사진.png')]}});await screen.findByRole('alert');await act(async()=>{});
  expect(fetcher).toHaveBeenCalledTimes(1);expect(input()).toHaveProperty('disabled',true);expect(screen.getByRole('button',{name:'사진 선택'})).toHaveProperty('disabled',true);
  expect(row('거절된 사진.png')).toBeTruthy();expect(row('대기 사진.png')).toBeTruthy();expect(screen.queryByText('업로드 완료')).toBeNull();
 });
 it('removes old private results and gallery selections when a later upload loses authority',async()=>{
  let finish!:(response:Response)=>void;const fetcher=vi.fn((url:string)=>fetcher.mock.calls.length===1?Promise.resolve(Response.json(data(url))):new Promise<Response>(resolve=>{finish=resolve;}));
  const insert=vi.fn(),featured=vi.fn(),gallery=vi.fn();vi.stubGlobal('fetch',fetcher);render(<PendingMediaUploads {...props} onInsert={insert} onFeatured={featured} onInsertGallery={gallery}/>);
  fireEvent.change(input(),{target:{files:[file('완료된 사진.png')]}});await screen.findByText('업로드 완료');fireEvent.click(screen.getByRole('checkbox',{name:'완료된 사진.png 갤러리 선택'}));expect(screen.getByText('선택한 임시 사진 1장')).toBeTruthy();
  fireEvent.change(input(),{target:{files:[file('다음 사진.png'),file('그다음 사진.png')]}});await waitFor(()=>expect(fetcher).toHaveBeenCalledTimes(2));
  await act(async()=>finish(Response.json({error:{code:'FORBIDDEN'}},{status:403})));
  expect(fetcher).toHaveBeenCalledTimes(2);expect(screen.queryByRole('img')).toBeNull();expect(document.body.textContent).not.toContain('서버 비공개');expect(screen.getByText('선택한 임시 사진 0장')).toBeTruthy();
  expect(within(row('완료된 사진.png')).queryByRole('button',{name:'본문에 넣기'})).toBeNull();expect(within(row('완료된 사진.png')).queryByRole('button',{name:'대표 사진으로 선택'})).toBeNull();
  expect(insert).not.toHaveBeenCalled();expect(featured).not.toHaveBeenCalled();expect(gallery).not.toHaveBeenCalled();
 });
 it('does not reopen a server-denied queue when only enabled or document version changes',async()=>{
  const fetcher=vi.fn(async(_url:string,_init?:RequestInit)=>Response.json({},{status:403}));vi.stubGlobal('fetch',fetcher);const view=render(<PendingMediaUploads {...props}/>);const original=file('원본 파일.png');
  fireEvent.change(input(),{target:{files:[original,file('아직 보내지 않은 파일.png')]}});await screen.findByRole('alert');
  view.rerender(<PendingMediaUploads {...props} enabled={false}/>);view.rerender(<PendingMediaUploads {...props} version={'sha256:'+'c'.repeat(64)}/>);
  expect(input()).toHaveProperty('disabled',true);expect(screen.getByRole('button',{name:'다시 시도'})).toHaveProperty('disabled',true);fireEvent.click(screen.getByRole('button',{name:'다시 시도'}));fireEvent.change(input(),{target:{files:[file('새 선택.png')]}});await act(async()=>{});
  expect(fetcher).toHaveBeenCalledTimes(1);expect(fetcher.mock.calls[0]![1]?.body).toBe(original);expect(row('원본 파일.png')).toBeTruthy();expect(row('아직 보내지 않은 파일.png')).toBeTruthy();expect(screen.queryByRole('listitem',{name:'새 선택.png'})).toBeNull();
 });
 it('resets only with the existing owner key and does not transfer denied files to the new owner',async()=>{
  const fetcher=vi.fn(async(url:string)=>fetcher.mock.calls.length===1?Response.json({},{status:401}):Response.json(data(url)));vi.stubGlobal('fetch',fetcher);const view=render(<PendingMediaUploads {...props}/>);
  fireEvent.change(input(),{target:{files:[file('이전 소유자.png'),file('이전 대기.png')]}});await screen.findByRole('alert');view.rerender(<PendingMediaUploads {...props} id="wp:20"/>);
  expect(input()).toHaveProperty('disabled',false);expect(screen.queryByRole('listitem')).toBeNull();expect(fetcher).toHaveBeenCalledTimes(1);
  fireEvent.change(input(),{target:{files:[file('새 소유자.png')]}});await screen.findByText('업로드 완료');expect(fetcher).toHaveBeenCalledTimes(2);expect(fetcher.mock.calls[1]![0]).toContain('id=wp%3A20');
 });
 it.each([401,403])('uses HTTP %s without reading an arbitrary error body and cancels it without waiting',async(status)=>{
  const cancel=vi.fn(()=>new Promise<void>(()=>{}));const fetcher=vi.fn(async(_url:string,_init?:RequestInit)=>new Response(new ReadableStream({cancel}),{status,headers:{'Content-Type':'text/html','Content-Length':'999999999'}}));vi.stubGlobal('fetch',fetcher);render(<PendingMediaUploads {...props}/>);
  fireEvent.change(input(),{target:{files:[file('거절.png'),file('대기.png')]}});await screen.findByRole('alert');expect(input()).toHaveProperty('disabled',true);expect(cancel).toHaveBeenCalledTimes(1);expect(fetcher).toHaveBeenCalledTimes(1);expect(document.body.textContent).not.toContain('999999999');
 });
 it('keeps ordinary 503 recovery available even if its error body claims FORBIDDEN',async()=>{
  const fetcher=vi.fn(async(url:string,_init?:RequestInit)=>fetcher.mock.calls.length===1?Response.json({error:{code:'FORBIDDEN'}},{status:503}):Response.json(data(url)));vi.stubGlobal('fetch',fetcher);render(<PendingMediaUploads {...props}/>);const original=file('같은 원본.png');
  fireEvent.change(input(),{target:{files:[original]}});await screen.findByRole('alert');expect(input()).toHaveProperty('disabled',false);fireEvent.click(screen.getByRole('button',{name:'다시 시도'}));await screen.findByText('업로드 완료');
  expect(fetcher.mock.calls[1]![0]).toBe(fetcher.mock.calls[0]![0]);expect(fetcher.mock.calls[1]![1]!.body).toBe(original);expect(fetcher.mock.calls[0]![1]!.body).toBe(original);
 });
 it('ignores a late denial from a replaced owner instead of revoking the new queue',async()=>{
  let old!:(response:Response)=>void;const fetcher=vi.fn((url:string,_init?:RequestInit)=>fetcher.mock.calls.length===1?new Promise<Response>(resolve=>{old=resolve;}):Promise.resolve(Response.json(data(url))));vi.stubGlobal('fetch',fetcher);const view=render(<PendingMediaUploads {...props}/>);
  fireEvent.change(input(),{target:{files:[file('이전 비공개.png')]}});const signal=fetcher.mock.calls[0]![1]!.signal!;view.rerender(<PendingMediaUploads {...props} id="wp:20"/>);expect(signal.aborted).toBe(true);
  fireEvent.change(input(),{target:{files:[file('현재 사진.png')]}});await screen.findByText('업로드 완료');await act(async()=>old(Response.json({},{status:403})));
  expect(input()).toHaveProperty('disabled',false);expect(screen.getByRole('img')).toBeTruthy();expect(screen.queryByRole('alert')).toBeNull();expect(screen.queryByText('이전 비공개.png')).toBeNull();expect(fetcher).toHaveBeenCalledTimes(2);
 });
 it('guards captured old insert, featured and gallery handlers immediately after denial',async()=>{
  let finish!:(response:Response)=>void;const fetcher=vi.fn((url:string)=>fetcher.mock.calls.length===1?Promise.resolve(Response.json(data(url))):new Promise<Response>(resolve=>{finish=resolve;}));const insert=vi.fn(),featured=vi.fn(),gallery=vi.fn();vi.stubGlobal('fetch',fetcher);render(<PendingMediaUploads {...props} onInsert={insert} onFeatured={featured} onInsertGallery={gallery}/>);
  fireEvent.change(input(),{target:{files:[file('완료.png')]}});await screen.findByText('업로드 완료');
  function capturedClick(element:HTMLElement){const key=Object.keys(element).find(key=>key.startsWith('__reactProps$'))!;return (element as unknown as Record<string,{onClick:()=>void}>)[key]!.onClick;}
  const oldInsert=capturedClick(screen.getByRole('button',{name:'본문에 넣기'})),oldFeatured=capturedClick(screen.getByRole('button',{name:'대표 사진으로 선택'}));
  fireEvent.change(input(),{target:{files:[file('거절.png')]}});await waitFor(()=>expect(fetcher).toHaveBeenCalledTimes(2));await act(async()=>finish(Response.json({},{status:403})));
  act(()=>{oldInsert();oldFeatured();});expect(insert).not.toHaveBeenCalled();expect(featured).not.toHaveBeenCalled();expect(gallery).not.toHaveBeenCalled();expect(screen.queryByRole('img')).toBeNull();
 });

 it('rejects a previously eligible gallery callback after its two private receipts were cleared',async()=>{
  let finish!:(response:Response)=>void;const fetcher=vi.fn((url:string)=>fetcher.mock.calls.length<=2?Promise.resolve(Response.json(data(url,fetcher.mock.calls.length+2))):new Promise<Response>(resolve=>{finish=resolve;}));const gallery=vi.fn();vi.stubGlobal('fetch',fetcher);render(<PendingMediaUploads {...props} onInsertGallery={gallery}/>);
  fireEvent.change(input(),{target:{files:[file('첫 사진.png'),file('둘 사진.png')]}});await waitFor(()=>expect(screen.getAllByText('업로드 완료')).toHaveLength(2));fireEvent.click(screen.getByRole('checkbox',{name:'첫 사진.png 갤러리 선택'}));fireEvent.click(screen.getByRole('checkbox',{name:'둘 사진.png 갤러리 선택'}));
  const button=screen.getByRole('button',{name:'선택한 사진을 갤러리로 넣기'}),key=Object.keys(button).find(key=>key.startsWith('__reactProps$'))!;const oldGallery=(button as unknown as Record<string,{onClick:(event:{currentTarget:HTMLElement})=>void}>)[key]!.onClick;expect(button).toHaveProperty('disabled',false);
  fireEvent.change(input(),{target:{files:[file('거절 사진.png')]}});await waitFor(()=>expect(fetcher).toHaveBeenCalledTimes(3));await act(async()=>finish(Response.json({},{status:403})));act(()=>oldGallery({currentTarget:button}));
  expect(gallery).not.toHaveBeenCalled();expect(screen.getByText('선택한 임시 사진 0장')).toBeTruthy();expect(screen.queryByRole('img')).toBeNull();expect(fetcher).toHaveBeenCalledTimes(3);
 });

 it('ends the busy signal after denial under StrictMode without sending another queued file',async()=>{
  const fetcher=vi.fn(async(_url:string,_init?:RequestInit)=>Response.json({},{status:403})),busy=vi.fn();vi.stubGlobal('fetch',fetcher);const view=render(<StrictMode><PendingMediaUploads {...props} onBusyChange={busy}/></StrictMode>);
  fireEvent.change(input(),{target:{files:[file('거절.png'),file('대기.png')]}});await screen.findByRole('alert');await act(async()=>{});
  expect(busy).toHaveBeenCalledWith(true);expect(busy.mock.calls.at(-1)).toEqual([false]);expect(fetcher).toHaveBeenCalledTimes(1);view.unmount();expect(busy.mock.calls.at(-1)).toEqual([false]);
 });

});
