// @vitest-environment node
import {describe,it,expect,vi,afterEach} from 'vitest';
import {animalRequest} from '../src/server/animal-http';
import {GET as listGET,POST as listPOST} from '../src/app/api/cms/animals/route';
import {GET as detailGET} from '../src/app/api/cms/animals/[id]/route';
const cookie='wordpress_logged_in_'+'a'.repeat(32)+'=session',id='e1421946-9047-4c01-b648-994433365967';
const request=(path:string,method='GET',authenticated=true)=>new Request('https://weact-new.devfor.link'+path,{method,headers:authenticated?{Cookie:cookie}:{}});
afterEach(()=>{vi.unstubAllGlobals();vi.unstubAllEnvs();});
describe('animal read HTTP boundaries',()=>{
 it('rejects anonymous before source config/network with private error headers',async()=>{vi.stubEnv('WEACT_API_BASE_URL','');const fetcher=vi.fn();vi.stubGlobal('fetch',fetcher);const response=await animalRequest(request('/api/cms/animals','GET',false));expect(response.status).toBe(401);expect(response.headers.get('cache-control')).toBe('private, no-store');expect(response.headers.get('vary')).toBe('Cookie');expect(response.headers.get('x-content-type-options')).toBe('nosniff');expect(fetcher).not.toHaveBeenCalled();});
 it.each(['/api/cms/animals?offset=01','/api/cms/animals?offset=1e3','/api/cms/animals?q=a&q=b','/api/cms/animals?actor=7','/api/cms/animals?publication=publish','/api/cms/animals?publicTab=all','/api/cms/animals/wp:10','/api/cms/animals/'+id+'?q=x'])('rejects invalid read query %s',async path=>{const fetcher=vi.fn();vi.stubGlobal('fetch',fetcher);vi.stubEnv('WEACT_API_BASE_URL','https://weact-new.devfor.link');expect((await animalRequest(request(path))).status).toBe(400);expect(fetcher).not.toHaveBeenCalled();});
 it('has fixed private GET-only routes and no write forwarding',async()=>{const fetcher=vi.fn();vi.stubGlobal('fetch',fetcher);expect((await listPOST(request('/api/cms/animals','POST'))).status).toBe(405);expect(fetcher).not.toHaveBeenCalled();expect(typeof listGET).toBe('function');expect(typeof detailGET).toBe('function');});
 it('authenticates/list without Origin and passes only validated query',async()=>{vi.stubEnv('WEACT_API_BASE_URL','https://weact-new.devfor.link');vi.stubGlobal('fetch',vi.fn(async (url:string)=>Response.json(url.includes('admin-post')?{actor:{id:7,label:'운영자'},restNonce:'abc1234567',expiresAt:Date.now()+300000}:{items:[],total:0,offset:0,limit:24,hasMore:false})));const response=await listGET(request('/api/cms/animals?protection=in_care'));expect(response.status).toBe(200);expect(await response.json()).toEqual({items:[],total:0,offset:0,limit:24,hasMore:false});});
 it('maps upstream auth/permission errors safely',async()=>{vi.stubEnv('WEACT_API_BASE_URL','https://weact-new.devfor.link');vi.stubGlobal('fetch',async()=>new Response('private raw secret',{status:403}));const response=await animalRequest(request('/api/cms/animals'));expect(response.status).toBe(403);expect(await response.text()).not.toContain('private raw secret');});
});

describe('animal route fixed query and methods',()=>{
 it.each(['q[]=a','offset=1000001','q=%00','q=%0A','%71=a&q=b','protection=wrong'])('rejects invalid query %s',async query=>{
  const fetcher=vi.fn();vi.stubGlobal('fetch',fetcher);expect((await animalRequest(request('/api/cms/animals?'+query))).status).toBe(400);expect(fetcher).not.toHaveBeenCalled();
 });
 it.each(['POST','PUT','PATCH','DELETE','HEAD','OPTIONS'])('refuses %s privately before authentication',async method=>{
  const response=await animalRequest(request('/api/cms/animals',method,false));expect(response.status).toBe(405);expect(response.headers.get('allow')).toBe('GET');expect(response.headers.get('cache-control')).toBe('private, no-store');
 });
 it('reads canonical UUID detail through dedicated route without internal fields',async()=>{
  vi.stubEnv('WEACT_API_BASE_URL','https://weact-new.devfor.link');const dto={id,version:1,name:'동행',species:'dog',protection:'in_care',adoption:'available',application:'closed',publication:'draft',isPublic:false,publicTab:null,updatedAt:'2026-10-10T06:00:00.000000Z',canEdit:false,sex:'unknown',notes:Object.fromEntries(['breed','size','birthDate','rescueDate','rescueLocation','rescueProject','health','personality','care','rescueBackground'].map(k=>[k,null]))};
  vi.stubGlobal('fetch',vi.fn(async(url:string)=>Response.json(url.includes('admin-post')?{actor:{id:7,label:'운영자'},restNonce:'abc1234567',expiresAt:Date.now()+300000}:dto)));
  const response=await detailGET(request('/api/cms/animals/'+id));expect(response.status).toBe(200);expect(await response.json()).toEqual(dto);
 });
});

describe('animal read permission recheck failures',()=>{
 it('preserves late native403 with no page fallback',async()=>{
  vi.stubEnv('WEACT_API_BASE_URL','https://weact-new.devfor.link');const fetcher=vi.fn(async(url:string)=>url.includes('admin-post')?Response.json({actor:{id:7,label:'운영자'},restNonce:'abc1234567',expiresAt:Date.now()+300000}):new Response('late revoked cookie secret',{status:403}));vi.stubGlobal('fetch',fetcher);
  const response=await listGET(request('/api/cms/animals'));expect(response.status).toBe(403);expect(fetcher).toHaveBeenCalledTimes(2);expect(await response.text()).not.toContain('cookie secret');expect(response.headers.get('vary')).toBe('Cookie');
 });
 it('does not forward duplicate or unselected cookies',async()=>{
  const fetcher=vi.fn();vi.stubGlobal('fetch',fetcher);const duplicate=new Request('https://weact-new.devfor.link/api/cms/animals',{headers:{Cookie:cookie+'; '+cookie}});
  expect((await animalRequest(duplicate)).status).toBe(401);expect(fetcher).not.toHaveBeenCalled();
 });
});
