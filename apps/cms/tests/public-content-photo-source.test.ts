// @vitest-environment node
import {afterEach,beforeAll,beforeEach,describe,it,expect,vi} from 'vitest';
import sharp from 'sharp';
import {createHash} from 'node:crypto';
import {PublicContentPhotoSource} from '@/server/public-content-photo-source';
const h=vi.hoisted(()=>({decoder:null as null|((...args:unknown[])=>unknown)}));
vi.mock('sharp',async original=>{const actual=await original<typeof import('sharp')>();return {default:(...args:unknown[])=>h.decoder?h.decoder(...args):Reflect.apply(actual.default,undefined,args)};});
const origin='http://127.0.0.1:18080',publicId='abcdef12-1234-4234-8234-123456789012',documentVersion='sha256:'+'a'.repeat(64),uuid='bbcdef12-1234-4234-8234-123456789012';
let bytes:Buffer,sha:string;
beforeAll(async()=>{bytes=await sharp({create:{width:4,height:6,channels:3,background:'#226633'}}).webp({lossless:true}).toBuffer();sha=createHash('sha256').update(bytes).digest('hex');});
beforeEach(()=>{vi.stubEnv('NODE_ENV','test');vi.stubEnv('WEACT_CMS_WRITE_ENABLED','0');vi.stubEnv('WEACT_CMS_PUBLIC_ORIGIN','http://127.0.0.1:18081');});
afterEach(()=>{h.decoder=null;vi.unstubAllEnvs();vi.useRealTimers();vi.restoreAllMocks();});
const input=()=>({publicId,documentVersion,variant:'card_320' as const});
const receipt=()=>({...input(),owner:12,attachment:91,uuid,assetVersion:2,sha,width:4,height:6,byteSize:bytes.length,alt:'구조 사진'});
const binary=(body:Uint8Array=bytes,headers:Record<string,string>={})=>new Response(new Uint8Array(body),{headers:{'Content-Type':'image/webp','Content-Length':String(body.length),...headers}});
const fetcher=()=>vi.fn(async(url:string,_init:RequestInit)=>url.includes('/cms-media/')?binary():Response.json(receipt()));
describe('anonymous public document photo bytes source',()=>{
 it('verifies portrait WebP pixels/hash and returns only safe bytes after all 12 metadata fields are fresh',async()=>{
  const fetch=fetcher();expect(await new PublicContentPhotoSource(origin,fetch).read(input())).toEqual({bytes:new Uint8Array(bytes),mime:'image/webp',width:4,height:6,alt:'구조 사진',sha});expect(fetch).toHaveBeenCalledTimes(3);
  expect(fetch.mock.calls.map(call=>call[0])).toEqual([origin+'/wp-json/weact/v1/public-cms/contents/'+publicId+'/photo?variant=card_320',origin+'/wp-json/weact/v1/cms-media/12/91/'+uuid+'/v2/'+sha+'/card_320.webp',origin+'/wp-json/weact/v1/public-cms/contents/'+publicId+'/photo?variant=card_320']);
  for(const[,init]of fetch.mock.calls){expect(init).toMatchObject({method:'GET',credentials:'omit',cache:'no-store',redirect:'error'});expect(Object.keys(init.headers!)).toEqual(['Accept']);expect(init.body).toBeUndefined();}
 });
 it('supports the card640 derivative through the same exact metadata/current-owner contract',async()=>{
  const fetch=vi.fn(async(url:string)=>url.includes('/cms-media/')?binary():Response.json({...receipt(),variant:'card_640'}));expect(await new PublicContentPhotoSource(origin,fetch).read({...input(),variant:'card_640'})).toMatchObject({width:4,height:6});expect(fetch.mock.calls[1]![0]).toContain('/card_640.webp');
 });
 it.each([{url:'https://evil/'},{publicId:'https://evil/'},{documentVersion:'v1'},{variant:'detail_960'}])('rejects malformed/arbitrary input before any network %j',async patch=>{
  const fetch=fetcher();await expect(new PublicContentPhotoSource(origin,fetch).read({...input(),...patch} as never)).rejects.toMatchObject({status:400});expect(fetch).not.toHaveBeenCalled();
 });
 it('refuses a stale current document version before the binary request',async()=>{
  const fetch=vi.fn(async()=>Response.json({...receipt(),documentVersion:'sha256:'+'b'.repeat(64)}));await expect(new PublicContentPhotoSource(origin,fetch).read(input())).rejects.toMatchObject({status:409});expect(fetch).toHaveBeenCalledTimes(1);
 });
 it.each([401,403,404])('never reads bytes when the public owner is hidden %s',async status=>{
  const fetch=vi.fn(async()=>Response.json({private:'SECRET'},{status}));await expect(new PublicContentPhotoSource(origin,fetch).read(input())).rejects.toMatchObject({status:404});expect(fetch).toHaveBeenCalledTimes(1);
 });
 it.each([{documentVersion:'sha256:'+'c'.repeat(64)},{owner:13},{attachment:92},{uuid:'cccdef12-1234-4234-8234-123456789012'},{assetVersion:3},{sha:'d'.repeat(64)},{width:5},{height:7},{byteSize:999},{alt:'새 설명'}])('suppresses bytes after raced final %j metadata',async patch=>{
  let calls=0;const fetch=vi.fn(async(url:string)=>url.includes('/cms-media/')?binary():Response.json(++calls===1?receipt():{...receipt(),...patch}));await expect(new PublicContentPhotoSource(origin,fetch).read(input())).rejects.toMatchObject({status:409});
 });
 it('discards bytes after a final publication revocation',async()=>{
  let calls=0;const fetch=vi.fn(async(url:string)=>url.includes('/cms-media/')?binary():++calls===1?Response.json(receipt()):Response.json({private:'SECRET'},{status:404}));await expect(new PublicContentPhotoSource(origin,fetch).read(input())).rejects.toMatchObject({status:404});
 });
 it.each([401,403,404,409,503])('preserves safe native binary denial %s without bypassing or echoing errors',async status=>{
  const fetch=vi.fn(async(url:string)=>url.includes('/cms-media/')?Response.json({secret:'PRIVATE SQL S3key'},{status}):Response.json(receipt()));const error=await new PublicContentPhotoSource(origin,fetch).read(input()).catch(error=>error);expect(error.status).toBe([401,403].includes(status)?404:status);expect(error.message).not.toMatch(/PRIVATE|SQL|S3/);
 });
 it.each(['duplicate','float','badUtf8','unexpected'])('rejects untrusted %s metadata without binary access',async kind=>{
  let raw:string|Uint8Array=JSON.stringify(receipt());if(kind==='duplicate')raw=raw.replace('"owner":12','"owner":11,"ow\\u006eer":12');if(kind==='float')raw=raw.replace('"owner":12','"owner":12.0');if(kind==='badUtf8')raw=new Uint8Array([255]);if(kind==='unexpected')raw=JSON.stringify({...receipt(),url:'https://evil/'});
  const fetch=vi.fn(async()=>new Response(typeof raw==='string'?raw:new Uint8Array(raw),{headers:{'Content-Type':'application/json'}}));await expect(new PublicContentPhotoSource(origin,fetch).read(input())).rejects.toMatchObject({status:503});expect(fetch).toHaveBeenCalledTimes(1);
 });
 it.each(['sha','size','contentType','declaredSize','oversize','redirect'])('refuses malformed %s binary data before final metadata',async kind=>{
  const fetch=vi.fn(async(url:string)=>{if(!url.includes('/cms-media/'))return Response.json({...receipt(),...(kind==='sha'?{sha:'e'.repeat(64)}:kind==='size'?{byteSize:bytes.length+1}:{})});const response=binary(bytes,kind==='contentType'?{'Content-Type':'image/jpeg'}:kind==='declaredSize'?{'Content-Length':'01'}:kind==='oversize'?{'Content-Length':'20971521'}:{});if(kind==='redirect')Object.defineProperty(response,'redirected',{value:true});return response;});
  await expect(new PublicContentPhotoSource(origin,fetch).read(input())).rejects.toMatchObject({status:503});expect(fetch).toHaveBeenCalledTimes(2);
 });
 it('rejects a correctly hashed, header-consistent but undecodable VP8L bitstream',async()=>{
  const invalid=Buffer.alloc(26);invalid.write('RIFF');invalid.writeUInt32LE(18,4);invalid.write('WEBP',8);invalid.write('VP8L',12);invalid.writeUInt32LE(5,16);invalid[20]=0x2f;invalid.writeUInt32LE(3|(5<<14),21);const digest=createHash('sha256').update(invalid).digest('hex');
  const fetch=vi.fn(async(url:string)=>url.includes('/cms-media/')?binary(invalid):Response.json({...receipt(),sha:digest,byteSize:invalid.length}));await expect(new PublicContentPhotoSource(origin,fetch).read(input())).rejects.toMatchObject({status:503});expect(fetch).toHaveBeenCalledTimes(2);
 });
 it('rejects RIFF trailing bytes and duplicate image frames even with the matching actual SHA',async()=>{
  for(const body of [Buffer.concat([bytes,Buffer.from('TRAIL')]),Buffer.concat([bytes,bytes.subarray(12)])]){if(body.length!==bytes.length+5)body.writeUInt32LE(body.length-8,4);const digest=createHash('sha256').update(body).digest('hex');const fetch=vi.fn(async(url:string)=>url.includes('/cms-media/')?binary(body):Response.json({...receipt(),sha:digest,byteSize:body.length}));await expect(new PublicContentPhotoSource(origin,fetch).read(input())).rejects.toMatchObject({status:503});}
 });
 it('rejects animated WebP topology without treating the first frame as a complete photo',async()=>{
  const extended=Buffer.alloc(30);extended.write('RIFF');extended.write('WEBP',8);extended.write('VP8X',12);extended.writeUInt32LE(10,16);extended[20]=2;extended.writeUIntLE(3,24,3);extended.writeUIntLE(5,27,3);const body=Buffer.concat([extended,bytes.subarray(12)]);body.writeUInt32LE(body.length-8,4);const digest=createHash('sha256').update(body).digest('hex');const fetch=vi.fn(async(url:string)=>url.includes('/cms-media/')?binary(body):Response.json({...receipt(),sha:digest,byteSize:body.length}));await expect(new PublicContentPhotoSource(origin,fetch).read(input())).rejects.toMatchObject({status:503});
 });
 it('bounds fetch that ignores abort and releases its late response',async()=>{
  vi.useFakeTimers();let finish!:(value:Response)=>void;const fetch=vi.fn(()=>new Promise<Response>(resolve=>{finish=resolve;}));const result=new PublicContentPhotoSource(origin,fetch).read(input()),assertion=expect(result).rejects.toMatchObject({status:503});await vi.advanceTimersByTimeAsync(5000);await assertion;const cancel=vi.fn(async()=>{});finish({body:{cancel}} as unknown as Response);await vi.advanceTimersByTimeAsync(0);expect(cancel).toHaveBeenCalled();
 });
 it('bounds stream read and cancellation that ignore abort/release errors',async()=>{
  vi.useFakeTimers();const cancel=vi.fn(()=>new Promise<void>(()=>{})),releaseLock=vi.fn(()=>{throw new Error('PRIVATE');});const fetch=vi.fn(async()=>({status:200,headers:new Headers({'Content-Type':'application/json'}),body:{getReader:()=>({read:()=>new Promise(()=>{}),cancel,releaseLock})}} as unknown as Response));const result=new PublicContentPhotoSource(origin,fetch).read(input()),assertion=expect(result).rejects.toMatchObject({status:503});await vi.advanceTimersByTimeAsync(5000);await assertion;expect(cancel).toHaveBeenCalled();expect(releaseLock).toHaveBeenCalled();
 });
 it('destroys a stuck decoder and bounds the caller even if pixel decoding never settles',async()=>{
  vi.useFakeTimers();const destroy=vi.fn();const pipeline={metadata:async()=>({format:'webp',width:4,height:6,pages:1}),raw(){return this;},toBuffer:()=>new Promise(()=>{}),destroy};h.decoder=()=>pipeline;const fetch=fetcher(),result=new PublicContentPhotoSource(origin,fetch).read(input()),assertion=expect(result).rejects.toMatchObject({status:503});await vi.advanceTimersByTimeAsync(5000);await assertion;expect(destroy).toHaveBeenCalledTimes(1);expect(fetch).toHaveBeenCalledTimes(2);
 });
 it('uses a single whole five-second deadline across metadata, binary and final metadata',async()=>{
  vi.useFakeTimers();const pipeline={metadata:async()=>({format:'webp',width:4,height:6,pages:1}),raw(){return this;},toBuffer:async()=>({info:{width:4,height:6}}),destroy:vi.fn()};h.decoder=()=>pipeline;const fetch=vi.fn((url:string)=>new Promise<Response>(resolve=>setTimeout(()=>resolve(url.includes('/cms-media/')?binary():Response.json(receipt())),2000))),result=new PublicContentPhotoSource(origin,fetch).read(input()),assertion=expect(result).rejects.toMatchObject({status:503});await vi.advanceTimersByTimeAsync(5000);await assertion;expect(fetch).toHaveBeenCalledTimes(3);
 });
 it('honors external abort before the first request and while waiting for binary bytes',async()=>{
  const stopped=new AbortController();stopped.abort();const noFetch=fetcher();await expect(new PublicContentPhotoSource(origin,noFetch).read(input(),stopped.signal)).rejects.toMatchObject({status:503});expect(noFetch).not.toHaveBeenCalled();
  const controller=new AbortController(),fetch=vi.fn(async(url:string)=>url.includes('/cms-media/')?new Promise<Response>(()=>{}):Response.json(receipt()));const result=new PublicContentPhotoSource(origin,fetch).read(input(),controller.signal),assertion=expect(result).rejects.toMatchObject({status:503});await vi.waitFor(()=>expect(fetch).toHaveBeenCalledTimes(2));controller.abort();await assertion;
 });
 it('bounds the complete metadata UTF8 envelope at exactly 64KiB without silent truncation',async()=>{
  for(const size of [65536,65537]){const encoded=JSON.stringify(receipt()),raw=encoded+' '.repeat(size-new TextEncoder().encode(encoded).byteLength);const fetch=vi.fn(async(url:string)=>url.includes('/cms-media/')?binary():new Response(raw,{headers:{'Content-Type':'application/json','Content-Length':String(size)}}));const result=new PublicContentPhotoSource(origin,fetch).read(input());if(size===65536)expect(await result).toMatchObject({sha});else{await expect(result).rejects.toMatchObject({status:503});expect(fetch).toHaveBeenCalledTimes(1);}}
 });
 it('rejects an undeclared actual body above the 20MiB bound before decoding',async()=>{
  const large=new Uint8Array(20971521),fetch=vi.fn(async(url:string)=>url.includes('/cms-media/')?new Response(large,{headers:{'Content-Type':'image/webp'}}):Response.json({...receipt(),byteSize:20971520}));await expect(new PublicContentPhotoSource(origin,fetch).read(input())).rejects.toMatchObject({status:503});expect(fetch).toHaveBeenCalledTimes(2);
 });
 it('copies streamed producer chunks rather than trusting later mutation of their shared backing buffer',async()=>{
  const shared=new Uint8Array(bytes);let done=false;const fetch=vi.fn(async(url:string)=>{if(!url.includes('/cms-media/'))return Response.json(receipt());return {status:200,headers:new Headers({'Content-Type':'image/webp'}),body:{getReader:()=>({read:async()=>{if(done){shared.fill(0);return {done:true};}done=true;return {done:false,value:shared};},cancel:async()=>{},releaseLock:()=>{}})}} as unknown as Response;});expect(await new PublicContentPhotoSource(origin,fetch).read(input())).toMatchObject({sha,width:4,height:6});
 });
 it('requires actual decoded pixels to match metadata even after a valid header',async()=>{
  const pipeline={metadata:async()=>({format:'webp',width:4,height:6,pages:1}),raw(){return this;},toBuffer:async()=>({info:{width:5,height:6}}),destroy:vi.fn()};h.decoder=()=>pipeline;const fetch=fetcher();await expect(new PublicContentPhotoSource(origin,fetch).read(input())).rejects.toMatchObject({status:503});expect(pipeline.destroy).toHaveBeenCalledTimes(1);expect(fetch).toHaveBeenCalledTimes(2);
 });
 it('cancels and releases an aborted reader once even when its read settles after the deadline',async()=>{
  vi.useFakeTimers();let finish!:(value:{done:boolean})=>void;const cancel=vi.fn(()=>new Promise<void>(()=>{})),releaseLock=vi.fn(()=>{throw new Error('PRIVATE cleanup');});
  const fetch=vi.fn(async()=>({status:200,headers:new Headers({'Content-Type':'application/json'}),body:{getReader:()=>({read:()=>new Promise(resolve=>{finish=resolve;}),cancel,releaseLock})}} as unknown as Response));
  const result=new PublicContentPhotoSource(origin,fetch).read(input()),assertion=expect(result).rejects.toMatchObject({status:503});await vi.advanceTimersByTimeAsync(5000);await assertion;finish({done:true});await vi.advanceTimersByTimeAsync(0);expect(cancel).toHaveBeenCalledTimes(1);expect(releaseLock).toHaveBeenCalledTimes(1);
 });

});
