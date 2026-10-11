// @vitest-environment node
import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
const {publish,revoke}=vi.hoisted(()=>({publish:vi.fn(),revoke:vi.fn()}));
vi.mock('../src/server/owned-cms-publication-runtime',()=>({ownedCmsPublicationRuntime:{publish,revoke}}));

const origin='https://weact-new.devfor.link',id='f2b0c801-5708-4e0d-a242-5ac30103f760',token='a'.repeat(64);
const body=JSON.stringify({resource:'stories.rescue',version:4});
let route:typeof import('../src/app/api/cms/owned-drafts/[id]/publish/route');
function request(method:'POST'|'DELETE'){
 return new Request(`${origin}/api/cms/owned-drafts/${id}/publish`,{method,headers:{Origin:origin,'Sec-Fetch-Site':'same-origin','Content-Type':'application/json',Cookie:`__Host-weact-cms=${token}`},body});
}
describe('Next owned-draft publish route',()=>{
 beforeEach(async()=>{
  vi.stubEnv('WEACT_CMS_PUBLIC_ORIGIN',origin);vi.resetModules();
  route=await import('../src/app/api/cms/owned-drafts/[id]/publish/route');
  publish.mockReset().mockResolvedValue({contentId:id,version:'sha256:'+'b'.repeat(64),status:'published'});
  revoke.mockReset().mockResolvedValue({contentId:id,status:'revoked'});
 });
 afterEach(()=>vi.unstubAllEnvs());
 it('dispatches POST and DELETE to their service actions without WordPress routes',async()=>{
  const post=await route.POST(request('POST'),{params:Promise.resolve({id})});
  expect(post.status).toBe(200);expect(await post.json()).toMatchObject({contentId:id,status:'published'});expect(publish).toHaveBeenCalledOnce();
  const deleted=await route.DELETE(request('DELETE'),{params:Promise.resolve({id})});
  expect(deleted.status).toBe(200);expect(await deleted.json()).toEqual({contentId:id,status:'revoked'});expect(revoke).toHaveBeenCalledOnce();
 });
 it('declares the Node runtime and rejects unsupported methods privately',async()=>{
  expect(route.runtime).toBe('nodejs');expect(route.dynamic).toBe('force-dynamic');
  const response=route.GET();expect(response.status).toBe(405);expect(response.headers.get('Allow')).toBe('POST, DELETE');expect(response.headers.get('Cache-Control')).toBe('private, no-store');
 });
});
