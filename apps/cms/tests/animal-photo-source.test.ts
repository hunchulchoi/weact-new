// @vitest-environment node
import {describe,it,expect,vi,beforeAll,afterEach} from 'vitest';
import type {DomainAnimalPhoto} from '../src/contracts/domain-animal-photos';
import {AnimalPhotoSource} from '../src/server/animal-photo-source';
import {photoFixture,id,assetId,origin,session,cookie,auth,webp} from './animal-photo-fixtures';
afterEach(()=>vi.useRealTimers());
let f:Awaited<ReturnType<typeof photoFixture>>;beforeAll(async()=>{f=await photoFixture();});
describe('animal photo native source',()=>{
 it('composes animal-scope authentication without CMS permissions',async()=>{const fetcher=vi.fn(async(_url:string,_init:RequestInit)=>auth());expect(await new AnimalPhotoSource(origin,fetcher).authenticate(cookie)).toMatchObject({session:{actorId:7},actorLabel:'운영자'});expect(fetcher.mock.calls[0][0]).toBe(origin+'/wp-admin/admin-post.php?action=weact_animal_session');});
 it('lists fixed linked-photo resource/version only',async()=>{const fetcher=vi.fn(async(_url:string,_init:RequestInit)=>Response.json(f.page));expect(await new AnimalPhotoSource(origin,fetcher).list(session(),id,7)).toEqual(f.page);expect(fetcher.mock.calls[0][0]).toBe(origin+'/wp-json/weact/v1/next-cms/animals/'+id+'/photos?version=7');expect(fetcher.mock.calls[0][1]).toMatchObject({headers:{Accept:'application/json',Cookie:cookie,'X-WP-Nonce':'abc1234567'},cache:'no-store',redirect:'error'});});
 it('buffers owned derivative and revalidates currentmanifest AFTERcomplete read',async()=>{const calls:string[]=[];const fetcher=vi.fn(async(url:string)=>{calls.push(url);return calls.length===2?webp(f.bytes):Response.json(f.page);});const result=await new AnimalPhotoSource(origin,fetcher).bytes(session(),id,7,assetId,2,'card_320',f.manifest.sha);expect(result).toEqual({bytes:new Uint8Array(f.bytes),mime:'image/webp'});expect(calls).toEqual([origin+'/wp-json/weact/v1/next-cms/animals/'+id+'/photos?version=7',origin+'/wp-json/weact/v1/next-cms/animals/'+id+'/photos/'+assetId+'?version=7&asset_version=2&variant=card_320&sha='+f.manifest.sha,origin+'/wp-json/weact/v1/next-cms/animals/'+id+'/photos?version=7']);});
 it.each([401,403,404,409])('blocks late native %i after bytes received',async status=>{let n=0;const fetcher=async()=>++n===1?Response.json(f.page):n===2?webp(f.bytes):new Response('private SQL socket',{status});await expect(new AnimalPhotoSource(origin,fetcher).bytes(session(),id,7,assetId,2,'card_320',f.manifest.sha)).rejects.toMatchObject({status});});
 it.each(['unlinked','assetVersion','sha','dimensions','byteSize','processing'])('rejects final changed %s proof',async kind=>{let item:DomainAnimalPhoto={...f.item};if(kind==='assetVersion')item.assetVersion=3;if(kind==='sha')item.variants={...f.item.variants,card_320:{...f.manifest,sha:'a'.repeat(64)}};if(kind==='dimensions')item.variants={...f.item.variants,card_320:{...f.manifest,width:5,height:5}};if(kind==='byteSize')item.variants={...f.item.variants,card_320:{...f.manifest,byteSize:f.manifest.byteSize+1}};if(kind==='processing')item={...item,processingStatus:'pending',variants:null};const final={...f.page,items:kind==='unlinked'?[]:[item]};let n=0;await expect(new AnimalPhotoSource(origin,async()=>++n===1?Response.json(f.page):n===2?webp(f.bytes):Response.json(final)).bytes(session(),id,7,assetId,2,'card_320',f.manifest.sha)).rejects.toMatchObject({code:'CONFLICT',status:409});});
 it.each(['unlinked','pending','processing','failed','quarantined','deleted'])('does not request bytes for %s photos',async kind=>{
  const page={...f.page,items:kind==='unlinked'?[]:[{...f.item,processingStatus:kind,variants:null}]};
  const fetcher=vi.fn(async()=>Response.json(page));
  await expect(new AnimalPhotoSource(origin,fetcher).bytes(session(),id,7,assetId,2,'card_320',f.manifest.sha)).rejects.toMatchObject({code:'NOT_FOUND',status:404});
  expect(fetcher).toHaveBeenCalledTimes(1);
 });
 it.each(['card_320','detail_960'])('returns conflict for stale ready %s asset version before requesting bytes',async variant=>{
  const fetcher=vi.fn(async()=>Response.json(f.page));
  await expect(new AnimalPhotoSource(origin,fetcher).bytes(session(),id,7,assetId,1,variant,f.manifest.sha)).rejects.toMatchObject({code:'CONFLICT',status:409});
  expect(fetcher).toHaveBeenCalledTimes(1);
 });
 it.each(['card_320','detail_960'])('returns conflict for stale ready %s SHA before requesting bytes',async variant=>{
  const fetcher=vi.fn(async()=>Response.json(f.page));
  await expect(new AnimalPhotoSource(origin,fetcher).bytes(session(),id,7,assetId,2,variant,'a'.repeat(64))).rejects.toMatchObject({code:'CONFLICT',status:409});
  expect(fetcher).toHaveBeenCalledTimes(1);
 });
 it.each(['version','sha','variant'])('rejects malformed binary %s before any fetch',async kind=>{
  const fetcher=vi.fn();
  await expect(new AnimalPhotoSource(origin,fetcher).bytes(session(),id,7,assetId,kind==='version'?0:2,kind==='variant'?'card_640':'card_320',kind==='sha'?'invalid':f.manifest.sha)).rejects.toMatchObject({code:'INVALID_REQUEST',status:400});
  expect(fetcher).not.toHaveBeenCalled();
 });
 it('rejects invalididentity and expiredsession beforefetch',async()=>{const fetcher=vi.fn();const source=new AnimalPhotoSource(origin,fetcher);await expect(source.list(session(),'wp:7',7)).rejects.toMatchObject({code:'INVALID_REQUEST'});await expect(source.list({...session(),expiresAt:0},id,7)).rejects.toMatchObject({code:'AUTH_REQUIRED'});expect(fetcher).not.toHaveBeenCalled();});
});

