// @vitest-environment node
import {describe,it,expect,vi,beforeEach,afterEach} from 'vitest';
import * as route from '../src/app/api/cms/dashboard/route';
import {dashboardRequest} from '../src/server/dashboard-http';
import {dashboardCookie,dashboardEnvironment,dashboardFetch} from './dashboard-fixtures';
function request(path='/api/cms/dashboard',cookie=dashboardCookie,method='GET'){return new Request('http://127.0.0.1:18082'+path,{method,headers:{Cookie:cookie}});}
function privateResponse(response:Response){expect(response.headers.get('Cache-Control')).toBe('private, no-store');expect(response.headers.get('Vary')).toBe('Cookie');expect(response.headers.get('X-Content-Type-Options')).toBe('nosniff');expect(response.headers.get('Set-Cookie')).toBeNull();}
beforeEach(()=>{for(const [k,v] of Object.entries(dashboardEnvironment))vi.stubEnv(k,v);});
afterEach(()=>{vi.unstubAllEnvs();vi.unstubAllGlobals();});
describe('private dashboard GET boundary',()=>{
 it('returns scoped aggregate via fixed native connections',async()=>{vi.stubGlobal('fetch',dashboardFetch());const response=await route.GET(request());expect(response.status).toBe(200);privateResponse(response);expect((await response.json()).donations).toEqual({status:'not_connected'});});
 it.each(['POST','PUT','PATCH','DELETE','HEAD','OPTIONS'] as const)('rejects explicit %s without config/network',async method=>{vi.stubEnv('WEACT_API_BASE_URL','');const fetcher=vi.fn();vi.stubGlobal('fetch',fetcher);const response=await route[method](request('/api/cms/dashboard',dashboardCookie,method));expect(response.status).toBe(405);expect(response.headers.get('Allow')).toBe('GET');privateResponse(response);if(method==='HEAD')expect(await response.text()).toBe('');expect(fetcher).not.toHaveBeenCalled();});
 it.each(['/api/cms/dashboard?actor=7','/api/cms/dashboard?q=','/api/cms/dashboard/','/api/cms/other','/api/cms/dashboard#fragment'])('rejects path/query rewrite %s before network',async path=>{const fetcher=vi.fn();vi.stubGlobal('fetch',fetcher);const response=await dashboardRequest(request(path));expect(response.status).toBe(400);privateResponse(response);expect(fetcher).not.toHaveBeenCalled();});
 it('rejects anonymous/duplicate signed cookies before configuration',async()=>{vi.stubEnv('WEACT_API_BASE_URL','');const fetcher=vi.fn();vi.stubGlobal('fetch',fetcher);for(const cookie of ['',dashboardCookie+'; '+dashboardCookie]){const response=await dashboardRequest(request('/api/cms/dashboard',cookie));expect(response.status).toBe(401);privateResponse(response);}expect(fetcher).not.toHaveBeenCalled();});
 it.each([401,403,503])('uses fixed private %s errors without upstream payload',async status=>{vi.stubGlobal('fetch',dashboardFetch({cms:status,animal:status}));const response=await dashboardRequest(request());expect(response.status).toBe(status);privateResponse(response);expect(await response.text()).not.toMatch(/SQL|COOKIE|NONCE|restNonce|actorId/);});
});
