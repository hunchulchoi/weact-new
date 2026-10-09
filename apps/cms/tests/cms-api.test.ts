// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import { GET, POST } from '../src/app/api/cms/[...path]/route';
const origin='https://weact-new.devfor.link';
const cookie=`wordpress_logged_in_${'a'.repeat(32)}=signed%7Cvalue`;
const session=()=>Response.json({actor:{id:7,label:'운영자'},restNonce:'abc1234567',expiresAt:Date.now()+300000});
const request=(path='workspace',extra:RequestInit={})=>new Request(origin+'/api/cms/'+path,{headers:{Cookie:cookie},...extra});
afterEach(()=>{vi.unstubAllGlobals();vi.unstubAllEnvs();});
describe('private API authenticated requests',()=>{
 it('returns a typed workspace without nonce or credentials and denies cross-user caching',async()=>{
  vi.stubEnv('WEACT_API_BASE_URL',origin);
  vi.stubGlobal('fetch',vi.fn().mockResolvedValueOnce(session()).mockResolvedValueOnce(Response.json({actor:{id:7,label:'운영자'},resources:[],writesEnabled:false})));
  const r=await GET(request());expect(r.status).toBe(200);expect(r.headers.get('Cache-Control')).toBe('private, no-store');expect(r.headers.get('Vary')).toBe('Cookie');
  expect(await r.json()).toEqual({actor:{id:7,label:'운영자'},resources:[],writesEnabled:false});
 });
 it('rejects invalid query/routes without querying private objects',async()=>{
  vi.stubEnv('WEACT_API_BASE_URL',origin);
  for(const path of ['workspace?actor=1','items?resource=stories.rescue&page=1&page=2','items?resource=stories.rescue&page=1e2','unknown']){
   const fetcher=vi.fn().mockImplementation(async()=>session());vi.stubGlobal('fetch',fetcher);
   const r=await GET(request(path));expect([400,404]).toContain(r.status);expect(fetcher).toHaveBeenCalledOnce();
  }
 });
 it('checks the source session on every request, immediately honoring revocation',async()=>{
  vi.stubEnv('WEACT_API_BASE_URL',origin);
  const fetcher=vi.fn().mockResolvedValueOnce(session()).mockResolvedValueOnce(Response.json({actor:{id:7,label:'운영자'},resources:[],writesEnabled:false}))
   .mockResolvedValueOnce(Response.json({code:'AUTH_REQUIRED',private:'token'},{status:401}));vi.stubGlobal('fetch',fetcher);
  expect((await GET(request())).status).toBe(200);const r=await GET(request());expect(r.status).toBe(401);expect(JSON.stringify(await r.json())).not.toContain('token');expect(fetcher).toHaveBeenCalledTimes(3);
 });
 it('keeps authenticated mutations closed and rejects cross-origin requests',async()=>{
  vi.stubEnv('WEACT_API_BASE_URL',origin);vi.stubGlobal('fetch',vi.fn().mockImplementation(async()=>session()));
  expect((await POST(request('items',{method:'POST',headers:{Cookie:cookie,Origin:origin},body:'{"actorId":1}'}))).status).toBe(503);
  expect((await POST(request('items',{method:'POST',headers:{Cookie:cookie,Origin:'https://evil.example'}}))).status).toBe(403);
 });
});