describe('animal photo transport and integrity',()=>{
 it.each(['fetch','stream'])('bounds stalledbinary %s and untrustedcancel at5seconds',async kind=>{
  vi.useFakeTimers();let n=0;const cancel=vi.fn(()=>new Promise<void>(()=>{}));
  const fetcher=async()=>++n===1?Response.json(f.page):kind==='fetch'?new Promise<Response>(()=>{}):new Response(new ReadableStream({pull:()=>new Promise<void>(()=>{}),cancel}),{headers:{'content-type':'image/webp'}});
  const pending=new AnimalPhotoSource(origin,fetcher).bytes(session(),id,7,assetId,2,'card_320',f.manifest.sha);const assertion=expect(pending).rejects.toMatchObject({code:'SOURCE_UNAVAILABLE'});
  await vi.advanceTimersByTimeAsync(5000);await assertion;expect(n).toBe(2);if(kind==='stream')expect(cancel).toHaveBeenCalled();
 });
 it.each(['mime','shortlength','wronglength','oversizedlength','badsha','wrongdims','invalidcontainer'])('rejects loadedbinary %s beforefinalproof',async kind=>{
  let n=0;let page=f.page,body=new Uint8Array(f.bytes);let headers:Record<string,string>={};
  if(kind==='mime')headers={'content-type':'text/html'};if(kind==='shortlength')headers={'content-length':'11'};if(kind==='wronglength')headers={'content-length':String(f.bytes.length+1)};if(kind==='oversizedlength')headers={'content-length':'20971521'};
  if(kind==='badsha')body[body.length-1]^=1;if(kind==='wrongdims')page={...f.page,items:[{...f.item,variants:{...f.item.variants,card_320:{...f.manifest,width:5,height:5}}}]};
  if(kind==='invalidcontainer'){body=new Uint8Array(12);body.set([82,73,70,70,4,0,0,0,87,69,66,80]);const {createHash}=await import('node:crypto');const manifest={...f.manifest,sha:createHash('sha256').update(body).digest('hex'),byteSize:12};page={...f.page,items:[{...f.item,variants:{card_320:manifest,detail_960:manifest}}]};}
  const sha=page.items[0].variants.card_320.sha;
  await expect(new AnimalPhotoSource(origin,async()=>++n===1?Response.json(page):webp(body,headers)).bytes(session(),id,7,assetId,2,'card_320',sha)).rejects.toMatchObject({code:'SOURCE_UNAVAILABLE'});expect(n).toBe(2);
 });
 it('rejects streamed20MiB overflow without declaredsize',async()=>{let n=0;const bytes=new Uint8Array(20971521);await expect(new AnimalPhotoSource(origin,async()=>++n===1?Response.json(f.page):new Response(bytes,{headers:{'content-type':'image/webp'}})).bytes(session(),id,7,assetId,2,'card_320',f.manifest.sha)).rejects.toMatchObject({code:'SOURCE_UNAVAILABLE'});expect(n).toBe(2);});
 it.each([new Response('<html>private</html>'),new Response(new Uint8Array([255]),{headers:{'content-type':'application/json'}}),Response.json({id,version:7,items:[],cookie:'private'}),new Response('{"id":"'+id+'","version":8,"version":7,"items":[]}',{headers:{'content-type':'application/json'}})])('refuses malformed/private metadata',async response=>await expect(new AnimalPhotoSource(origin,async()=>response).list(session(),id,7)).rejects.toMatchObject({code:'SOURCE_UNAVAILABLE'}));
 it('refuses5secondstalledmetadata without binaryrequest',async()=>{vi.useFakeTimers();const fetcher=vi.fn(async()=>new Promise<Response>(()=>{}));const pending=new AnimalPhotoSource(origin,fetcher).bytes(session(),id,7,assetId,2,'card_320',f.manifest.sha);const assertion=expect(pending).rejects.toMatchObject({code:'SOURCE_UNAVAILABLE'});await vi.advanceTimersByTimeAsync(5000);await assertion;expect(fetcher).toHaveBeenCalledTimes(1);});
});

