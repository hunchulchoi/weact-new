// @vitest-environment node
import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
const {read,mutate}=vi.hoisted(()=>({read:vi.fn(),mutate:vi.fn()}));
vi.mock('../src/server/owned-cms-draft-mutation-runtime',()=>({ownedCmsDraftMutationRuntime:{read,mutate}}));
const origin='https://weact-new.devfor.link',id='f2b0c801-5708-4e0d-a242-5ac30103f760',token='a'.repeat(64);
let route:typeof import('../src/app/api/cms/owned-drafts/[id]/route');
describe('Next owned-draft item route',()=>{
 beforeEach(async()=>{vi.stubEnv('WEACT_CMS_PUBLIC_ORIGIN',origin);vi.resetModules();route=await import('../src/app/api/cms/owned-drafts/[id]/route');read.mockReset().mockResolvedValue({id,source:'next',status:'draft',resource:'stories.rescue',version:3,authorId:'private-actor',title:'구조 이야기',body:'<p>원문</p>',createdAt:'2026-10-10T01:00:00Z',updatedAt:'2026-10-10T02:00:00Z'});mutate.mockReset();});
 afterEach(()=>vi.unstubAllEnvs());
 it('routes GET directly to the private owner-checked stored draft reader',async()=>{
  const request=new Request(`${origin}/api/cms/owned-drafts/${id}?resource=stories.rescue`,{headers:{'Sec-Fetch-Site':'same-origin',Cookie:`__Host-weact-cms=${token}`}});
  const response=await route.GET(request,{params:Promise.resolve({id})});expect(response.status).toBe(200);expect(await response.json()).toEqual({draft:{id,resource:'stories.rescue',version:3,title:'구조 이야기',body:'<p>원문</p>',createdAt:'2026-10-10T01:00:00Z',updatedAt:'2026-10-10T02:00:00Z'}});expect(read).toHaveBeenCalledExactlyOnceWith(id,'stories.rescue',token);expect(mutate).not.toHaveBeenCalled();expect(response.headers.get('Cache-Control')).toBe('private, no-store');
 });
 it('keeps GET read-only and disallows methods other than GET/PUT',async()=>{expect(route.runtime).toBe('nodejs');expect(route.dynamic).toBe('force-dynamic');const response=route.HEAD();expect(response.status).toBe(405);expect(response.headers.get('Allow')).toBe('GET, PUT');});
});
