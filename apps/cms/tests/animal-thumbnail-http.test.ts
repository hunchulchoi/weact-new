// @vitest-environment node
import {afterEach,describe,expect,it,vi} from 'vitest';
import {animalThumbnailRequest} from '@/server/animal-thumbnail-http';
import * as route from '@/app/api/cms/animals/thumbnails/route';
const origin='http://localhost:18080',id='a2345678-1234-4234-8234-123456789012',cookie='wordpress_logged_in_'+'a'.repeat(32)+'=owned',owners=[{id,version:7}],dto={items:[{id,version:7,thumbnail:null}]};
const req=(query='?'+new URLSearchParams({owners:JSON.stringify(owners)}),authenticated=true,method='GET')=>new Request(origin+'/api/cms/animals/thumbnails'+query,{method,headers:authenticated?{Cookie:cookie}:{}});
const auth=()=>Response.json({actor:{id:7,label:'운영자'},restNonce:'abc1234567',expiresAt:Date.now()+60000});
afterEach(()=>{vi.useRealTimers();vi.unstubAllGlobals();vi.unstubAllEnvs();});
const privateHeaders=(response:Response)=>{expect(response.headers.get('cache-control')).toBe('private, no-store');expect(response.headers.get('vary')).toBe('Cookie');expect(response.headers.get('x-content-type-options')).toBe('nosniff');};
describe('private current-page thumbnail BFF',()=>{
 it('refuses anonymous input before configuration/query/network',async()=>{
  vi.stubEnv('WEACT_API_BASE_URL','');const fetcher=vi.fn();vi.stubGlobal('fetch',fetcher);const response=await route.GET(req('?wrong=secret',false));expect(response.status).toBe(401);privateHeaders(response);expect(fetcher).not.toHaveBeenCalled();
 });
 it.each(['POST','PUT','PATCH','DELETE','HEAD','OPTIONS'] as const)('refuses %s before authentication and fetching',async method=>{
  const fetcher=vi.fn();vi.stubGlobal('fetch',fetcher);const response=await route[method]();expect(response.status).toBe(405);privateHeaders(response);expect(response.headers.get('allow')).toBe('GET');expect(fetcher).not.toHaveBeenCalled();
 });
 it.each(['','?owners=[]','?owners={}','?owners=null','?owners[]=x','?owners=x','?owners='+encodeURIComponent(JSON.stringify(owners))+'&owners='+encodeURIComponent(JSON.stringify(owners)),'?owners='+encodeURIComponent(JSON.stringify(owners))+'&url=https://private'])('rejects invalid exact query before config/fetch',async query=>{
  vi.stubEnv('WEACT_API_BASE_URL','');const fetcher=vi.fn();vi.stubGlobal('fetch',fetcher);const response=await animalThumbnailRequest(req(query));expect(response.status).toBe(400);privateHeaders(response);expect(fetcher).not.toHaveBeenCalled();
 });
 it('returns only the ordered safe DTO with bootstrap permissions and no URLs or shared caching',async()=>{
  vi.stubEnv('WEACT_API_BASE_URL',origin);const fetcher=vi.fn(async(url:string)=>url.includes('admin-post')?auth():Response.json(dto));vi.stubGlobal('fetch',fetcher);const response=await route.GET(req());expect(response.status).toBe(200);expect(await response.json()).toEqual(dto);privateHeaders(response);expect(fetcher).toHaveBeenCalledTimes(3);expect(fetcher.mock.calls.map(([url])=>url).filter(url=>url.includes('animal-thumbnails'))).toHaveLength(1);expect(response.headers.get('etag')).toBeNull();
 });
 it.each(['%','%0','%GG','%FF','%C0%AF','%ED%A0%80','%F4%90%80%80'])('rejects malformed original percent/UTF-8 query %s before configuration or network',async encoded=>{
  vi.stubEnv('WEACT_API_BASE_URL','');const fetcher=vi.fn();vi.stubGlobal('fetch',fetcher);
  const response=await route.GET(req('?owners='+encodeURIComponent(JSON.stringify(owners))+encoded));
  expect(response.status).toBe(400);privateHeaders(response);expect(fetcher).not.toHaveBeenCalled();
 });
 it('accepts normal percent encoding, JSON escaped property names and plus whitespace',async()=>{
  vi.stubEnv('WEACT_API_BASE_URL',origin);vi.stubGlobal('fetch',vi.fn(async(url:string)=>url.includes('admin-post')?auth():Response.json(dto)));
  const json='[{"\\u0069d":"'+id+'","version":7}]';
  const response=await route.GET(req('?owners=+'+encodeURIComponent(json)+'+'));
  expect(response.status).toBe(200);expect(await response.json()).toEqual(dto);
 });
 it('forbids late revocation and hides every upstream error detail',async()=>{
  vi.stubEnv('WEACT_API_BASE_URL',origin);let calls=0;vi.stubGlobal('fetch',vi.fn(async()=>++calls===3?new Response('private SQL cookie',{status:403}):calls===2?Response.json(dto):auth()));const response=await route.GET(req());expect(response.status).toBe(403);expect(await response.text()).not.toContain('private SQL cookie');privateHeaders(response);
 });
 it.each(['batch','postauth'])('bounds initial bootstrap plus %s at five seconds and discards late bodies',async phase=>{
  vi.useFakeTimers();vi.stubEnv('WEACT_API_BASE_URL',origin);
  let calls=0;const cancelled=vi.fn();
  const fetcher=vi.fn(async(_url:string,_init:RequestInit)=>{
   const call=++calls;
   if(call===1)await new Promise<void>(resolve=>setTimeout(resolve,3000));
   if(call===(phase==='batch'?2:3)){
    await new Promise<void>(resolve=>setTimeout(resolve,3000));
    return new Response(new ReadableStream({cancel:cancelled}),{headers:{'content-type':'application/json'}});
   }
   return call===2?Response.json(dto):auth();
  });
  vi.stubGlobal('fetch',fetcher);let response:Response|undefined;
  const pending=route.GET(req()).then(result=>{response=result;});
  try{
   await vi.advanceTimersByTimeAsync(5000);
   expect(response?.status).toBe(503);privateHeaders(response!);
   expect(fetcher.mock.calls[0][1].signal?.aborted).toBe(true);
  }finally{await vi.advanceTimersByTimeAsync(10000);}
  await pending;expect(cancelled).toHaveBeenCalled();expect(fetcher).toHaveBeenCalledTimes(phase==='batch'?2:3);
 });
});
