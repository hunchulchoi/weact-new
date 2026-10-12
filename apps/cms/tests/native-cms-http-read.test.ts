// @vitest-environment node
import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
const mock=vi.hoisted(()=>({
 resolve:vi.fn(),
 reader:{workspace:vi.fn(),items:vi.fn(),detail:vi.fn()},writer:{save:vi.fn()},
}));
vi.mock('../src/server/owned-cms-session-runtime',()=>({ownedCmsSessionRuntime:{resolve:mock.resolve}}));
vi.mock('../src/server/cms-postgres-runtime',()=>({cmsPostgresRuntime:()=>({legacyCmsReads:mock.reader,legacyCmsWrites:mock.writer})}));
import {cmsRequest} from '../src/server/cms-http';

const origin='https://weact-new.devfor.link',token='e'.repeat(64),uuid='c1f25310-f478-4e61-9bc7-e3b120f153fd',actorId='weact:staff-17';
const cookie=`__Host-weact-cms=${token}`;
const request=(path:string,cookieValue=cookie)=>new Request(origin+path,{headers:{Cookie:cookieValue}});
const fetcher=vi.fn(async()=>{throw new Error('WordPress transport must not be called');});
beforeEach(()=>vi.stubGlobal('fetch',fetcher));
afterEach(()=>{vi.unstubAllEnvs();vi.unstubAllGlobals();vi.restoreAllMocks();vi.clearAllMocks();});

describe('Next session legacy CMS reads',()=>{
 it('authenticates workspace with only the PostgreSQL session and resource grants',async()=>{
  mock.resolve.mockResolvedValue({actorId,sessionId:'eeaef62a-3931-43c0-ae41-7c7caa6a2db3',expiresAt:Date.now()+60_000,identityVersion:'sha256:'+'a'.repeat(64)});
  mock.reader.workspace.mockResolvedValue({actor:{id:actorId,label:actorId},resources:[],writesEnabled:false});
  const response=await cmsRequest(request('/api/cms/workspace'));expect(response.status).toBe(200);expect(mock.resolve).toHaveBeenCalledExactlyOnceWith(token);expect(mock.reader.workspace).toHaveBeenCalledExactlyOnceWith(actorId);
  expect(await response.json()).toMatchObject({writesEnabled:false});expect(response.headers.get('cache-control')).toBe('private, no-store');
 });
 it('routes list and detail IDs through the imported catalog without invoking WordPress transport',async()=>{
  mock.resolve.mockResolvedValue({actorId,sessionId:'eeaef62a-3931-43c0-ae41-7c7caa6a2db3',expiresAt:Date.now()+60_000,identityVersion:'sha256:'+'a'.repeat(64)});
  const page={items:[],total:0,page:2,perPage:20,hasMore:false};mock.reader.items.mockResolvedValue(page);mock.reader.detail.mockResolvedValue({id:'legacy:'+uuid});
  const list=await cmsRequest(request('/api/cms/items?resource=stories.rescue&page=2&perPage=20&q=field&status=all&sort=modified_desc'));expect(list.status).toBe(200);expect(await list.json()).toEqual(page);
  expect(mock.reader.items).toHaveBeenCalledExactlyOnceWith(actorId,{resource:'stories.rescue',page:2,perPage:20,q:'field',status:'all',sort:'modified_desc'});
  const detail=await cmsRequest(request('/api/cms/detail?resource=stories.rescue&id=legacy%3A'+uuid));expect(detail.status).toBe(200);expect(mock.reader.detail).toHaveBeenCalledExactlyOnceWith(actorId,'stories.rescue','legacy:'+uuid);
  expect(fetcher).not.toHaveBeenCalled();
 });
 it('does not accept WordPress cookies or reach the old source for the CMS read paths',async()=>{
  const wp='wordpress_logged_in_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa=user%7C1800000000%7Ctoken%7Chmac';
  const response=await cmsRequest(request('/api/cms/items?resource=stories.rescue',wp));expect(response.status).toBe(401);expect(mock.resolve).not.toHaveBeenCalled();expect(mock.reader.items).not.toHaveBeenCalled();expect(fetcher).not.toHaveBeenCalled();
 });
 it('preserves fixed denial/unavailable errors from PostgreSQL access checks',async()=>{
  mock.resolve.mockResolvedValue({actorId,sessionId:'eeaef62a-3931-43c0-ae41-7c7caa6a2db3',expiresAt:Date.now()+60_000,identityVersion:'sha256:'+'a'.repeat(64)});
  mock.reader.items.mockRejectedValue(new Error('restricted source row'));
  const response=await cmsRequest(request('/api/cms/items?resource=stories.rescue'));expect(response.status).toBe(503);expect(await response.text()).not.toContain('restricted source row');
 });
 it('retires the legacy generic save endpoint after session validation without calling PostgreSQL writes',async()=>{
  const session={actorId,sessionId:'eeaef62a-3931-43c0-ae41-7c7caa6a2db3',expiresAt:Date.now()+60_000,identityVersion:'sha256:'+'a'.repeat(64)};
  mock.resolve.mockResolvedValue(session);const body={id:'legacy:'+uuid,resource:'stories.rescue',version:'sha256:'+'b'.repeat(64),title:'수정',html:'<p>수정</p>',category:'rescue',intent:'save',mutationId:'d1f25310-f478-4e61-9bc7-e3b120f153fd'};
  const req=new Request(origin+'/api/cms/save',{method:'POST',headers:{Cookie:cookie,Origin:origin,'Content-Type':'application/json'},body:JSON.stringify(body)});
  const response=await cmsRequest(req,true);
  expect(response.status).toBe(410);expect(await response.json()).toEqual({error:{code:'LEGACY_EDITOR_RETIRED'}});expect(mock.resolve).toHaveBeenCalledExactlyOnceWith(token);expect(mock.writer.save).not.toHaveBeenCalled();expect(fetcher).not.toHaveBeenCalled();
 });
 it('rejects cross-origin or unsupported legacy mutations without reaching PostgreSQL writes',async()=>{
  const body=JSON.stringify({});
  const forged=new Request(origin+'/api/cms/save',{method:'POST',headers:{Cookie:cookie,Origin:'https://attacker.invalid','Content-Type':'application/json'},body});
  expect((await cmsRequest(forged,true)).status).toBe(410);
  const retired=new Request(origin+'/api/cms/publish',{method:'POST',headers:{Cookie:cookie,Origin:origin,'Content-Type':'application/json'},body});
  expect((await cmsRequest(retired,true)).status).toBe(410);expect(mock.writer.save).not.toHaveBeenCalled();expect(mock.resolve).toHaveBeenCalledExactlyOnceWith(token);
 });
});
it('defaults the CMS activity list to publication order while preserving explicit operating order',async()=>{mock.resolve.mockResolvedValue({actorId});mock.reader.items.mockResolvedValue({items:[]});expect((await cmsRequest(request('/api/cms/items?resource=stories.rescue'))).status).toBe(200);expect(mock.reader.items).toHaveBeenLastCalledWith(actorId,expect.objectContaining({sort:'published_desc'}));await cmsRequest(request('/api/cms/items?resource=stories.rescue&sort=modified_desc'));expect(mock.reader.items).toHaveBeenLastCalledWith(actorId,expect.objectContaining({sort:'modified_desc'}));});
