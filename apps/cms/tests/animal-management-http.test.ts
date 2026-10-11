// @vitest-environment node
import {beforeEach,afterEach,describe,it,expect,vi} from 'vitest';
import * as collection from '../src/app/api/cms/animals/route';
import * as detail from '../src/app/api/cms/animals/[id]/route';
import * as history from '../src/app/api/cms/animals/[id]/history/route';
import * as name from '../src/app/api/cms/animals/[id]/name/route';
import * as state from '../src/app/api/cms/animals/[id]/state/route';

const h=vi.hoisted(()=>({list:vi.fn(),detail:vi.fn(),history:vi.fn(),saveName:vi.fn(),saveState:vi.fn()}));
vi.mock('../src/server/animal-management-runtime',()=>({animalManagementRuntime:h}));
const origin='https://weact-new.devfor.link',base='/api/cms/animals',token='a'.repeat(64),cookie='__Host-weact-cms='+token;
const id='b35ce31e-6228-5387-9984-697c51cd7293',mutationId='12345678-1234-4234-8234-123456789abc';
function req(path:string,method='GET',body?:unknown,headers:Record<string,string>={}){return new Request(origin+path,{method,headers:{Cookie:cookie,...(body===undefined?{}:{'Content-Type':'application/json',...(method==='POST'?{'Origin':origin,'Sec-Fetch-Site':'same-origin'}:{})}),...headers},...(body===undefined?{}:{body:JSON.stringify(body)})});}
function privacy(response:Response){expect(response.headers.get('Cache-Control')).toBe('private, no-store');expect(response.headers.get('Vary')).toBe('Cookie');expect(response.headers.get('X-Content-Type-Options')).toBe('nosniff');}

describe('native animal management route handlers',()=>{
 beforeEach(()=>{vi.stubEnv('NODE_ENV','test');vi.stubEnv('WEACT_API_BASE_URL','https://weact-new.devfor.link');vi.stubEnv('WEACT_CMS_PUBLIC_ORIGIN',origin);vi.stubEnv('WEACT_CMS_WRITE_ENABLED','0');vi.stubEnv('WEACT_CMS_WRITE_SCOPE','disabled');h.list.mockReset().mockResolvedValue({items:[],total:0,offset:0,limit:24,hasMore:false});h.detail.mockReset().mockResolvedValue({id});h.history.mockReset().mockResolvedValue({id,version:3,items:[]});h.saveName.mockReset().mockResolvedValue({id,version:4});h.saveState.mockReset().mockResolvedValue({id,version:4});});
 afterEach(()=>vi.unstubAllEnvs());
 it('reads list filters and details using only the native session runtime',async()=>{
  const list=await collection.GET(req(base+'?q=나무&offset=24&protection_status=in_care'));
  expect(list.status).toBe(200);privacy(list);expect(h.list).toHaveBeenCalledWith(token,{q:'나무',offset:24,protection:'in_care',adoption:'',application:'',publication:'',publicTab:''});
  const record=await detail.GET(req(base+'/'+id));expect(record.status).toBe(200);expect(h.detail).toHaveBeenCalledWith(token,id);privacy(record);
 });
 it('serves native animal management when no WordPress origin is configured',async()=>{
  vi.stubEnv('WEACT_API_BASE_URL','');
  const response=await collection.GET(req(base));
  expect(response.status).toBe(200);
  expect(h.list).toHaveBeenCalledWith(token,expect.any(Object));
 });
 it('requires Next-issued actor cookie and rejects malformed query, selectors and duplicate keys before runtime',async()=>{
  expect((await collection.GET(req(base,'GET',undefined,{Cookie:''}))).status).toBe(401);
  expect((await collection.GET(req(base+'?surprise=1'))).status).toBe(400);
  expect((await collection.GET(req(base+'?q=a&q=b'))).status).toBe(400);
  const duplicate=await name.POST(new Request(origin+base+'/'+id+'/name',{method:'POST',headers:{Cookie:cookie,Origin:origin,'Content-Type':'application/json'},body:'{"version":3,"version":4,"name":"이름","mutationId":"'+mutationId+'"}'}));
  expect(duplicate.status).toBe(400);expect(h.list).not.toHaveBeenCalled();expect(h.detail).not.toHaveBeenCalled();expect(h.saveName).not.toHaveBeenCalled();
 });
 it('serves version-bound history and requires same origin for name/state writes',async()=>{
  const result=await history.GET(req(base+'/'+id+'/history?version=3'));expect(result.status).toBe(200);expect(h.history).toHaveBeenCalledWith(token,id,3);privacy(result);
  const input={version:3,name:'새 이름',mutationId};const saved=await name.POST(req(base+'/'+id+'/name','POST',input));expect(saved.status).toBe(200);expect(h.saveName).toHaveBeenCalledWith(token,id,input);privacy(saved);
  const stateInput={version:3,axis:'adoption',value:'adopted',reason:'입양 완료',mutationId};const changed=await state.POST(req(base+'/'+id+'/state','POST',stateInput));expect(changed.status).toBe(200);expect(h.saveState).toHaveBeenCalledWith(token,id,stateInput);privacy(changed);
  expect((await state.POST(req(base+'/'+id+'/state','POST',stateInput,{'Origin':'https://other.example'}))).status).toBe(403);
 });
 it('keeps the supported methods fixed',async()=>{expect((await collection.POST(req(base,'POST',{}))).status).toBe(405);expect((await detail.DELETE(req(base+'/'+id,'DELETE'))).status).toBe(405);expect((await name.GET(req(base+'/'+id+'/name'))).status).toBe(405);expect((await state.GET(req(base+'/'+id+'/state'))).status).toBe(405);});
});
