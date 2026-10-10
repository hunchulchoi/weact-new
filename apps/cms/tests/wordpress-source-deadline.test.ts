// @vitest-environment node
import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {CmsSourceError,WordPressSource} from '../src/server/wordpress-source';

const origin='https://weact-new.devfor.link';
const cookie=`wordpress_logged_in_${'a'.repeat(32)}=signed%7Cvalue`;
const MAX_RESPONSE_BYTES=6*2*1024*1024+1024*1024;
type Result={done:false;value:unknown}|{done:true;value:unknown};
function observe<T>(operation:Promise<T>){let result:Result={done:false,value:undefined};void operation.then(value=>{result={done:true,value};},error=>{result={done:true,value:error};});return()=>result;}
async function flush(){for(let index=0;index<12;index++)await Promise.resolve();}
function unavailable(result:Result){expect(result.done).toBe(true);expect(result.value).toBeInstanceOf(CmsSourceError);expect(result.value).toMatchObject({code:'SOURCE_UNAVAILABLE',status:503});expect(String(result.value)).not.toMatch(/PRIVATE|signed|socket/i);}
function mockedBody(read:()=>Promise<ReadableStreamReadResult<Uint8Array>>,cancel:()=>Promise<void>=async()=>{}){
 const reader={read:vi.fn(read),cancel:vi.fn(cancel),releaseLock:vi.fn()};
 const response={status:200,ok:true,headers:new Headers({'content-type':'application/json'}),body:{getReader:()=>reader}} as unknown as Response;
 return{reader,response};
}
beforeEach(()=>{vi.useFakeTimers();vi.setSystemTime(new Date('2026-10-10T00:00:00Z'));});
afterEach(()=>{vi.useRealTimers();vi.unstubAllEnvs();});

