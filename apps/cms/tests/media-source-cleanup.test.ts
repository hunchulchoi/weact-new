// @vitest-environment node
import {createHash} from 'node:crypto';
import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {WordPressMediaSource} from '../src/server/media-source';
import type {CmsMediaIdentity} from '../src/contracts/media';
const origin='https://weact-new.devfor.link';
const bytes=Uint8Array.from(Buffer.from('524946461000000057454250565038200400000001020304','hex'));
const identity:CmsMediaIdentity={resource:'stories.rescue',id:'wp:10',attachment:23,uuid:'e1421946-9047-4c01-b648-994433365967',version:2,sha:createHash('sha256').update(bytes).digest('hex'),variant:'card_640'};
const session=()=>({actorId:7,cookie:'wordpress_logged_in_'+'a'.repeat(32)+'=synthetic%7Cvalue',restNonce:'abc1234567',expiresAt:Date.now()+300000});
async function flush(){for(let i=0;i<12;i++)await Promise.resolve();}
function readerResponse(cancel:()=>Promise<void>,releaseLock:()=>void=()=>{},body=bytes){
 let count=0;
 const reader={read:vi.fn<()=>Promise<ReadableStreamReadResult<Uint8Array>>>(async()=>++count===1?{done:false,value:body}:{done:true,value:undefined}),cancel:vi.fn(cancel),releaseLock:vi.fn(releaseLock)};
 const getReader=vi.fn(()=>reader),bodyCancel=vi.fn(async()=>{});
 const response={ok:true,status:200,headers:new Headers({'Content-Type':'image/webp'}),body:{getReader,cancel:bodyCancel}} as unknown as Response;
 return{response,reader,getReader,bodyCancel};
}
function deadline(){const controller=new AbortController();const timeout=vi.spyOn(AbortSignal,'timeout').mockImplementation(ms=>{setTimeout(()=>controller.abort(),ms);return controller.signal;});return{controller,timeout};}
beforeEach(()=>{vi.useFakeTimers();vi.setSystemTime(new Date('2026-10-11T00:00:00Z'));});
afterEach(()=>{vi.restoreAllMocks();vi.useRealTimers();});
describe('private media late transport and cleanup isolation',()=>{
 it.each(['resolve','never','sync-throw','reject'] as const)('disposes late fetch exactly once with %s cancel without acquiring reader',async mode=>{
  const {timeout}=deadline();let resolve!:(r:Response)=>void;
  const fetcher=vi.fn((_url:string,_init:RequestInit)=>new Promise<Response>(done=>{resolve=done;}));
  const result=new WordPressMediaSource(origin,fetcher).read(identity,session());
  const denied=expect(result).rejects.toMatchObject({code:'SOURCE_UNAVAILABLE',status:503});void denied.catch(()=>{});
  await vi.advanceTimersByTimeAsync(4999);expect(fetcher).toHaveBeenCalledOnce();
  await vi.advanceTimersByTimeAsync(1);await denied;
  const cancel=vi.fn(()=>{if(mode==='never')return new Promise<void>(()=>{});if(mode==='sync-throw')throw new Error('PRIVATE_CANCEL');if(mode==='reject')return Promise.reject(new Error('PRIVATE_CANCEL'));return Promise.resolve();});
  const getReader=vi.fn();resolve({status:200,ok:true,headers:new Headers({'Content-Type':'image/webp'}),body:{cancel,getReader}} as unknown as Response);
  await flush();expect(cancel).toHaveBeenCalledOnce();expect(getReader).not.toHaveBeenCalled();expect(timeout).toHaveBeenCalledWith(5000);
  await expect(result).rejects.toMatchObject({code:'SOURCE_UNAVAILABLE',status:503,message:expect.not.stringContaining('PRIVATE')});
  const [url,init]=fetcher.mock.calls[0]!;expect(url).not.toMatch(/synthetic|abc1234567/);expect(init).toMatchObject({method:'GET',cache:'no-store',redirect:'error',headers:{Cookie:session().cookie,'X-WP-Nonce':'abc1234567'}});
 });
 it.each(['sync-throw','reject','never'] as const)('preserves verified bytes despite reader.cancel %s',async mode=>{
  deadline();const cancel=()=>{if(mode==='sync-throw')throw new Error('PRIVATE_CANCEL');if(mode==='reject')return Promise.reject(new Error('PRIVATE_CANCEL'));return new Promise<void>(()=>{});};
  const {response,reader,bodyCancel}=readerResponse(cancel);
  await expect(new WordPressMediaSource(origin,async()=>response).read(identity,session())).resolves.toEqual(bytes);
  expect(reader.cancel).toHaveBeenCalledOnce();expect(reader.releaseLock).toHaveBeenCalledOnce();expect(bodyCancel).not.toHaveBeenCalled();
 });
 it('isolates releaseLock throwing after both success and integrity failure',async()=>{
  for(const sha of [identity.sha,'0'.repeat(64)]){
   deadline();const {response,reader}=readerResponse(()=>{throw new Error('PRIVATE_CANCEL');},()=>{throw new Error('PRIVATE_RELEASE');});
   const result=new WordPressMediaSource(origin,async()=>response).read({...identity,sha},session());
   if(sha===identity.sha)await expect(result).resolves.toEqual(bytes);else await expect(result).rejects.toMatchObject({code:'SOURCE_UNAVAILABLE',status:503,message:expect.not.stringMatching(/PRIVATE/)});
   expect(reader.cancel).toHaveBeenCalledOnce();expect(reader.releaseLock).toHaveBeenCalledOnce();
  }
 });
 it.each([[401,'AUTH_REQUIRED'],[403,'FORBIDDEN'],[404,'NOT_FOUND'],[400,'INVALID_REQUEST'],[500,'SOURCE_UNAVAILABLE']] as const)('preserves safe status%i even when body.cancel throws before getReader',async(status,code)=>{
  deadline();const cancel=vi.fn(()=>{throw new Error('PRIVATE_CANCEL');}),getReader=vi.fn();
  const response={status,ok:false,headers:new Headers({'Content-Type':'image/webp'}),body:{cancel,getReader}} as unknown as Response;
  await expect(new WordPressMediaSource(origin,async()=>response).read(identity,session())).rejects.toMatchObject({code,status:status===500?503:status,message:expect.not.stringContaining('PRIVATE')});
  expect(cancel).toHaveBeenCalledOnce();expect(getReader).not.toHaveBeenCalled();
 });
 it.each<Record<string,string>>([{'Content-Type':'text/html'},{'Content-Type':'image/webp','Content-Length':'20971521'}])('cancels rejected MIME/length body once without a reader',async headers=>{
  deadline();const cancel=vi.fn(()=>{throw new Error('PRIVATE_CANCEL');}),getReader=vi.fn();
  const response={status:200,ok:true,headers:new Headers(headers),body:{cancel,getReader}} as unknown as Response;
  await expect(new WordPressMediaSource(origin,async()=>response).read(identity,session())).rejects.toMatchObject({code:'SOURCE_UNAVAILABLE',status:503});
  expect(cancel).toHaveBeenCalledOnce();expect(getReader).not.toHaveBeenCalled();
 });
 it('bounds a pending read and retains its safe timeout when both cleanup hooks throw',async()=>{
  deadline();const {response,reader}=readerResponse(()=>{throw new Error('PRIVATE_CANCEL');},()=>{throw new Error('PRIVATE_RELEASE');});
  let late!:(r:ReadableStreamReadResult<Uint8Array>)=>void;reader.read.mockImplementation(()=>new Promise(done=>{late=done;}));
  const result=new WordPressMediaSource(origin,async()=>response).read(identity,session());const denied=expect(result).rejects.toMatchObject({code:'SOURCE_UNAVAILABLE',status:503});void denied.catch(()=>{});
  await flush();await vi.advanceTimersByTimeAsync(5000);await denied;expect(reader.cancel).toHaveBeenCalledOnce();expect(reader.releaseLock).toHaveBeenCalledOnce();
  late({done:false,value:bytes});await flush();expect(reader.read).toHaveBeenCalledOnce();expect(reader.cancel).toHaveBeenCalledOnce();
 });
 it('normal success cancels only the reader and releases once',async()=>{
  deadline();const {response,reader,bodyCancel}=readerResponse(async()=>{});
  await expect(new WordPressMediaSource(origin,async()=>response).read(identity,session())).resolves.toEqual(bytes);
  expect(reader.cancel).toHaveBeenCalledOnce();expect(reader.releaseLock).toHaveBeenCalledOnce();expect(bodyCancel).not.toHaveBeenCalled();
 });
});
