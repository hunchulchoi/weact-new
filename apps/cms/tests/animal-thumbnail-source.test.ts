// @vitest-environment node
import {afterEach,describe,expect,it,vi} from 'vitest';
import {AnimalThumbnailSource,animalThumbnailOwners,animalThumbnailOwnersJson} from '@/server/animal-thumbnail-source';

const origin='http://localhost:18080',id='a2345678-1234-4234-8234-123456789012',other='22345678-1234-4234-8234-123456789012',asset='32345678-1234-4234-8234-123456789012',cookie='wordpress_logged_in_'+'a'.repeat(32)+'=owned';
const owners=[{id,version:7},{id:other,version:9}];
const session=()=>({actorId:7,cookie,restNonce:'abc1234567',expiresAt:Date.now()+60000});
const auth=(actorId=7)=>Response.json({actor:{id:actorId,label:'운영자'},restNonce:'abc1234567',expiresAt:Date.now()+60000});
const thumbnail={assetId:asset,assetVersion:2,alt:'첫 줄\n둘째 줄\t설명\r',manifest:{sha:'a'.repeat(64),width:320,height:320,byteSize:1024}};
const page=()=>({items:[{...owners[0],thumbnail},{...owners[1],thumbnail:null}]});
const fetchPage=(dto:unknown=page())=>vi.fn(async(url:string,_init:RequestInit)=>url.includes('admin-post')?auth():Response.json(dto));
afterEach(()=>{vi.useRealTimers();vi.unstubAllEnvs();});

describe('animal thumbnail owners input',()=>{
 it('preserves exact owner order and safe integer versions from strict JSON',()=>expect(animalThumbnailOwnersJson(JSON.stringify(owners))).toEqual(owners));
 it('rejects sparse, augmented or inherited owner arrays before any transport',()=>{
  const augmented=Object.assign([...owners],{actor:7}),inherited=Object.setPrototypeOf([...owners],null);
  for(const value of [new Array(1),augmented,inherited])expect(()=>animalThumbnailOwners(value)).toThrow();
 });
 it.each(['[]','null','{}','[{"id":"'+id+'","version":7,"version":8}]','[{"id":"'+id+'","version":7,"\\u0076ersion":8}]','[{"id":"'+id+'","version":7.0}]','[{"id":"'+id+'","version":7e0}]','[{"id":"'+id+'","version":"7"}]',JSON.stringify([{id,version:0}]),JSON.stringify([{id:id.toUpperCase(),version:7}]),JSON.stringify([{id:'wp:7',version:7}]),JSON.stringify([{id,version:9007199254740992}]),JSON.stringify([owners[0],owners[0]]),JSON.stringify([{...owners[0],actor:7}]),' '.repeat(8193)+JSON.stringify(owners)])('rejects malformed/ambiguous/big owner JSON',text=>expect(()=>animalThumbnailOwnersJson(text)).toThrow());
});

