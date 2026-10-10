// @vitest-environment node
import {afterEach,describe,expect,it,vi} from 'vitest';
import {ClientPermissionsSource} from '../src/server/client-permissions-source';
import {ClientManagementHttp} from '../src/server/client-management-http';
import {CLIENT_PERMISSION_RESOURCES,clientPermissionResourceType,clientPermissionIsPage} from '../src/contracts/client-permissions';
const origin='https://weact-new.devfor.link',cookie='wordpress_logged_in_'+'a'.repeat(32)+'=synthetic%7Cvalue';
const bootstrap=()=>({actor:{id:7,label:'개발자'},restNonce:'abc1234567',expiresAt:Date.now()+300000});
function page(){const resources=CLIENT_PERMISSION_RESOURCES.map(id=>{const type=clientPermissionResourceType(id);return {id,label:'안내',type,operations:{view:'unset',create:clientPermissionIsPage(id)?'na':'unset',edit:'unset',delete:clientPermissionIsPage(id)?'na':'unset'}};});return{actor:{id:7,label:'개발자'},version:'sha256:'+'a'.repeat(64),canEdit:false,resources,clients:[{id:11,label:'관리자',disabled:false,resources:resources.map(({id,operations})=>({id,operations})),accounts:{create:false,delete:false}}]};}
const reply=(v:unknown,status=200)=>Response.json(v,{status});
function transport(overrides?: (n:number,url:string)=>Response|undefined){let count=0;return vi.fn(async(url:string,_init:RequestInit)=>overrides?.(++count,url)??reply(url.includes('/wp-admin/')?bootstrap():page()));}
afterEach(()=>{vi.restoreAllMocks();vi.unstubAllEnvs();vi.useRealTimers();});
describe('developer-only native permission source',()=>{
 it('uses only fixed permission-mode bootstrap and twice-verified current native snapshot',async()=>{
  const fetcher=transport();const result=await new ClientPermissionsSource(origin,fetcher).load('analytics=private; '+cookie);
  expect(result).toEqual(page());expect(result.resources.map(r=>r.id)).toEqual(CLIENT_PERMISSION_RESOURCES);expect(result.resources).toHaveLength(12);expect(fetcher).toHaveBeenCalledTimes(4);
  expect(fetcher.mock.calls.map(([url])=>url)).toEqual([origin+'/wp-admin/admin-post.php?action=weact_cms_client_management_session&mode=permissions',origin+'/wp-json/weact/v1/next-cms/client-management?mode=permissions',origin+'/wp-json/weact/v1/next-cms/client-management?mode=permissions',origin+'/wp-admin/admin-post.php?action=weact_cms_client_management_session&mode=permissions']);
  for(const [,init]of fetcher.mock.calls){expect(init).toMatchObject({method:'GET',cache:'no-store',redirect:'error',headers:{Cookie:cookie}});expect(init.signal).toBeInstanceOf(AbortSignal);}
  expect(JSON.stringify(result)).not.toMatch(/synthetic|abc1234567|nonce|caps|login|email/);expect(result.canEdit).toBe(false);
 });
 it.each(['adopt','popups','schedules'])('retains native full CRUD receipt and fails late changed flags for %s',id=>{
  const fetcher=transport(n=>{if(n!==3)return;const p=page(),r=p.clients[0]!.resources.find(r=>r.id===id)!;r.operations={...r.operations,create:'allow'};return reply(p);});
  return expect(new ClientPermissionsSource(origin,fetcher).load(cookie)).rejects.toMatchObject({code:'CONFLICT',status:409});
 });
 it('does not infer developer permissions from role/capability names or local write gate',async()=>{
  const fetcher=transport(n=>n===1?reply({code:'FORBIDDEN',role:'administrator',manage_options:true},403):undefined);
  await expect(new ClientPermissionsSource(origin,fetcher).load(cookie)).rejects.toMatchObject({code:'FORBIDDEN',status:403});expect(fetcher).toHaveBeenCalledOnce();
 });
 it('requires one canonical existing cookie before network access',async()=>{const f=vi.fn();for(const header of [null,'',cookie+'; '+cookie,cookie+'\r\nX:A'])await expect(new ClientPermissionsSource(origin,f).load(header)).rejects.toMatchObject({code:'AUTH_REQUIRED',status:401});expect(f).not.toHaveBeenCalled();});
 it.each([2,3,4])('discards all earlier matrices when authorization revoked at call%i',async step=>{
  for(const status of [401,403]){const fetcher=transport(n=>n===step?reply({private:'SECRET'},status):undefined);await expect(new ClientPermissionsSource(origin,fetcher).load(cookie)).rejects.toMatchObject({code:status===401?'AUTH_REQUIRED':'FORBIDDEN',status});expect(fetcher).toHaveBeenCalledTimes(step);}
 });
 it.each(['version','clients','actorLabel','catalog'])('fails current snapshot drift %s',async kind=>{
  const fetcher=transport(n=>{if(n!==3)return;const p=page();if(kind==='version')p.version='sha256:'+'b'.repeat(64);if(kind==='clients')p.clients[0]!.disabled=true;if(kind==='actorLabel')p.actor.label='변경';if(kind==='catalog')p.resources[0]!.label='변경';return reply(p);});
  await expect(new ClientPermissionsSource(origin,fetcher).load(cookie)).rejects.toMatchObject({code:'CONFLICT',status:409});
 });
 it.each(['id','label','expiry','nonce'])('rejects invalid final auth receipt %s',async kind=>{
  const f=transport(n=>{if(n!==4)return;const v=bootstrap();if(kind==='id')v.actor.id=8;if(kind==='label')v.actor.label='변경';if(kind==='expiry')v.expiresAt=1;if(kind==='nonce')v.restNonce='bad';return reply(v);});
  await expect(new ClientPermissionsSource(origin,f).load(cookie)).rejects.toMatchObject({code:'SOURCE_UNAVAILABLE',status:503});
 });
 it.each([204,301,500])('rejects unexpected HTTP%i without exposing upstream body',async status=>{
  const f=transport(n=>n===2?new Response(null,{status}):undefined);await expect(new ClientPermissionsSource(origin,f).load(cookie)).rejects.toMatchObject({code:'SOURCE_UNAVAILABLE',status:503});
 });
 it.each(['redirect','length','mime','duplicates','invalidUTF8','oversize'])('rejects invalid transport%s with safe503',async kind=>{
  const f=transport(n=>{if(n!==2)return;let r:Response;if(kind==='invalidUTF8')r=new Response(new Uint8Array([255]),{headers:{'Content-Type':'application/json'}});else if(kind==='oversize')r=new Response('x'.repeat(4*1024*1024+1),{headers:{'Content-Type':'application/json'}});else if(kind==='duplicates'){const raw=JSON.stringify(page());r=new Response('{"canEdit":true,'+raw.slice(1),{headers:{'Content-Type':'application/json'}});}else r=reply(page());if(kind==='redirect')Object.defineProperty(r,'redirected',{value:true});if(kind==='length')r.headers.set('Content-Length','1');if(kind==='mime')r.headers.set('Content-Type','text/html');return r;});
  await expect(new ClientPermissionsSource(origin,f).load(cookie)).rejects.toMatchObject({code:'SOURCE_UNAVAILABLE',status:503,message:expect.not.stringContaining('SECRET')});
 });
 it('bounds all four reads under one5second deadline even if fetch ignores abort',async()=>{
  vi.useFakeTimers();const f=transport(n=>n===1?undefined:undefined);const real=async(url:string,init:RequestInit)=>{await new Promise(r=>setTimeout(r,1500));return f(url,init);};
  const result=new ClientPermissionsSource(origin,real).load(cookie);const denied=expect(result).rejects.toMatchObject({code:'SOURCE_UNAVAILABLE',status:503});void denied.catch(()=>{});
  await vi.advanceTimersByTimeAsync(5000);await denied;expect(f).toHaveBeenCalledTimes(3);expect(vi.getTimerCount()).toBe(1);await vi.advanceTimersByTimeAsync(1000);expect(f).toHaveBeenCalledTimes(4);
 });
 it('cancels late ignored-abort response without acquiring its reader',async()=>{
  vi.useFakeTimers();let resolve!:(v:Response)=>void;const f=vi.fn(()=>new Promise<Response>(done=>{resolve=done;}));const result=new ClientPermissionsSource(origin,f).load(cookie);const denied=expect(result).rejects.toMatchObject({code:'SOURCE_UNAVAILABLE',status:503});
  await vi.advanceTimersByTimeAsync(5000);await denied;const cancel=vi.fn(()=>new Promise<void>(()=>{})),getReader=vi.fn();resolve({body:{cancel,getReader}} as unknown as Response);await Promise.resolve();await Promise.resolve();expect(cancel).toHaveBeenCalledOnce();expect(getReader).not.toHaveBeenCalled();
 });
 it('treats object key order as equivalent while preserving ordered arrays',async()=>{
  const f=transport(n=>n===3?reply(Object.fromEntries(Object.entries(page()).reverse())):undefined);
  await expect(new ClientPermissionsSource(origin,f).load(cookie)).resolves.toEqual(page());
 });
 it('cleans a pending read exactly once on deadline despite ignored read/cancel',async()=>{
  vi.useFakeTimers();const read=vi.fn(()=>new Promise<ReadableStreamReadResult<Uint8Array>>(()=>{})),cancel=vi.fn(()=>new Promise<void>(()=>{})),releaseLock=vi.fn(()=>{throw new Error('PRIVATE_RELEASE');});
  const f=transport(n=>n===2?{status:200,redirected:false,headers:new Headers({'Content-Type':'application/json'}),body:{getReader:()=>({read,cancel,releaseLock})}} as unknown as Response:undefined);
  const result=new ClientPermissionsSource(origin,f).load(cookie),denied=expect(result).rejects.toMatchObject({code:'SOURCE_UNAVAILABLE',status:503});
  await vi.advanceTimersByTimeAsync(5000);await denied;expect(cancel).toHaveBeenCalledOnce();expect(releaseLock).toHaveBeenCalledOnce();expect(f).toHaveBeenCalledTimes(2);
 });
 it('shared transport rejects unknown mode before contacting native',async()=>{
  const f=vi.fn();await expect(new ClientManagementHttp(origin,f).read('owner' as 'permissions',cookie,v=>v as {actor:{id:number;label:string}})).rejects.toMatchObject({code:'INVALID_REQUEST',status:400});expect(f).not.toHaveBeenCalled();
 });
 it('supports a separately trusted accounts decoder with fixed accounts-mode paths',async()=>{
  const value={actor:{id:7,label:'개발자'},version:'sha256:'+'a'.repeat(64),canEdit:false,delegation:{create:false,delete:false},clients:[]};
  const f=vi.fn(async(url:string,_init:RequestInit)=>reply(url.includes('/wp-admin/')?bootstrap():value));
  await expect(new ClientManagementHttp(origin,f).read('accounts',cookie,v=>v as typeof value)).resolves.toEqual(value);
  expect(f.mock.calls).toHaveLength(4);for(const [url]of f.mock.calls)expect(url).toMatch(/mode=accounts$/);
 });
 it('fails full raw snapshot drift even if a trusted decoder projects fewer fields',async()=>{
  let calls=0;const f=vi.fn(async(url:string,_init:RequestInit)=>reply(url.includes('/wp-admin/')?bootstrap():{actor:{id:7,label:'개발자'},extra:++calls}));
  await expect(new ClientManagementHttp(origin,f).read('accounts',cookie,v=>(v as {actor:{id:number;label:string}}))).rejects.toMatchObject({code:'CONFLICT',status:409});
 });
 it('aborts on caller cancellation and makes no network request if already cancelled',async()=>{
  const controller=new AbortController();controller.abort();const f=vi.fn();await expect(new ClientPermissionsSource(origin,f).load(cookie,controller.signal)).rejects.toMatchObject({code:'SOURCE_UNAVAILABLE',status:503});expect(f).not.toHaveBeenCalled();
 });
});