describe('common CMS fetch and complete body deadline',()=>{
 it('settles by five seconds when an injected fetch ignores abort forever',async()=>{
  let signal:AbortSignal|undefined;const fetcher=vi.fn((_url:string,init:RequestInit)=>{signal=init.signal as AbortSignal;return new Promise<Response>(()=>{});});
  const state=observe(new WordPressSource(origin,fetcher).probe());await vi.advanceTimersByTimeAsync(4999);expect(state().done).toBe(false);
  await vi.advanceTimersByTimeAsync(1);await flush();unavailable(state());expect(signal?.aborted).toBe(true);expect(vi.getTimerCount()).toBe(0);
 });
 it('counts delayed headers and stalled body against the same deadline',async()=>{
  const {reader,response}=mockedBody(()=>new Promise(()=>{}));let resolve!:(value:Response)=>void;
  const state=observe(new WordPressSource(origin,()=>new Promise(value=>{resolve=value;})).probe());
  await vi.advanceTimersByTimeAsync(4500);resolve(response);await flush();expect(reader.read).toHaveBeenCalledOnce();
  await vi.advanceTimersByTimeAsync(499);expect(state().done).toBe(false);await vi.advanceTimersByTimeAsync(1);await flush();
  unavailable(state());expect(reader.cancel).toHaveBeenCalledOnce();expect(reader.releaseLock).toHaveBeenCalledOnce();expect(vi.getTimerCount()).toBe(0);
 });
 it('rejects stalled native bootstrap headers without returning a late source session',async()=>{
  let resolve!:(value:Response)=>void;const state=observe(new WordPressSource(origin,()=>new Promise(value=>{resolve=value;})).authenticate(cookie));
  await vi.advanceTimersByTimeAsync(5000);await flush();unavailable(state());
  const cancel=vi.fn(async()=>{});const body=new ReadableStream<Uint8Array>({cancel});
  resolve(new Response(body,{headers:{'content-type':'application/json'}}));await flush();unavailable(state());expect(cancel).toHaveBeenCalledOnce();
 });
 it('bounds a stalled read even when stream cancellation never resolves',async()=>{
  const {reader,response}=mockedBody(()=>new Promise(()=>{}),()=>new Promise(()=>{}));
  const state=observe(new WordPressSource(origin,async()=>response).probe());await flush();await vi.advanceTimersByTimeAsync(5000);await flush();
  unavailable(state());expect(reader.cancel).toHaveBeenCalledOnce();expect(reader.releaseLock).toHaveBeenCalledOnce();expect(vi.getTimerCount()).toBe(0);
 });
 it('ignores a body chunk arriving after timeout rather than decoding it as success',async()=>{
  let resolve!:(value:ReadableStreamReadResult<Uint8Array>)=>void;
  const {reader,response}=mockedBody(()=>new Promise(value=>{resolve=value;}));
  const state=observe(new WordPressSource(origin,async()=>response).probe());await flush();await vi.advanceTimersByTimeAsync(5000);await flush();unavailable(state());
  resolve({done:false,value:new TextEncoder().encode('{"items":[]}')});await flush();unavailable(state());expect(reader.read).toHaveBeenCalledOnce();
 });
 it('returns valid JSON promptly while nonsettling cancel runs as bounded cleanup',async()=>{
  let reads=0;const {reader,response}=mockedBody(async()=>++reads===1?{done:false,value:new TextEncoder().encode('{"items":[]}')}:{done:true,value:undefined},()=>new Promise(()=>{}));
  const state=observe(new WordPressSource(origin,async()=>response).probe());await flush();
  expect(state()).toEqual({done:true,value:{available:true,source:'wordpress',writesEnabled:false}});expect(reader.cancel).toHaveBeenCalledOnce();expect(reader.releaseLock).toHaveBeenCalledOnce();expect(vi.getTimerCount()).toBe(0);
 });
 it('treats cleanup throws/rejections as cleanup and releases the lock',async()=>{
  for(const cancel of [()=>{throw new Error('PRIVATE_CANCEL');},async()=>{throw new Error('PRIVATE_CANCEL');}]){
   let reads=0;const {reader,response}=mockedBody(async()=>++reads===1?{done:false,value:new TextEncoder().encode('{"items":[]}')}:{done:true,value:undefined},cancel);
   const state=observe(new WordPressSource(origin,async()=>response).probe());await flush();expect(state()).toEqual({done:true,value:{available:true,source:'wordpress',writesEnabled:false}});expect(reader.releaseLock).toHaveBeenCalledOnce();
  }
 });
 it('applies the same bounded operation to logout POST after a valid bootstrap',async()=>{
  const calls:RequestInit[]=[];const source=new WordPressSource(origin,async(_url,init)=>{
   calls.push(init);if(calls.length===1)return Response.json({actor:{id:7,label:'운영자'},restNonce:'abcd123456',expiresAt:Date.now()+100000});
   return new Promise<Response>(()=>{});
  });
  const state=observe(source.logout(cookie));await flush();expect(calls).toHaveLength(2);expect(calls[1]).toMatchObject({method:'POST',body:'{}',cache:'no-store',redirect:'error'});
  await vi.advanceTimersByTimeAsync(5000);await flush();unavailable(state());expect(calls[1]!.signal!.aborted).toBe(true);
 });
 it('preserves response cap and fatal UTF8 checks with safe bounded cleanup',async()=>{
  for(const bytes of [new Uint8Array(MAX_RESPONSE_BYTES+1),new Uint8Array([0xff])]){
   let reads=0;const {reader,response}=mockedBody(async()=>++reads===1?{done:false,value:bytes}:{done:true,value:undefined});
   const state=observe(new WordPressSource(origin,async()=>response).probe());await flush();unavailable(state());expect(reader.cancel).toHaveBeenCalledOnce();expect(vi.getTimerCount()).toBe(0);
  }
 });
 it('keeps existing source status mappings and never waits on error response bodies',async()=>{
  for(const [status,code]of [[400,'INVALID_REQUEST'],[401,'AUTH_REQUIRED'],[403,'FORBIDDEN'],[404,'NOT_FOUND'],[409,'CONFLICT'],[422,'UNSUPPORTED_CONTENT']]as const){
   const body=mockedBody(()=>new Promise(()=>{}));Object.assign(body.response,{status,ok:false});
   const state=observe(new WordPressSource(origin,async()=>body.response).authenticate(cookie));await flush();
   expect(state().done).toBe(true);expect(state().value).toMatchObject({status,code});expect(body.reader.read).not.toHaveBeenCalled();expect(vi.getTimerCount()).toBe(0);
  }
 });
});
