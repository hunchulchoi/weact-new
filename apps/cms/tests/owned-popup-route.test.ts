// @vitest-environment node
import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';

const {list,save}=vi.hoisted(()=>({list:vi.fn(),save:vi.fn()}));
vi.mock('../src/server/owned-cms-popup-runtime',()=>({ownedCmsPopupRuntime:{list,save}}));
const origin='https://weact-new.devfor.link',token='a'.repeat(64),path='/api/cms/popups';
const input={id:null,version:null,mutationId:'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',title:'팝업',message:'안내',startsAt:null,endsAt:null,buttonLabel:null,buttonUrl:null,publication:'draft'};
let collection:typeof import('../src/app/api/cms/popups/route'),mutation:typeof import('../src/app/api/cms/popups/save/route');

describe('native popup API routes',()=>{
 beforeEach(async()=>{
  vi.stubEnv('WEACT_CMS_PUBLIC_ORIGIN',origin);vi.resetModules();
  collection=await import('../src/app/api/cms/popups/route');mutation=await import('../src/app/api/cms/popups/save/route');
  list.mockReset().mockResolvedValue({items:[],operations:{view:true,create:true,edit:true,stop:true},asOf:'2026-10-11T00:00:00Z'});
  save.mockReset().mockResolvedValue({id:input.mutationId,version:1,title:input.title,message:input.message,startsAt:null,endsAt:null,buttonLabel:null,buttonUrl:null,publication:'draft',updatedAt:'2026-10-11T00:00:00Z'});
 });
 afterEach(()=>vi.unstubAllEnvs());

 it('sends GET through the native session runtime with no WordPress cookie dependency',async()=>{
  expect(collection.dynamic).toBe('force-dynamic');
  const response=await collection.GET(new Request(`${origin}${path}`,{headers:{Cookie:`__Host-weact-cms=${token}; wordpress_logged_in_legacy=untrusted`,'Sec-Fetch-Site':'same-origin'}}));
  expect(response.status).toBe(200);expect(await response.json()).toMatchObject({operations:{view:true}});
  expect(list).toHaveBeenCalledOnce();expect(list).toHaveBeenCalledWith(token);expect(save).not.toHaveBeenCalled();
  expect(response.headers.get('Cache-Control')).toBe('private, no-store');
 });

 it('sends same-origin POST through the native session runtime using the submitted UUID',async()=>{
  const response=await mutation.POST(new Request(`${origin}${path}/save`,{method:'POST',headers:{Cookie:`__Host-weact-cms=${token}`,Origin:origin,'Sec-Fetch-Site':'same-origin','Content-Type':'application/json'},body:JSON.stringify(input)}));
  expect(response.status).toBe(200);expect((await response.json()).id).toBe(input.mutationId);
  expect(save).toHaveBeenCalledOnce();expect(save).toHaveBeenCalledWith(token,input);expect(list).not.toHaveBeenCalled();
  expect(response.headers.get('Cache-Control')).toBe('private, no-store');
 });
});