describe('animal WebP extended container topology',()=>{
 it.each(['alpha-without-extended','empty-alpha-with-extended','profile-without-extended'])('rejects invalid %s even ifheadermetadata parses',async kind=>{
  const chunk=(type:string,payload:Buffer)=>{const header=Buffer.alloc(8);header.write(type,0,'ascii');header.writeUInt32LE(payload.length,4);return Buffer.concat([header,payload,payload.length%2?Buffer.alloc(1):Buffer.alloc(0)]);};
  const parts:Buffer[]=[];
  if(kind==='empty-alpha-with-extended')parts.push(chunk('VP8X',Buffer.from([0x10,0,0,0,3,0,0,3,0,0])));
  parts.push(chunk(kind==='profile-without-extended'?'ICCP':'ALPH',Buffer.alloc(0)));parts.push(f.bytes.subarray(12));
  const buffer=Buffer.concat([f.bytes.subarray(0,12),...parts]);buffer.writeUInt32LE(buffer.length-8,4);
  const {createHash}=await import('node:crypto');const manifest={...f.manifest,sha:createHash('sha256').update(buffer).digest('hex'),byteSize:buffer.length};const page={...f.page,items:[{...f.item,variants:{card_320:manifest,detail_960:manifest}}]};
  let n=0;await expect(new AnimalPhotoSource(origin,async()=>++n===2?webp(buffer):Response.json(page)).bytes(session(),id,7,assetId,2,'card_320',manifest.sha)).rejects.toMatchObject({code:'SOURCE_UNAVAILABLE'});
 });
});

describe('real valid animal WebP encodings',()=>{
 it.each([false,true])('accepts alpha %s lossless images withouttranscoding',async lossless=>{
  const {default:sharp}=await import('sharp');const {createHash}=await import('node:crypto');
  const bytes=await sharp({create:{width:4,height:4,channels:4,background:{r:10,g:100,b:30,alpha:0.5}}}).webp({lossless}).toBuffer();
  const manifest={...f.manifest,sha:createHash('sha256').update(bytes).digest('hex'),byteSize:bytes.length};const page={...f.page,items:[{...f.item,variants:{card_320:manifest,detail_960:manifest}}]};let n=0;
  expect(await new AnimalPhotoSource(origin,async()=>++n===2?webp(bytes):Response.json(page)).bytes(session(),id,7,assetId,2,'card_320',manifest.sha)).toEqual({bytes:new Uint8Array(bytes),mime:'image/webp'});
 });
});