describe('strict bounded animal thumbnail source',()=>{
 it('returns exact ordered metadata between fresh same-actor bootstraps without binary/S3 requests',async()=>{
  const fetcher=fetchPage();const source=new AnimalThumbnailSource(origin,fetcher);expect(await source.list(session(),owners)).toEqual(page());expect(fetcher).toHaveBeenCalledTimes(3);expect(fetcher.mock.calls[0][0]).toBe(origin+'/wp-admin/admin-post.php?action=weact_animal_session');expect(fetcher.mock.calls[2][0]).toBe(fetcher.mock.calls[0][0]);const [url,init]=fetcher.mock.calls[1];expect(url).toBe(origin+'/wp-json/weact/v1/next-cms/animal-thumbnails?'+new URLSearchParams({owners:JSON.stringify(owners)}));expect(init).toMatchObject({method:'GET',headers:{Cookie:cookie,'X-WP-Nonce':'abc1234567',Accept:'application/json'},cache:'no-store',redirect:'error'});
 });
 it('uses the existing animal authority session bootstrap API',async()=>{
  const fetcher=fetchPage();expect(await new AnimalThumbnailSource(origin,fetcher).authenticate(cookie)).toMatchObject({session:{actorId:7},actorLabel:'운영자'});expect(fetcher).toHaveBeenCalledTimes(1);
 });
 it('rejects invalid/expired inputs before any transport',async()=>{
  const fetcher=vi.fn();const source=new AnimalThumbnailSource(origin,fetcher);await expect(source.list({...session(),expiresAt:0},owners)).rejects.toMatchObject({status:401});await expect(source.list(session(),[{id:'wp:7',version:7}])).rejects.toMatchObject({status:400});expect(fetcher).not.toHaveBeenCalled();
 });
 it.each([401,403,404,409])('preserves safe native %i errors without upstream messages or partial items',async status=>{
  const fetcher=vi.fn(async(url:string)=>url.includes('admin-post')?auth():new Response('SQL cookie secret',{status}));await expect(new AnimalThumbnailSource(origin,fetcher).list(session(),owners)).rejects.toMatchObject({status});expect(fetcher).toHaveBeenCalledTimes(2);
 });
 it.each(['pre','post'])('refuses changed actors at the %s fence',async phase=>{
  let count=0;const fetcher=vi.fn(async(url:string)=>url.includes('admin-post')?auth(++count===(phase==='pre'?1:2)?8:7):Response.json(page()));await expect(new AnimalThumbnailSource(origin,fetcher).list(session(),owners)).rejects.toMatchObject({status:403});expect(fetcher).toHaveBeenCalledTimes(phase==='pre'?1:3);
 });
 it('suppresses the whole result on a late permission revocation',async()=>{
  let calls=0;const fetcher=vi.fn(async()=>++calls===1?auth():calls===2?Response.json(page()):new Response('private policy',{status:403}));await expect(new AnimalThumbnailSource(origin,fetcher).list(session(),owners)).rejects.toMatchObject({code:'FORBIDDEN',status:403});
 });
 it.each(['owner','version','order','count','extra','asset','assetVersion','sha','width','height','byteSize','alt'])('rejects malformed %s DTO rather than returning a partial batch',async kind=>{
  const dto=structuredClone(page());if(kind==='owner')dto.items[0].id=other;if(kind==='version')dto.items[0].version=8;if(kind==='order')dto.items.reverse();if(kind==='count')dto.items.pop();if(kind==='extra')Object.assign(dto,{cookie:'secret'});if(kind==='asset')dto.items[0].thumbnail!.assetId='wp:9';if(kind==='assetVersion')dto.items[0].thumbnail!.assetVersion=0;if(kind==='sha')dto.items[0].thumbnail!.manifest.sha='A'.repeat(64);if(kind==='width')dto.items[0].thumbnail!.manifest.width=321;if(kind==='height')dto.items[0].thumbnail!.manifest.height=16385;if(kind==='byteSize')dto.items[0].thumbnail!.manifest.byteSize=11;if(kind==='alt')dto.items[0].thumbnail!.alt='bad\u0000';const fetcher=fetchPage(dto);await expect(new AnimalThumbnailSource(origin,fetcher).list(session(),owners)).rejects.toMatchObject({code:'SOURCE_UNAVAILABLE',status:503});expect(fetcher).toHaveBeenCalledTimes(2);
 });
 it('accepts maximum alt text for a full page including escaped WordPress Unicode',async()=>{
  const requested=Array.from({length:24},(_,n)=>({id:n.toString(16).padStart(8,'0')+'-1234-4234-8234-123456789012',version:n+1}));const dto={items:requested.map(owner=>({...owner,thumbnail:{...thumbnail,alt:'🐕'.repeat(500)}}))};const raw=JSON.stringify(dto).replace(/🐕/g,'\\ud83d\\udc15');expect(new TextEncoder().encode(raw).length).toBeGreaterThan(16384);const fetcher=vi.fn(async(url:string)=>url.includes('admin-post')?auth():new Response(raw,{headers:{'content-type':'application/json'}}));expect(await new AnimalThumbnailSource(origin,fetcher).list(session(),requested)).toEqual(dto);
 });
 it.each(['dups','float','badUTF8','wrongLength','oversizedLength','mime','status'])('rejects untrusted transport %s',async kind=>{
  let body:string|Uint8Array=JSON.stringify(page());let headers:Record<string,string>={'content-type':'application/json'};if(kind==='dups')body=body.replace('"version":7','"version":8,"version":7');if(kind==='float')body=body.replace('"version":7','"version":7.0');if(kind==='badUTF8')body=new Uint8Array([255]);if(kind==='wrongLength')headers['content-length']='1';if(kind==='oversizedLength')headers['content-length']='524289';if(kind==='mime')headers['content-type']='text/html';const fetcher=vi.fn(async(url:string)=>url.includes('admin-post')?auth():new Response(typeof body==='string'?body:new Uint8Array(body),{headers,status:kind==='status'?201:200}));await expect(new AnimalThumbnailSource(origin,fetcher).list(session(),owners)).rejects.toMatchObject({code:'SOURCE_UNAVAILABLE',status:503});
 });
 it('bounds actual streamed bytes without trusting an absent declared length',async()=>{
  const cancel=vi.fn();const bytes=new TextEncoder().encode(JSON.stringify(page())+' '.repeat(512*1024));
  const fetcher=vi.fn(async(url:string)=>url.includes('admin-post')?auth():new Response(new ReadableStream({start(controller){controller.enqueue(bytes);},cancel}),{headers:{'content-type':'application/json'}}));
  await expect(new AnimalThumbnailSource(origin,fetcher).list(session(),owners)).rejects.toMatchObject({status:503});expect(cancel).toHaveBeenCalled();expect(fetcher).toHaveBeenCalledTimes(2);
 });
 it.each(['actorFloat','duplicateNonce'])('rejects ambiguous %s bootstrap JSON before metadata',async kind=>{
  const raw=kind==='actorFloat'?'{"actor":{"id":7.0,"label":"운영자"},"restNonce":"abc1234567","expiresAt":'+(Date.now()+60000)+'}':'{"actor":{"id":7,"label":"운영자"},"restNonce":"abc1234567","\\u0072estNonce":"abc1234567","expiresAt":'+(Date.now()+60000)+'}';
  const fetcher=vi.fn(async()=>new Response(raw,{headers:{'content-type':'application/json'}}));
  await expect(new AnimalThumbnailSource(origin,fetcher).read(cookie,owners)).rejects.toMatchObject({status:503});expect(fetcher).toHaveBeenCalledTimes(1);
 });
 it.each(['fetch','body','preauth','postauth'])('bounds the whole %s operation at five seconds even if abort/cancel are ignored',async kind=>{
  vi.useFakeTimers();let calls=0;const cancel=vi.fn(()=>new Promise<void>(()=>{}));const fetcher=vi.fn(async(_url:string,_init:RequestInit)=>{calls++;if((kind==='preauth'&&calls===1)||(kind==='postauth'&&calls===3)||(kind==='fetch'&&calls===2))return new Promise<Response>(()=>{});if(calls===2&&kind==='body')return new Response(new ReadableStream({pull:()=>new Promise<void>(()=>{}),cancel}),{headers:{'content-type':'application/json'}});return calls===2?Response.json(page()):auth();});const pending=new AnimalThumbnailSource(origin,fetcher).list(session(),owners);const assertion=expect(pending).rejects.toMatchObject({code:'SOURCE_UNAVAILABLE'});await vi.advanceTimersByTimeAsync(5000);await assertion;if(kind==='body')expect(cancel).toHaveBeenCalled();expect(fetcher.mock.calls[0][1].signal?.aborted).toBe(true);
 });
 it('shares one deadline across metadata headers and body, cancels late responses and never emits success',async()=>{
  vi.useFakeTimers();let finish!:(r:Response)=>void;let calls=0;const fetcher=vi.fn(async()=>++calls===2?new Promise<Response>(resolve=>{finish=resolve;}):auth());const pending=new AnimalThumbnailSource(origin,fetcher).list(session(),owners);const assertion=expect(pending).rejects.toMatchObject({status:503});await vi.advanceTimersByTimeAsync(5000);await assertion;const cancel=vi.fn();finish(new Response(new ReadableStream({cancel}),{headers:{'content-type':'application/json'}}));await vi.advanceTimersByTimeAsync(0);expect(cancel).toHaveBeenCalled();expect(fetcher).toHaveBeenCalledTimes(2);
 });
});
