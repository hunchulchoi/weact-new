// @vitest-environment node
import {afterEach,describe,expect,it,vi} from 'vitest';
import {createLinkMetadataHandler} from '../src/server/link-metadata-http';
import {createLinkThumbnailHandler} from '../src/server/link-thumbnail-http';
import {CmsSourceError,type ValidatedSourceSession} from '../src/server/wordpress-source';
import {RESOURCE_IDS} from '../src/server/source-contract';
import type {CmsConfig} from '../src/server/config';
import type {EditorDocument} from '../src/contracts/cms';
import type {LinkMetadataResult} from '../src/contracts/link-metadata';
const origin='https://weact-new.devfor.link',cookie='wordpress_logged_in_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa=user%7C1800000000%7Ctoken%7Chmac';
const version='sha256:'+'a'.repeat(64),input={resource:'stories.rescue',id:'wp:10',version,url:'https://weact.org/news'};
const session:ValidatedSourceSession={actorId:7,cookie,restNonce:'abcd123456',expiresAt:Date.now()+100000};
const config:CmsConfig={sourceOrigin:'http://wordpress',publicOrigin:origin,writesEnabled:false,prototypeEnabled:false,contentWriteScope:'cms'};
function doc(patch:Partial<EditorDocument>={}):EditorDocument{return {id:input.id,resource:input.resource,source:'wordpress',sourceId:10,publicId:'12345678-1234-4234-8234-123456789abc',version,title:'현재 글',html:'<p>본문</p>',status:'publish',category:'rescue',author:'원래 작성자',createdAt:null,publishedAt:null,modifiedAt:null,publicUrl:null,operations:{view:true,create:false,edit:true,delete:false},compatibility:{editable:true,warnings:[]},editingScope:'save-only',...patch};}
function fixture(){const authenticate=vi.fn(async()=>session),detail=vi.fn(async()=>doc()),get=vi.fn(async():Promise<LinkMetadataResult>=>({url:input.url,title:'가져온 제목',description:'가져온 설명',source:'weact.org',provider:'web' as const,videoId:null,fetchedAt:'2026-10-11T00:00:00.000Z'}));const handler=createLinkMetadataHandler({config:()=>config,sourceFactory:()=>({authenticate,detail}),service:{get}});return {handler,authenticate,detail,get};}
function req(value:unknown=input,headers:Record<string,string>={},suffix=''){return new Request(origin+'/api/cms/link-metadata'+suffix,{method:'POST',headers:{Cookie:cookie,Origin:origin,'Content-Type':'application/json',...headers},body:typeof value==='string'?value:JSON.stringify(value)});}
afterEach(()=>{vi.restoreAllMocks();vi.unstubAllEnvs();vi.unstubAllGlobals();vi.useRealTimers();});
describe('ordinary CMS metadata reads',()=>{
 it.each(RESOURCE_IDS)('allows current save-only %s while generic writes remain off',async resource=>{const f=fixture();f.detail.mockResolvedValue(doc({resource,category:resource.startsWith('stories.')&&resource!=='stories.intro'?resource.slice(8) as EditorDocument['category']:null}));const response=await f.handler(req({...input,resource}));expect(response.status).toBe(200);expect(await response.json()).toEqual(await f.get.mock.results[0]!.value);expect(f.authenticate).toHaveBeenCalledTimes(2);expect(f.detail).toHaveBeenCalledTimes(2);expect(f.get).toHaveBeenCalledWith({...input,resource,actorId:7},expect.any(AbortSignal));expect(response.headers.get('Cache-Control')).toBe('private, no-store');expect(response.headers.get('Vary')).toBe('Cookie');expect(response.headers.get('X-Content-Type-Options')).toBe('nosniff');});
 it('allows an owned draft without changing its status or saving',async()=>{const f=fixture();f.detail.mockResolvedValue(doc({status:'draft'}));expect((await f.handler(req())).status).toBe(200);expect(f.get).toHaveBeenCalledTimes(1);});
 it.each([{editingScope:undefined},{editingScope:'full'},...['private','future','trash'].map(status=>({status})),{id:'wp:11'},{resource:'stories.press'},{operations:{view:false,edit:true}},{operations:{view:true,edit:false}},{compatibility:{editable:false}}])('denies current unapproved detail %j before provider',async patch=>{const f=fixture();f.detail.mockResolvedValue({...doc(),...patch} as EditorDocument);expect((await f.handler(req())).status).toBe(403);expect(f.get).not.toHaveBeenCalled();});
 it('rejects an old version before provider',async()=>{const f=fixture();f.detail.mockResolvedValue(doc({version:'sha256:'+'b'.repeat(64)}));expect((await f.handler(req())).status).toBe(409);expect(f.get).not.toHaveBeenCalled();});
 it.each([{editingScope:undefined},{editingScope:'full'},{status:'private'},{id:'wp:11'},{resource:'stories.press'},{operations:{view:false,edit:true}},{operations:{view:true,edit:false}},{compatibility:{editable:false}},{version:'sha256:'+'b'.repeat(64)}])('cached provider result grants no final authority %j',async patch=>{const f=fixture();f.detail.mockResolvedValueOnce(doc()).mockResolvedValueOnce({...doc(),...patch} as EditorDocument);const response=await f.handler(req());expect(response.status).toBe('version' in patch?409:403);expect(f.get).toHaveBeenCalledTimes(1);expect(await response.text()).not.toContain('가져온');});
 it.each([401,403])('honors fresh signed authentication failure %i',async status=>{const f=fixture();f.authenticate.mockResolvedValueOnce(session).mockRejectedValueOnce(new CmsSourceError(status===401?'AUTH_REQUIRED':'FORBIDDEN',status));const response=await f.handler(req());expect(response.status).toBe(status);expect(f.detail).toHaveBeenCalledTimes(1);expect(await response.text()).not.toContain('가져온');});
 it('rejects changed signed actor after provider',async()=>{const f=fixture();f.authenticate.mockResolvedValueOnce(session).mockResolvedValueOnce({...session,actorId:8});expect((await f.handler(req())).status).toBe(403);expect(f.detail).toHaveBeenCalledTimes(1);});
 it('does not let a browser claim editing scope or actor',async()=>{for(const extra of [{editingScope:'save-only'},{actorId:7},{contentWriteScope:'cms'}]){const f=fixture();expect((await f.handler(req({...input,...extra}))).status).toBe(400);expect(f.authenticate).not.toHaveBeenCalled();expect(f.get).not.toHaveBeenCalled();}});
 it('preserves origin/anonymous/query/duplicate/URL SSRF guards',async()=>{for(const [request,status] of [[req(input,{Cookie:''}),401],[req(input,{Origin:'https://evil.org'}),403],[req(input,{'Sec-Fetch-Site':'cross-site'}),403],[req(input,{},'?x=1'),400],[req(JSON.stringify(input).replace('"resource":','"id":"wp:10","resource":')),400],[req({...input,url:'http://127.0.0.1/'}),400]] as const){const f=fixture();expect((await f.handler(request)).status).toBe(status);expect(f.get).not.toHaveBeenCalled();expect(f.authenticate).not.toHaveBeenCalled();}});
 it('does not open thumbnail/cache/upload handler through ordinary config',async()=>{const authenticate=vi.fn(),get=vi.fn(),upload=vi.fn();const handler=createLinkThumbnailHandler({config:()=>config,sourceFactory:()=>({authenticate,detail:vi.fn()}),images:{get},uploaderFactory:()=>({upload})});const request=new Request(origin+'/api/cms/link-thumbnail',{method:'POST',headers:req().headers,body:JSON.stringify({...input,mutationId:'12345678-1234-4234-8234-123456789abc'})});expect((await handler(request)).status).toBe(503);expect(authenticate).not.toHaveBeenCalled();expect(get).not.toHaveBeenCalled();expect(upload).not.toHaveBeenCalled();});
 it('bounds each phase even when a dependency ignores cancellation',async()=>{for(const phase of ['authenticate','detail','provider','finalAuthenticate','finalDetail'] as const){const f=fixture(),controller=new AbortController();vi.spyOn(AbortSignal,'timeout').mockImplementation(ms=>ms===15000?controller.signal:new AbortController().signal);const pending=new Promise<never>(()=>{});let entered!:()=>void;const reached=new Promise<void>(resolve=>entered=resolve);const hang=()=>{entered();return pending;};if(phase==='authenticate')f.authenticate.mockImplementation(hang);if(phase==='detail')f.detail.mockImplementation(hang);if(phase==='provider')f.get.mockImplementation(hang);if(phase==='finalAuthenticate')f.authenticate.mockResolvedValueOnce(session).mockImplementation(hang);if(phase==='finalDetail')f.detail.mockResolvedValueOnce(doc()).mockImplementation(hang);const response=f.handler(req());await reached;controller.abort();expect((await response).status).toBe(503);vi.restoreAllMocks();}});
 it('default source consumes the native declaration, cookie and nonce for both current reads',async()=>{
  for(const [key,value] of Object.entries({WEACT_API_BASE_URL:origin,WEACT_CMS_PUBLIC_ORIGIN:origin,WEACT_CMS_WRITE_ENABLED:'0',WEACT_CMS_WRITE_SCOPE:'disabled',WEACT_CMS_CONTENT_WRITE_ENABLED:'1',WEACT_CMS_CONTENT_WRITE_SCOPE:'cms'}))vi.stubEnv(key,value);
  for(const key of ['WEACT_CMS_DRAFT_PILOT_ALLOW','WEACT_CMS_DRAFT_PILOT_RUN','WEACT_CMS_PRIVATE_FIXTURE','WEACT_CMS_PRIVATE_FIXTURE_RUN'])vi.stubEnv(key,undefined);
  let declared=true;
  const fetcher=vi.fn(async(url:string,init:RequestInit)=>{
   expect(init.method).toBe('GET');expect(init.redirect).toBe('error');expect(init.cache).toBe('no-store');
   if(url.includes('admin-post.php')){expect(init.headers).toMatchObject({Cookie:cookie});return Response.json({actor:{id:7,label:'편집자'},restNonce:session.restNonce,expiresAt:Date.now()+100000});}
   expect(init.headers).toMatchObject({Cookie:cookie,'X-WP-Nonce':session.restNonce});
   if(url.endsWith('/workspace'))return Response.json({actor:{id:7,label:'편집자'},resources:[],writesEnabled:false,...(declared?{contentWriteScope:'cms'}:{})});
   expect(url).toBe(origin+'/wp-json/weact/v1/next-cms/detail?resource=stories.rescue&id=10');return Response.json(doc());
  });vi.stubGlobal('fetch',fetcher);
  const get=vi.fn(async()=>({url:input.url,title:'제목',description:null,source:'weact.org',provider:'web' as const,videoId:null,fetchedAt:'2026-10-11T00:00:00.000Z'}));
  const handler=createLinkMetadataHandler({service:{get}});
  expect((await handler(req())).status).toBe(200);expect(fetcher).toHaveBeenCalledTimes(6);expect(get).toHaveBeenCalledTimes(1);
  fetcher.mockClear();get.mockImplementation(async()=>{declared=false;return {url:input.url,title:'제목',description:null,source:'weact.org',provider:'web',videoId:null,fetchedAt:'2026-10-11T00:00:00.000Z'};});
  expect((await handler(req())).status).toBe(403);expect(fetcher).toHaveBeenCalledTimes(6);
 });
 it('shares one 15s deadline across all phases, not a new timeout per read',async()=>{
  vi.useFakeTimers();vi.spyOn(AbortSignal,'timeout').mockImplementation(ms=>{const controller=new AbortController();setTimeout(()=>controller.abort(),ms);return controller.signal;});
  const f=fixture();const delay=<T>(value:T,ms:number)=>new Promise<T>(resolve=>setTimeout(()=>resolve(value),ms));
  f.authenticate.mockImplementationOnce(()=>delay(session,2000)).mockImplementationOnce(()=>delay(session,5000));
  f.detail.mockImplementation(()=>delay(doc(),3000));f.get.mockImplementation(()=>delay({url:input.url,title:'가져온 제목',description:null,source:'weact.org',provider:'web',videoId:null,fetchedAt:'2026-10-11T00:00:00.000Z'},8000));
  const operation=f.handler(req());let completed=false;void operation.then(()=>{completed=true;});
  await vi.advanceTimersByTimeAsync(14999);expect(completed).toBe(false);await vi.advanceTimersByTimeAsync(1);
  const response=await operation;expect(response.status).toBe(503);expect(await response.text()).not.toContain('가져온');expect(f.detail).toHaveBeenCalledTimes(1);
  await vi.advanceTimersByTimeAsync(5000);expect(f.detail).toHaveBeenCalledTimes(1);
 });
 it('caller cancellation discards late provider output without final reads or retry',async()=>{
  const f=fixture(),controller=new AbortController();let release!:(value:Awaited<ReturnType<typeof f.get>>)=>void,entered!:()=>void;
  const reached=new Promise<void>(resolve=>entered=resolve);f.get.mockImplementation(()=>{entered();return new Promise(resolve=>release=resolve);});
  const request=new Request(req(),{signal:controller.signal}),operation=f.handler(request);await reached;controller.abort();
  const response=await operation;expect(response.status).toBe(503);
  release({url:input.url,title:'PRIVATE_LATE_TITLE',description:'PRIVATE_LATE_DESCRIPTION',source:'weact.org',provider:'web',videoId:null,fetchedAt:'2026-10-11T00:00:00.000Z'});await Promise.resolve();await Promise.resolve();
  expect(f.authenticate).toHaveBeenCalledTimes(1);expect(f.detail).toHaveBeenCalledTimes(1);expect(f.get).toHaveBeenCalledTimes(1);expect(await response.text()).not.toContain('PRIVATE');
 });

});
