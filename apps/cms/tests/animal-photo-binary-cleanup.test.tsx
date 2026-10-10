import {StrictMode} from 'react';
import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {act,fireEvent,render,screen,waitFor} from '@testing-library/react';
import {AnimalPhotos} from '../src/components/AnimalPhotos';

const id='12345678-1234-4234-8234-123456789012',other='22345678-1234-4234-8234-123456789012';
const asset='32345678-1234-4234-8234-123456789012';
const manifest={sha:'a'.repeat(64),width:100,height:100,byteSize:12};
const photo={assetId:asset,assetVersion:2,alt:'구조 동물',processingStatus:'ready',rightsStatus:'authorized',variants:{card_320:manifest,detail_960:{...manifest,width:960,height:1200}}};
const dto={id,version:7,items:[photo]};
const bytes=new Uint8Array([82,73,70,70,4,0,0,0,87,69,66,80]);
const BaseURL=URL,createURL=vi.fn(),revokeURL=vi.fn();
beforeEach(()=>{
 createURL.mockReset().mockReturnValue('blob:owned');revokeURL.mockReset();
 vi.stubGlobal('URL',class extends BaseURL{static createObjectURL=createURL;static revokeObjectURL=revokeURL;});
});
afterEach(()=>{vi.useRealTimers();vi.restoreAllMocks();vi.unstubAllGlobals();});
function unread(status=200,headers:Record<string,string>={'Content-Type':'image/webp','Content-Length':'12'}){
 const cancel=vi.fn(()=>new Promise<void>(()=>{}));
 const body=new ReadableStream<Uint8Array>({cancel});
 return {response:new Response(body,{status,headers}),cancel,body};
}
async function load(){await act(async()=>{fireEvent.click(screen.getByRole('button',{name:'사진 불러오기'}));});}
function setup(callback=vi.fn()){return {view:render(<AnimalPhotos id={id} version={7} onAuthorityDenied={callback}/>),callback};}
const valid=()=>new Response(bytes,{headers:{'Content-Type':'image/webp','Content-Length':'12'}});

