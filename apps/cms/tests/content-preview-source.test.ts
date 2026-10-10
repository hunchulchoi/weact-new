// @vitest-environment node
import {afterEach,describe,it,expect,vi} from 'vitest';
import {ContentPreviewSource} from '@/server/content-preview-source';
import {prepareForEditor} from '@/server/content-compatibility';
const origin='http://localhost:18080',cookie='wordpress_logged_in_'+'a'.repeat(32)+'=owned',id='wp:12',resource='stories.rescue',version='sha256:'+'a'.repeat(64);
const input={resource,version,title:'저장 전 제목',html:'<p>저장 전 본문</p>'};
const document=()=>({id,resource,source:'wordpress',sourceId:12,publicId:'12345678-1234-4234-8234-123456789012',title:'원래 제목',status:'draft',category:'rescue',author:'위액트',createdAt:'2026-10-10T00:00:00Z',modifiedAt:'2026-10-10T00:00:00Z',publishedAt:null,publicUrl:null,version,operations:{view:true,create:false,edit:true,delete:false},html:'<p>원래 본문</p>'});
const auth=(actor=7)=>Response.json({actor:{id:actor,label:'관리자'},restNonce:'abc1234567',expiresAt:Date.now()+60000});
const photoUuid='12345678-1234-4234-8234-123456789012',photoSha='b'.repeat(64);
const nativePhoto='<!-- wp:image '+JSON.stringify({id:91,weactNextCms:1,uuid:photoUuid,version:1,sha:photoSha})+' -->\n<figure class="wp-block-image"><img src="https://weact-new.devfor.link/wp-json/weact/v1/cms-media/12/91/'+photoUuid+'/v1/'+photoSha+'/detail_960.webp" alt="구조 동물" class="wp-image-91" /><figcaption>구조 현장</figcaption></figure>\n<!-- /wp:image -->';
afterEach(()=>{vi.useRealTimers();vi.unstubAllEnvs();});
describe('current authenticated owner preview source',()=>{
 it('uses only GETs and permits reviewed read-only content while writes are disabled',async()=>{
  vi.stubEnv('WEACT_CMS_WRITE_ENABLED','0');const fetcher=vi.fn(async(url:string,_init:RequestInit)=>url.includes('admin-post')?auth():Response.json(document()));
  expect(await new ContentPreviewSource(origin,fetcher).preview(cookie,id,input)).toEqual({id,resource,version,title:input.title,html:input.html});
  expect(fetcher).toHaveBeenCalledTimes(4);for(const [url,init]of fetcher.mock.calls){expect(init.method).toBe('GET');expect(init.cache).toBe('no-store');expect(init.redirect).toBe('error');expect(url.startsWith(origin+'/')).toBe(true);expect(init.body).toBeUndefined();}
 });
 it.each(['version','actor','permission','owner','trash','sourceBody'])('suppresses results after a changed %s fence',async kind=>{
  let calls=0;const fetcher=vi.fn(async(url:string)=>{
   const call=++calls;if(url.includes('admin-post'))return auth(kind==='actor'&&call===3?8:7);
   const dto=document();if(call===4){if(kind==='version')dto.version='sha256:'+'b'.repeat(64);if(kind==='owner')dto.sourceId=13;if(kind==='trash')dto.status='trash';if(kind==='sourceBody')dto.html='<p>changed without claimed version</p>';if(kind==='permission')return new Response('SQL credential',{status:403});}return Response.json(dto);
  });
  await expect(new ContentPreviewSource(origin,fetcher).preview(cookie,id,input)).rejects.toMatchObject({status:kind==='version'||kind==='sourceBody'?409:kind==='owner'?503:403});
 });
 it.each([401,403,404,409])('preserves only safe native %i failures',async status=>{
  const fetcher=vi.fn(async(url:string)=>url.includes('admin-post')?auth():new Response('SQL cookie credentials',{status}));
  await expect(new ContentPreviewSource(origin,fetcher).preview(cookie,id,input)).rejects.toMatchObject({status});
 });
 it('refuses protected originals and does not ask for a write or remote renderer',async()=>{
  const fetcher=vi.fn(async(url:string)=>url.includes('admin-post')?auth():Response.json({...document(),html:'<div class="legacy">기존</div>'}));
  await expect(new ContentPreviewSource(origin,fetcher).preview(cookie,id,input)).rejects.toMatchObject({status:422});expect(fetcher).toHaveBeenCalledTimes(2);
 });
 it('bounds total preauth/detail/postauth/detail at five seconds despite ignored abort',async()=>{
  vi.useFakeTimers();let calls=0;const fetcher=vi.fn(async(url:string)=>{calls++;if(calls===1||calls===3)await new Promise<void>(resolve=>setTimeout(resolve,3000));return url.includes('admin-post')?auth():Response.json(document());});
  const pending=new ContentPreviewSource(origin,fetcher).preview(cookie,id,input),assertion=expect(pending).rejects.toMatchObject({status:503});await vi.advanceTimersByTimeAsync(5000);await assertion;await vi.advanceTimersByTimeAsync(10000);expect(fetcher).toHaveBeenCalledTimes(3);
 });
 it('rejects escaped duplicate source property names',async()=>{
  const fetcher=vi.fn(async(url:string)=>url.includes('admin-post')?auth():new Response(JSON.stringify(document()).replace('"version":','"\\u0076ersion":"sha256:'+'b'.repeat(64)+'","version":'),{headers:{'content-type':'application/json'}}));
  await expect(new ContentPreviewSource(origin,fetcher).preview(cookie,id,input)).rejects.toMatchObject({status:503});
 });
 it.each(['badUTF8','surrogate','length','redirect','size','floatActor'])('rejects untrusted %s source bytes without a result',async kind=>{
  const fetcher=vi.fn(async(url:string)=>{
   if(url.includes('admin-post'))return kind==='floatActor'?new Response('{"actor":{"id":7.5,"label":"x"},"restNonce":"abc1234567","expiresAt":'+(Date.now()+60000)+'}',{headers:{'content-type':'application/json'}}):auth();
   const response=new Response(kind==='badUTF8'?new Uint8Array([255]):JSON.stringify({...document(),...(kind==='surrogate'?{html:'\ud800'}:{})}),{headers:{'content-type':'application/json',...(kind==='length'?{'content-length':'1'}:kind==='size'?{'content-length':'13631489'}:{})}});
   if(kind==='redirect')Object.defineProperty(response,'redirected',{value:true});return response;
  });
  await expect(new ContentPreviewSource(origin,fetcher).preview(cookie,id,input)).rejects.toMatchObject({status:503});
 });
 it('cancels a stalled detail stream without waiting for its cancellation promise',async()=>{
  vi.useFakeTimers();const cancel=vi.fn(()=>new Promise<void>(()=>{}));
  const fetcher=vi.fn(async(url:string)=>url.includes('admin-post')?auth():new Response(new ReadableStream({pull:()=>new Promise<void>(()=>{}),cancel}),{headers:{'content-type':'application/json'}}));
  const pending=new ContentPreviewSource(origin,fetcher).preview(cookie,id,input),assertion=expect(pending).rejects.toMatchObject({status:503});await vi.advanceTimersByTimeAsync(5000);await assertion;expect(cancel).toHaveBeenCalled();expect(fetcher).toHaveBeenCalledTimes(2);
 });
 it.each(['actorDecimal','actorScientific','expiryDecimal','expiryScientific','detailDecimal','detailScientific','negativeZero'])('rejects canonical-integer lexeme violation %s before returning a preview',async kind=>{
  const expiresAt=Date.now()+60000;
  const fetcher=vi.fn(async(url:string)=>{
   let raw=url.includes('admin-post')?JSON.stringify({actor:{id:7,label:'관리자'},restNonce:'abc1234567',expiresAt}):JSON.stringify(document());
   if(url.includes('admin-post')){
    if(kind==='actorDecimal')raw=raw.replace('"id":7','"id":7.0');if(kind==='actorScientific')raw=raw.replace('"id":7','"id":7e0');
    if(kind==='expiryDecimal')raw=raw.replace('"expiresAt":'+expiresAt,'"expiresAt":'+expiresAt+'.0');if(kind==='expiryScientific')raw=raw.replace('"expiresAt":'+expiresAt,'"expiresAt":'+expiresAt+'e0');
   }else{
    if(kind==='detailDecimal')raw=raw.replace('"sourceId":12','"sourceId":12.0');if(kind==='detailScientific')raw=raw.replace('"sourceId":12','"sourceId":1.2e1');
    if(kind==='negativeZero')raw=raw.replace('"sourceId":12','"unusedCount":-0,"sourceId":12');
   }
   return new Response(raw,{headers:{'content-type':'application/json'}});
  });
  await expect(new ContentPreviewSource(origin,fetcher).preview(cookie,id,input)).rejects.toMatchObject({status:503});
 });
 it.each(['title','author','createdAt','modifiedAt','publishedAt','edit','create','delete'])('rejects shifted %s metadata even when the opaque version was reused',async kind=>{
  let reads=0;const fetcher=vi.fn(async(url:string)=>{
   if(url.includes('admin-post'))return auth();const dto:Record<string,unknown>=document();
   if(++reads===2){if(['title','author'].includes(kind))dto[kind]='다른 정보';else if(['createdAt','modifiedAt','publishedAt'].includes(kind))dto[kind]='2026-10-11T00:00:00Z';else(dto.operations as Record<string,boolean>)[kind]=kind!=='edit';}
   return Response.json(dto);
  });
  await expect(new ContentPreviewSource(origin,fetcher).preview(cookie,id,input)).rejects.toMatchObject({status:409});
 });
 it('requests the authenticated canonical detail format on both sides of the preview',async()=>{
  const fetcher=vi.fn(async(url:string)=>url.includes('admin-post')?auth():Response.json(document()));
  await new ContentPreviewSource(origin,fetcher).preview(cookie,id,input);
  for(const[url]of fetcher.mock.calls.filter(([url])=>url.includes('/detail?')))expect(new URL(url).searchParams.get('format')).toBe('canonical');
 });
 it('uses the current saved canonical body for a view-only published document instead of unsaved HTML',async()=>{
  vi.stubEnv('WEACT_CMS_WRITE_ENABLED','0');const dto={...document(),status:'publish',publishedAt:'2026-10-10T00:00:00Z',publicUrl:'https://weact-new.devfor.link/?content=owned',operations:{view:true,create:false,edit:false,delete:false}};
  const fetcher=vi.fn(async(url:string)=>url.includes('admin-post')?auth():Response.json(dto));
  const result=await new ContentPreviewSource(origin,fetcher).preview(cookie,id,{...input,title:'  원래 제목  ',html:'<script>unsaved input cannot grant anything</script>'});
  expect(result).toEqual({id,resource,version,title:'원래 제목',html:dto.html});expect(result).not.toHaveProperty('photos');
 });
 it('rejects a changed unsaved title for view-only canonical preview',async()=>{
  const dto={...document(),operations:{view:true,create:false,edit:false,delete:false}},fetcher=vi.fn(async(url:string)=>url.includes('admin-post')?auth():Response.json(dto));
  await expect(new ContentPreviewSource(origin,fetcher).preview(cookie,id,input)).rejects.toMatchObject({status:409});expect(fetcher).toHaveBeenCalledTimes(2);
 });
 it('returns saved published photo metadata with no URL or extra identity fields in read-only mode',async()=>{
  const dto={...document(),status:'publish',publishedAt:'2026-10-10T00:00:00Z',publicUrl:'https://weact-new.devfor.link/?content=owned',html:nativePhoto,operations:{view:true,create:false,edit:false,delete:false}};
  const fetcher=vi.fn(async(url:string)=>{if(url.includes('admin-post'))return auth();expect(new URL(url).searchParams.get('format')).toBe('canonical');return Response.json(dto);});
  const result=await new ContentPreviewSource(origin,fetcher).preview(cookie,id,{...input,title:dto.title,html:'<p>입력된 본문에서 사진을 빼도 저장된 정본을 표시</p>'});
  expect(result).toEqual({id,resource,version,title:dto.title,html:'<figure><span data-weact-preview-photo="0">사진 미리보기</span><figcaption>구조 현장</figcaption></figure>',photos:[{attachment:91,uuid:photoUuid,assetVersion:1,sha:photoSha,index:0,alt:'구조 동물'}]});
  expect(fetcher).toHaveBeenCalledTimes(4);expect(JSON.stringify(result)).not.toMatch(/https:|src=|href=|nonce/);
 });
 it('allows edited alt and caption only on the currently saved photo identity',async()=>{
  const dto={...document(),html:nativePhoto},wire=prepareForEditor(nativePhoto,{resource,id}).html.replace('alt="구조 동물"','alt="바뀐 설명"').replace('구조 현장','바뀐 캡션');
  const fetcher=vi.fn(async(url:string)=>url.includes('admin-post')?auth():Response.json(dto));
  const result=await new ContentPreviewSource(origin,fetcher).preview(cookie,id,{...input,html:wire});
  expect(result.photos).toEqual([{attachment:91,uuid:photoUuid,assetVersion:1,sha:photoSha,index:0,alt:'바뀐 설명'}]);expect(result.html).toContain('<figcaption>바뀐 캡션</figcaption>');
 });
 it('preserves number-like strings, booleans and stable reordered source keys',async()=>{
  let reads=0;const dto={...document(),title:'원문 1e0 -0 1.0',html:'<p>원문 1e0 -0 1.0</p>'};
  const fetcher=vi.fn(async(url:string)=>url.includes('admin-post')?auth():Response.json(++reads===1?dto:Object.fromEntries(Object.entries(dto).reverse())));
  expect(await new ContentPreviewSource(origin,fetcher).preview(cookie,id,input)).toEqual({id,...input});
 });
 it('removes its abort observers after each operation with a reused external signal',async()=>{
  const external=new AbortController(),add=vi.spyOn(AbortSignal.prototype,'addEventListener'),remove=vi.spyOn(AbortSignal.prototype,'removeEventListener');
  try{
   const source=new ContentPreviewSource(origin,vi.fn(async(url:string)=>url.includes('admin-post')?auth():Response.json(document())));
   await source.preview(cookie,id,input,external.signal);await source.preview(cookie,id,input,external.signal);
   const observers=add.mock.calls.map((call,index)=>({call,signal:add.mock.contexts[index]})).filter(({call})=>call[0]==='abort');
   expect(observers.length).toBeGreaterThan(0);
   for(const {call,signal}of observers)expect(remove.mock.calls.some((removed,index)=>removed[0]==='abort'&&removed[1]===call[1]&&remove.mock.contexts[index]===signal)).toBe(true);
   expect(external.signal.aborted).toBe(false);
  }finally{add.mockRestore();remove.mockRestore();}
 });
});
