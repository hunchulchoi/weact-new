// @vitest-environment node
import {afterEach,beforeAll,describe,it,expect,vi} from 'vitest';
import sharp from 'sharp';
import {createHash} from 'node:crypto';
import {ContentPreviewMediaSource} from '@/server/content-preview-media-source';
const origin='http://localhost:18080',resource='stories.rescue',id='wp:12',documentVersion='sha256:'+'a'.repeat(64),uuid='12345678-1234-4234-8234-123456789012';
const cookie='wordpress_logged_in_'+'a'.repeat(32)+'=owned';
let bytes:Buffer<ArrayBufferLike>,sha:string;
beforeAll(async()=>{bytes=await sharp({create:{width:4,height:6,channels:3,background:'#227733'}}).webp().toBuffer();sha=createHash('sha256').update(bytes).digest('hex');});
const input=()=>({resource,id,documentVersion,attachment:91,uuid,assetVersion:2,sha});
const photo=()=>({resource,id,attachment:91,uuid,version:2,sha,variant:'detail_960' as const});
const image=()=>({id:91,width:4,height:6,alt:'소유 사진',caption:'저장된 설명',image:photo(),thumbnail:{...photo(),sha:'b'.repeat(64),variant:'card_320' as const}});
const library=()=>({resource,id,page:1,perPage:50,total:1,hasMore:false,items:[image()]});
const canonical=()=>{
 const attrs={id:91,weactNextCms:1,uuid,version:2,sha};
 const html='<!-- wp:image '+JSON.stringify(attrs)+' -->\n<figure class="wp-block-image"><img src="https://weact-new.devfor.link/wp-json/weact/v1/cms-media/12/91/'+uuid+'/v2/'+sha+'/detail_960.webp" alt="소유 사진" class="wp-image-91" /><figcaption>저장된 설명</figcaption></figure>\n<!-- /wp:image -->';
 return {id,resource,source:'wordpress',sourceId:12,publicId:uuid,title:'정본 제목',status:'draft',category:'rescue',author:'위액트',createdAt:'2026-10-10T00:00:00Z',modifiedAt:'2026-10-10T00:00:00Z',publishedAt:null,publicUrl:null,version:documentVersion,operations:{view:true,create:false,edit:false,delete:false},html};
};
const auth=(actorId=7)=>Response.json({actor:{id:actorId,label:'관리자'},restNonce:'abc1234567',expiresAt:Date.now()+60000});
const binary=(body:Uint8Array=bytes,headers:Record<string,string>={})=>new Response(new Uint8Array(body),{headers:{'content-type':'image/webp','content-length':String(body.length),...headers}});
const fetcher=()=>vi.fn(async(url:string,_init:RequestInit)=>url.includes('admin-post')?auth():url.includes('media-library?')?Response.json(library()):url.includes('/media?')?binary():Response.json(canonical()));
afterEach(()=>{vi.restoreAllMocks();vi.useRealTimers();vi.unstubAllEnvs();});
describe('canonical saved preview image source',()=>{
 it('reads only saved detail960 bytes through current view authority with writes disabled',async()=>{
  vi.stubEnv('WEACT_CMS_WRITE_ENABLED','0');const fetch=fetcher();
  expect(await new ContentPreviewMediaSource(origin,fetch).read(cookie,input())).toEqual({bytes:new Uint8Array(bytes),mime:'image/webp',width:4,height:6});
  expect(fetch).toHaveBeenCalledTimes(7);expect(fetch.mock.calls.filter(([url])=>url.includes('/media?'))).toHaveLength(1);
  for(const[url,init]of fetch.mock.calls){expect(url.startsWith(origin+'/')).toBe(true);expect(init.method).toBe('GET');expect(init.body).toBeUndefined();expect(init.cache).toBe('no-store');expect(init.redirect).toBe('error');}
  for(const[url]of fetch.mock.calls.filter(([url])=>url.includes('/detail?')))expect(new URL(url).searchParams.get('format')).toBe('canonical');
 });
 it.each(['extra','url','id','documentVersion','attachment','assetVersion','uuid','sha'])('rejects malformed %s input without bootstrap or binary fetch',async kind=>{
  const value:Record<string,unknown>=input();if(kind==='extra'||kind==='url')value.url='https://evil/image';if(kind==='id')value.id='12';if(kind==='documentVersion')value.documentVersion='v1';if(kind==='attachment')value.attachment=0;if(kind==='assetVersion')value.assetVersion='2';if(kind==='uuid')value.uuid=uuid.toUpperCase().replace('1','A');if(kind==='sha')value.sha='A'.repeat(64);
  const fetch=fetcher();await expect(new ContentPreviewMediaSource(origin,fetch).read(cookie,value as unknown as ReturnType<typeof input>)).rejects.toMatchObject({status:400});expect(fetch).not.toHaveBeenCalled();
 });
 it('refuses anonymous cookies before any native GET',async()=>{
  const fetch=fetcher();await expect(new ContentPreviewMediaSource(origin,fetch).read(null,input())).rejects.toMatchObject({status:401});expect(fetch).not.toHaveBeenCalled();
 });
 it.each(['notReferenced','pending','protected','staleDocument','staleAsset'])('never requests bytes for %s',async kind=>{
  const fetch=vi.fn(async(url:string)=>{if(url.includes('admin-post'))return auth();if(url.includes('media-library?'))return Response.json(library());const dto=canonical();if(kind==='notReferenced'||kind==='pending')dto.html='<p>현재 본문에 사진 없음</p>';if(kind==='protected')dto.html='<div class="legacy">원문</div>';if(kind==='staleDocument')dto.version='sha256:'+'b'.repeat(64);return Response.json(dto);});
  await expect(new ContentPreviewMediaSource(origin,fetch).read(cookie,{...input(),...(kind==='staleAsset'?{assetVersion:1}:{})})).rejects.toMatchObject({status:kind==='protected'?422:kind==='staleDocument'||kind==='staleAsset'?409:404});expect(fetch.mock.calls.some(([url])=>url.includes('/media?'))).toBe(false);
 });
 it.each(['unlinked','assetVersion','sha','dimensions','caption','ownerVersion','body','title','actor','rights'])('suppresses all bytes after a final changed %s proof',async kind=>{
  let libraries=0,documents=0,actors=0;
  const fetch=vi.fn(async(url:string)=>{
   if(url.includes('admin-post'))return auth(++actors===2&&kind==='actor'?8:7);
   if(url.includes('/media?'))return binary();
   if(url.includes('media-library?')){
    const dto=library();if(++libraries===2){if(kind==='unlinked'){dto.items=[];dto.total=0;}if(kind==='assetVersion'){dto.items[0].image.version=3;dto.items[0].thumbnail.version=3;}if(kind==='sha')dto.items[0].image.sha='c'.repeat(64);if(kind==='dimensions')dto.items[0].height=7;if(kind==='caption')dto.items[0].caption='새 설명';if(kind==='rights')return new Response('private policy',{status:403});}return Response.json(dto);
   }
   const dto=canonical();if(++documents===2){if(kind==='ownerVersion')dto.version='sha256:'+'c'.repeat(64);if(kind==='body')dto.html='<p>사진 제거됨</p>';if(kind==='title')dto.title='새 정본 제목';}return Response.json(dto);
  });
  await expect(new ContentPreviewMediaSource(origin,fetch).read(cookie,input())).rejects.toMatchObject({status:kind==='actor'||kind==='rights'?403:409});
 });
 it.each([401,403,404,409])('does not bypass native media %i fences',async status=>{
  const base=fetcher(),fetch=vi.fn(async(url:string,init:RequestInit)=>url.includes('/media?')?new Response('S3 key cookie',{status}):base(url,init));
  await expect(new ContentPreviewMediaSource(origin,fetch).read(cookie,input())).rejects.toMatchObject({status});
 });
 it('finds a saved attachment beyond the first bounded library page',async()=>{
  const fetch=vi.fn(async(url:string,_init:RequestInit)=>{
   if(url.includes('admin-post'))return auth();if(url.includes('/media?'))return binary();if(!url.includes('media-library?'))return Response.json(canonical());
   const page=Number(new URL(url).searchParams.get('page'));
   const items=page===1?Array.from({length:50},(_,n)=>{const item=image();item.id=100+n;item.image.attachment=item.id;item.thumbnail.attachment=item.id;return item;}):[image()];
   return Response.json({...library(),page,total:51,hasMore:page===1,items});
  });
  expect(await new ContentPreviewMediaSource(origin,fetch).read(cookie,input())).toMatchObject({width:4,height:6});expect(fetch.mock.calls.filter(([url])=>url.includes('media-library?'))).toHaveLength(4);
 });
 it.each(['duplicateJSON','floatJSON','badUTF8'])('refuses untrusted %s metadata before reading bytes',async kind=>{
  const base=fetcher(),fetch=vi.fn(async(url:string,init:RequestInit)=>{
   if(!url.includes('media-library?'))return base(url,init);
   let body:string|Uint8Array=JSON.stringify(library());if(kind==='duplicateJSON')body=body.replace('"width":4','"width":3,"\\u0077idth":4');if(kind==='floatJSON')body=body.replace('"width":4','"width":4.0');if(kind==='badUTF8')body=new Uint8Array([255]);
   return new Response(typeof body==='string'?body:new Uint8Array(body),{headers:{'content-type':'application/json'}});
  });
  await expect(new ContentPreviewMediaSource(origin,fetch).read(cookie,input())).rejects.toMatchObject({status:503});expect(fetch.mock.calls.some(([url])=>url.includes('/media?'))).toBe(false);
 });
});
describe('bounded fully decoded preview WebP',()=>{
 it('accepts an actual 800 by 1200 portrait within the native width-only detail bound',async()=>{
  const portrait=await sharp({create:{width:800,height:1200,channels:3,background:'#227733'}}).webp().toBuffer();
  const digest=createHash('sha256').update(portrait).digest('hex');
  const fetch=vi.fn(async(url:string)=>{
   if(url.includes('admin-post'))return auth();if(url.includes('/media?'))return binary(portrait);
   if(url.includes('media-library?')){const dto=library();dto.items[0].width=800;dto.items[0].height=1200;dto.items[0].image.sha=digest;return Response.json(dto);}
   const dto=canonical();dto.html=dto.html.replaceAll(sha,digest);return Response.json(dto);
  });
  expect(await new ContentPreviewMediaSource(origin,fetch).read(cookie,{...input(),sha:digest})).toEqual({bytes:new Uint8Array(portrait),mime:'image/webp',width:800,height:1200});
 });
 it('destroys a decoder still waiting on metadata when the whole deadline expires',async()=>{
  vi.useFakeTimers();const metadata=vi.spyOn(sharp.prototype,'metadata').mockImplementation(()=>new Promise(()=>{})),destroy=vi.spyOn(sharp.prototype,'destroy');
  const fetch=fetcher(),pending=new ContentPreviewMediaSource(origin,fetch).read(cookie,input()),assertion=expect(pending).rejects.toMatchObject({status:503});
  await vi.advanceTimersByTimeAsync(0);expect(metadata).toHaveBeenCalledTimes(1);
  await vi.advanceTimersByTimeAsync(5000);await assertion;expect(destroy).toHaveBeenCalledTimes(1);expect(fetch).toHaveBeenCalledTimes(4);
 });
 it('rejects an intact RIFF/header whose compressed pixels cannot be decoded',async()=>{
  const full=await sharp({create:{width:40,height:60,channels:3,background:'#227733'}}).webp().toBuffer();
  const damaged=Buffer.from(full.subarray(0,full.length-4));damaged.writeUInt32LE(damaged.length-8,4);damaged.writeUInt32LE(full.readUInt32LE(16)-4,16);if(damaged.readUInt32LE(16)%2)damaged[damaged.length-1]=0;
  const digest=createHash('sha256').update(damaged).digest('hex');expect(await sharp(damaged,{failOn:'error'}).metadata()).toMatchObject({format:'webp',width:40,height:60});
  const fetch=vi.fn(async(url:string)=>{
   if(url.includes('admin-post'))return auth();if(url.includes('/media?'))return binary(damaged);
   if(url.includes('media-library?')){const dto=library();dto.items[0].width=40;dto.items[0].height=60;dto.items[0].image.sha=digest;return Response.json(dto);}
   const dto=canonical();dto.html=dto.html.replaceAll(sha,digest);return Response.json(dto);
  });
  await expect(new ContentPreviewMediaSource(origin,fetch).read(cookie,{...input(),sha:digest})).rejects.toMatchObject({status:503});
 });
 it.each(['mime','declaredSize','sha','dimension','truncated','animation','extraRIFF'])('rejects corrupt or mismatched %s binary',async kind=>{
  let body=new Uint8Array(bytes),headers:Record<string,string>={};
  if(kind==='mime')headers['content-type']='text/html';if(kind==='declaredSize')headers['content-length']=String(bytes.length+1);if(kind==='sha')body[body.length-1]^=1;if(kind==='truncated')body=body.slice(0,15);if(kind==='extraRIFF')body=new Uint8Array([...body,0,0]);
  if(kind==='animation'){const header=Buffer.alloc(8);header.write('ANIM');header.writeUInt32LE(0,4);body=new Uint8Array(Buffer.concat([bytes,header]));Buffer.from(body.buffer).writeUInt32LE(body.length-8,4);}
  const request={...input(),...(kind==='sha'?{}:{sha:createHash('sha256').update(body).digest('hex')})};
  const fetch=vi.fn(async(url:string)=>{
   if(url.includes('admin-post'))return auth();if(url.includes('/media?'))return binary(body,headers);
   if(url.includes('media-library?')){const dto=library();dto.items[0].image.sha=request.sha;if(kind==='dimension')dto.items[0].height=7;return Response.json(dto);}
   const dto=canonical();dto.html=dto.html.replaceAll(sha,request.sha);return Response.json(dto);
  });
  await expect(new ContentPreviewMediaSource(origin,fetch).read(cookie,request)).rejects.toMatchObject({status:503});
 });
 it.each(['fetch','body'])('bounds ignored %s/cancel at five seconds',async kind=>{
  vi.useFakeTimers();const cancel=vi.fn(()=>new Promise<void>(()=>{})),base=fetcher();
  const fetch=vi.fn(async(url:string,init:RequestInit)=>url.includes('/media?')?kind==='fetch'?new Promise<Response>(()=>{}):new Response(new ReadableStream({pull:()=>new Promise<void>(()=>{}),cancel}),{headers:{'content-type':'image/webp'}}):base(url,init));
  const pending=new ContentPreviewMediaSource(origin,fetch).read(cookie,input()),assertion=expect(pending).rejects.toMatchObject({status:503});await vi.advanceTimersByTimeAsync(5000);await assertion;if(kind==='body')expect(cancel).toHaveBeenCalled();
 });
 it('shares one five-second deadline across authority and binary work',async()=>{
  vi.useFakeTimers();const base=fetcher(),fetch=vi.fn(async(url:string,init:RequestInit)=>{if(url.includes('admin-post')||url.includes('/media?'))await new Promise<void>(resolve=>setTimeout(resolve,3000));return base(url,init);});
  const pending=new ContentPreviewMediaSource(origin,fetch).read(cookie,input()),assertion=expect(pending).rejects.toMatchObject({status:503});await vi.advanceTimersByTimeAsync(5000);await assertion;await vi.advanceTimersByTimeAsync(10000);expect(fetch.mock.calls.filter(([url])=>url.includes('admin-post'))).toHaveLength(1);
 });
 it('cancels a binary response delivered after the deadline and does not emit bytes',async()=>{
  vi.useFakeTimers();let finish!:(response:Response)=>void;const base=fetcher(),fetch=vi.fn(async(url:string,init:RequestInit)=>url.includes('/media?')?new Promise<Response>(resolve=>{finish=resolve;}):base(url,init));
  const pending=new ContentPreviewMediaSource(origin,fetch).read(cookie,input()),assertion=expect(pending).rejects.toMatchObject({status:503});await vi.advanceTimersByTimeAsync(5000);await assertion;
  const cancel=vi.fn();finish(new Response(new ReadableStream({cancel}),{headers:{'content-type':'image/webp'}}));await vi.advanceTimersByTimeAsync(0);expect(cancel).toHaveBeenCalled();expect(fetch).toHaveBeenCalledTimes(4);
 });
 it.each(['actualSize','declaredSize'])('rejects binary %s over twenty MiB with bounded cleanup',async kind=>{
  const base=fetcher(),fetch=vi.fn(async(url:string,init:RequestInit)=>url.includes('/media?')?kind==='actualSize'?new Response(new Uint8Array(20971521),{headers:{'content-type':'image/webp'}}):binary(bytes,{'content-length':'20971521'}):base(url,init));
  await expect(new ContentPreviewMediaSource(origin,fetch).read(cookie,input())).rejects.toMatchObject({status:503});expect(fetch.mock.calls.filter(([url])=>url.includes('media-library?'))).toHaveLength(1);
 });
});