describe('private gallery binary response cleanup',()=>{
 it.each([401,403,404,409,503])('cancels unread status %s without awaiting untrusted cancellation',async(status)=>{
  const incoming=unread(status),callback=vi.fn();
  vi.stubGlobal('fetch',vi.fn(async(url:string)=>url.endsWith('photos?version=7')?Response.json(dto):incoming.response));
  setup(callback);await load();
  await screen.findByRole('alert');expect(incoming.cancel).toHaveBeenCalledTimes(1);
  expect(createURL).not.toHaveBeenCalled();expect(incoming.body.locked).toBe(false);
  if(status===401||status===403)expect(callback).toHaveBeenCalledExactlyOnceWith(status);
  else expect(callback).not.toHaveBeenCalled();
 });
 it.each([
  ['wrong MIME',{'Content-Type':'text/html','Content-Length':'12'}],
  ['noncanonical length',{'Content-Type':'image/webp','Content-Length':'012'}],
  ['manifest length mismatch',{'Content-Type':'image/webp','Content-Length':'13'}],
  ['oversize length',{'Content-Type':'image/webp','Content-Length':String(20*1024*1024+1)}],
 ] as const)('cancels unread %s response and preserves same identity retry',async(_name,headers)=>{
  const incoming=unread(200,headers),fetcher=vi.fn(async(url:string)=>url.endsWith('photos?version=7')?Response.json(dto):incoming.response);
  vi.stubGlobal('fetch',fetcher);setup();await load();await screen.findByRole('alert');
  expect(incoming.cancel).toHaveBeenCalledTimes(1);expect(createURL).not.toHaveBeenCalled();
  fetcher.mockImplementation(async()=>valid());
  fireEvent.click(screen.getByRole('button',{name:'사진 1 다시 불러오기'}));
  await screen.findByRole('img',{name:photo.alt});
  expect(fetcher.mock.calls[1]?.[0]).toBe(fetcher.mock.calls[2]?.[0]);
 });
 it('cancels a redirected response before reading or exposing an image',async()=>{
  const incoming=unread();Object.defineProperty(incoming.response,'redirected',{value:true});
  vi.stubGlobal('fetch',vi.fn(async(url:string)=>url.endsWith('photos?version=7')?Response.json(dto):incoming.response));
  setup();await load();await screen.findByRole('alert');expect(incoming.cancel).toHaveBeenCalledTimes(1);expect(createURL).not.toHaveBeenCalled();
 });
 it.each((['timeout','unmount','owner replacement','version replacement'] as const).flatMap(mode=>[200,403].map(status=>({mode,status}))))('cancels ignored-abort late $status headers after $mode without stale denial',async({mode,status})=>{
  if(mode==='timeout')vi.useFakeTimers();
  let resolve!:(response:Response)=>void,signal!:AbortSignal;
  vi.stubGlobal('fetch',vi.fn(async(url:string,init?:RequestInit)=>url.endsWith('photos?version=7')?Response.json(dto):new Promise<Response>(done=>{resolve=done;signal=init!.signal!;})));
  const {view,callback}=setup();await load();expect(signal.aborted).toBe(false);
  if(mode==='timeout')await act(async()=>{await vi.advanceTimersByTimeAsync(15000);});
  else if(mode==='unmount')view.unmount();
  else view.rerender(<AnimalPhotos id={mode==='version replacement'?id:other} version={8} onAuthorityDenied={callback}/>);
  expect(signal.aborted).toBe(true);
  const incoming=unread(status);
  await act(async()=>{resolve(incoming.response);});
  expect(incoming.cancel).toHaveBeenCalledTimes(1);expect(callback).not.toHaveBeenCalled();
  expect(createURL).not.toHaveBeenCalled();expect(document.querySelector('img')).toBeNull();
  if(mode==='timeout')expect(screen.getByRole('button',{name:'사진 1 다시 불러오기'})).toBeTruthy();
  if(mode==='owner replacement'||mode==='version replacement')expect(screen.getByRole('button',{name:'사진 불러오기'})).toBeTruthy();
 });
 it('cleans an ignored-abort response after StrictMode unmount without creating a blob',async()=>{
  let resolve!:(response:Response)=>void;
  const callback=vi.fn(),incoming=unread();
  vi.stubGlobal('fetch',vi.fn(async(url:string)=>url.endsWith('photos?version=7')?Response.json(dto):new Promise<Response>(done=>{resolve=done;})));
  const view=render(<StrictMode><AnimalPhotos id={id} version={7} onAuthorityDenied={callback}/></StrictMode>);
  await load();view.unmount();await act(async()=>{resolve(incoming.response);});
  expect(incoming.cancel).toHaveBeenCalledTimes(1);expect(createURL).not.toHaveBeenCalled();expect(callback).not.toHaveBeenCalled();
 });
 it('releases the two-request pool even when unread-body cancellation never settles',async()=>{
  const incoming=unread(503),pending:Array<(response:Response)=>void>=[];
  const items=[photo,...[4,5].map(n=>({...photo,assetId:n+'2345678-1234-4234-8234-123456789012'}))];
  const fetcher=vi.fn(async(url:string)=>url.endsWith('photos?version=7')?Response.json({...dto,items}):new Promise<Response>(done=>pending.push(done)));
  vi.stubGlobal('fetch',fetcher);setup();await load();expect(pending).toHaveLength(2);
  await act(async()=>{pending[0]!(incoming.response);});
  await waitFor(()=>expect(pending).toHaveLength(3));expect(incoming.cancel).toHaveBeenCalledTimes(1);
  await act(async()=>{pending[1]!(valid());pending[2]!(valid());});
  expect(screen.getAllByRole('img',{name:photo.alt})).toHaveLength(2);
 });
 it('cancels a locked stalled reader and releases its lock on timeout',async()=>{
  vi.useFakeTimers();const incoming=unread();
  vi.stubGlobal('fetch',vi.fn(async(url:string)=>url.endsWith('photos?version=7')?Response.json(dto):incoming.response));
  setup();await load();expect(incoming.body.locked).toBe(true);
  await act(async()=>{await vi.advanceTimersByTimeAsync(15000);});
  expect(incoming.cancel).toHaveBeenCalledTimes(1);expect(incoming.body.locked).toBe(false);
  expect(createURL).not.toHaveBeenCalled();expect(screen.getByRole('button',{name:'사진 1 다시 불러오기'})).toBeTruthy();
 });
});
