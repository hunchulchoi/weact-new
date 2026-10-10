// @vitest-environment node
import {describe,it,expect,vi,afterEach} from 'vitest';
import * as accountRoute from '@/app/api/cms/client-accounts/route';
import * as permissionRoute from '@/app/api/cms/client-permissions/route';
const mocks=vi.hoisted(()=>({accounts:vi.fn(),permissions:vi.fn()}));
vi.mock('@/server/client-accounts-source',()=>({ClientAccountsSource:class{load=mocks.accounts;}}));
vi.mock('@/server/client-permissions-source',()=>({ClientPermissionsSource:class{load=mocks.permissions;}}));
vi.mock('@/server/config',()=>({loadConfig:()=>({sourceOrigin:'https://weact-new.devfor.link'})}));
import {CmsSourceError} from '@/server/wordpress-source';
const cookie='wordpress_logged_in_'+'a'.repeat(32)+'=signed';
afterEach(()=>{vi.clearAllMocks();});
describe('read-only private client management routes',()=>{
 it.each([['client-accounts',accountRoute,mocks.accounts],['client-permissions',permissionRoute,mocks.permissions]] as const)('forwards only canonical cookie and current abort signal to %s',async(path,route,read)=>{
  read.mockResolvedValueOnce({canEdit:false,clients:[]});const req=new Request('https://weact-new.devfor.link/api/cms/'+path,{headers:{Cookie:'analytics=private; '+cookie}}),r=await route.GET(req);
  expect(r.status).toBe(200);expect(read).toHaveBeenCalledWith(cookie,req.signal);expect(r.headers.get('Cache-Control')).toBe('private, no-store');expect(r.headers.get('Vary')).toBe('Cookie');expect(r.headers.get('X-Content-Type-Options')).toBe('nosniff');expect(r.headers.get('Set-Cookie')).toBeNull();expect(await r.json()).toEqual({canEdit:false,clients:[]});
 });
 it.each(['POST','PUT','PATCH','DELETE','HEAD','OPTIONS'] as const)('rejects %s without any source work',async method=>{
  for(const [path,route]of [['client-accounts',accountRoute],['client-permissions',permissionRoute]]as const){const r=await route[method](new Request('https://weact-new.devfor.link/api/cms/'+path,{method}));expect(r.status).toBe(405);expect(r.headers.get('Allow')).toBe('GET');if(method==='HEAD')expect(await r.text()).toBe('');}
  expect(mocks.accounts).not.toHaveBeenCalled();expect(mocks.permissions).not.toHaveBeenCalled();
 });
 it.each(['','?userId=2','?role=administrator','?mode=accounts','/','#secret'])('checks route/query and identity %s before private reads',async suffix=>{
  const headers=new Headers();if(suffix)headers.set('Cookie',cookie);const r=await accountRoute.GET(new Request('https://weact-new.devfor.link/api/cms/client-accounts'+suffix,{headers}));expect(r.status).toBe(suffix?400:401);expect(mocks.accounts).not.toHaveBeenCalled();
 });
 it.each([401,403,409,503])('returns fixed safe error %i with no former data',async status=>{
  const code=status===401?'AUTH_REQUIRED':status===403?'FORBIDDEN':status===409?'CONFLICT':'SOURCE_UNAVAILABLE';mocks.permissions.mockRejectedValueOnce(new CmsSourceError(code,status));const r=await permissionRoute.GET(new Request('https://weact-new.devfor.link/api/cms/client-permissions',{headers:{Cookie:cookie}}));expect(r.status).toBe(status);expect((await r.json()).error.code).toBe(code);expect(r.headers.get('Cache-Control')).toBe('private, no-store');
 });
 it('redacts arbitrary upstream errors and refuses an already aborted request',async()=>{mocks.accounts.mockRejectedValueOnce(new Error('secret account source SQL'));const r=await accountRoute.GET(new Request('https://weact-new.devfor.link/api/cms/client-accounts',{headers:{Cookie:cookie}}));expect(r.status).toBe(503);expect(await r.text()).not.toContain('secret');const controller=new AbortController();controller.abort();const stopped=await accountRoute.GET(new Request('https://weact-new.devfor.link/api/cms/client-accounts',{headers:{Cookie:cookie},signal:controller.signal}));expect(stopped.status).toBe(503);expect(mocks.accounts).toHaveBeenCalledTimes(1);});
});
