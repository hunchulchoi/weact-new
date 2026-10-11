// @vitest-environment node
import {describe,it,expect,vi,beforeEach,afterEach} from 'vitest';
import * as listRoute from '../src/app/api/cms/schedules/route';
import * as saveRoute from '../src/app/api/cms/schedules/save/route';
import {schedulePage,scheduleRecord,scheduleInput,scheduleCanonical,scheduleEnvironment} from './schedule-fixtures';
const h=vi.hoisted(()=>({list:vi.fn(),save:vi.fn()}));
vi.mock('../src/server/owned-cms-schedule-runtime',()=>({ownedCmsScheduleRuntime:{list:h.list,save:h.save}}));
function request(save=false,path=save?'/api/cms/schedules/save':'/api/cms/schedules',body:BodyInit=JSON.stringify(scheduleInput),patch:Record<string,string|undefined>={}){const headers=new Headers({Cookie:'__Host-weact-cms='+'a'.repeat(64),Origin:'http://127.0.0.1:18082','Sec-Fetch-Site':'same-origin','Content-Type':'application/json'});for(const[k,v]of Object.entries(patch))if(v!==undefined)headers.set(k,v);return new Request('http://127.0.0.1:18082'+path,{method:save?'POST':'GET',headers,...(save?{body}:{})});}
function privateResponse(response:Response){expect(response.headers.get('Cache-Control')).toBe('private, no-store');expect(response.headers.get('Vary')).toBe('Cookie');expect(response.headers.get('X-Content-Type-Options')).toBe('nosniff');expect(response.headers.get('Set-Cookie')).toBeNull();}
beforeEach(()=>{for(const[k,v]of Object.entries(scheduleEnvironment))vi.stubEnv(k,v);vi.stubEnv('WEACT_API_BASE_URL','');h.list.mockResolvedValue(schedulePage());h.save.mockResolvedValue(scheduleRecord());});
afterEach(()=>{vi.unstubAllEnvs();vi.clearAllMocks();});
describe('native schedule HTTP routes',()=>{
 it('uses the Next-owned opaque session cookie and private responses',async()=>{for(const[handler,req]of[[listRoute.GET,request()],[saveRoute.POST,request(true)]]as const){const response=await handler(req);expect(response.status).toBe(200);privateResponse(response);}expect(h.list).toHaveBeenCalledWith('a'.repeat(64));expect(h.save).toHaveBeenCalledWith('a'.repeat(64),scheduleCanonical);});
 it.each(['POST','PUT','PATCH','DELETE','HEAD','OPTIONS'] as const)('rejects list method %s before reading storage',async method=>{const response=await listRoute[method](new Request('http://127.0.0.1:18082/api/cms/schedules',{method}));expect(response.status).toBe(405);privateResponse(response);expect(h.list).not.toHaveBeenCalled();});
 it.each(['GET','PUT','PATCH','DELETE','HEAD','OPTIONS'] as const)('rejects save method %s before storage',async method=>{const response=await saveRoute[method](new Request('http://127.0.0.1:18082/api/cms/schedules/save',{method}));expect(response.status).toBe(405);privateResponse(response);expect(h.save).not.toHaveBeenCalled();});
 it('rejects missing or duplicate native cookies',async()=>{for(const cookie of ['', '__Host-weact-cms='+'a'.repeat(64)+'; __Host-weact-cms='+'b'.repeat(64)]){const response=await listRoute.GET(request(false,undefined,undefined,{Cookie:cookie}));expect(response.status).toBe(401);privateResponse(response);}expect(h.list).not.toHaveBeenCalled();});
 it('rejects cross-origin writes before authority resolution',async()=>{for(const patch of [{Origin:'https://evil.test'},{Origin:''},{'Sec-Fetch-Site':'cross-site'},{'Sec-Fetch-Site':'same-site'}])expect((await saveRoute.POST(request(true,undefined,undefined,patch))).status).toBe(403);expect(h.save).not.toHaveBeenCalled();});
 it('rejects malformed body and path aliases before repository access',async()=>{expect((await saveRoute.POST(request(true,undefined,'{}'))).status).toBe(400);expect((await listRoute.GET(request(false,'/api/cms/schedules?actor=1'))).status).toBe(400);expect(h.save).not.toHaveBeenCalled();expect(h.list).not.toHaveBeenCalled();});
});
