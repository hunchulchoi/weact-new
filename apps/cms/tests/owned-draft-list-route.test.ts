// @vitest-environment node
import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
const {list}=vi.hoisted(()=>({list:vi.fn()}));
vi.mock('../src/server/owned-cms-draft-list-runtime',()=>({ownedCmsDraftListRuntime:{list}}));
const origin='https://weact-new.devfor.link';
let route:typeof import('../src/app/api/cms/owned-drafts/route');
describe('Next owned-draft list route',()=>{
 beforeEach(async()=>{vi.stubEnv('WEACT_CMS_PUBLIC_ORIGIN',origin);vi.resetModules();route=await import('../src/app/api/cms/owned-drafts/route');list.mockReset().mockResolvedValue({items:[],hasMore:false});});
 afterEach(()=>vi.unstubAllEnvs());
 it('dispatches GET to the native bounded metadata list handler',async()=>{
  const response=await route.GET(new Request(`${origin}/api/cms/owned-drafts?limit=12`,{headers:{Origin:origin,'Sec-Fetch-Site':'same-origin',Cookie:`__Host-weact-cms=${'a'.repeat(64)}`}}));
  expect(response.status).toBe(200);expect(await response.json()).toEqual({items:[],hasMore:false});expect(list).toHaveBeenCalledExactlyOnceWith('a'.repeat(64),12);
  expect(response.headers.get('Cache-Control')).toBe('private, no-store');
 });
 it('keeps the existing POST create action and permits only GET/POST on the collection route',async()=>{
  expect(route.runtime).toBe('nodejs');expect(route.dynamic).toBe('force-dynamic');
  expect(route.HEAD().status).toBe(405);expect(route.HEAD().headers.get('Allow')).toBe('GET, POST');
 });
});
