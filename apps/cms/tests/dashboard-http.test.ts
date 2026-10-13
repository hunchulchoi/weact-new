// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
const mock = vi.hoisted(() => ({ resolve: vi.fn(), access:{resolve:vi.fn()},reader: { workspace: vi.fn(), items: vi.fn() } }));
vi.mock('../src/server/owned-cms-session-runtime', () => ({ ownedCmsSessionRuntime: { resolve: mock.resolve } }));
vi.mock('../src/server/cms-postgres-runtime', () => ({ cmsPostgresRuntime: () => ({ legacyCmsReads: mock.reader,access:mock.access }) }));
import * as route from '../src/app/api/cms/dashboard/route';
import { dashboardRequest } from '../src/server/dashboard-http';
import { CmsSessionError } from '../src/application/cms-session-resolver';
import { CmsSourceError } from '../src/server/cms-source-error';
const origin='https://weact-new.devfor.link',token='e'.repeat(64),actorId='weact:staff-17',cookie=`__Host-weact-cms=${token}`;
const session=()=>({actorId,sessionId:'eeaef62a-3931-43c0-ae41-7c7caa6a2db3',expiresAt:Date.now()+60000,identityVersion:'sha256:'+'a'.repeat(64)});
const resources=['stories.rescue','stories.animal_updates'].map(id=>({id,label:id,type:'stories',operations:{view:true}}));
const page={items:[],total:0,page:1,perPage:5,hasMore:false};
function request(path='/api/cms/dashboard',value=cookie,method='GET'){return new Request(origin+path,{method,headers:value?{Cookie:value}:{}});}
function setup(){mock.resolve.mockReset();mock.access.resolve.mockResolvedValue(null);mock.resolve.mockResolvedValue(session());mock.reader.workspace.mockResolvedValue({actor:{id:actorId,label:'담당자'},resources,writesEnabled:false});mock.reader.items.mockResolvedValue(page);}
beforeEach(setup);afterEach(()=>{vi.clearAllMocks();vi.unstubAllGlobals();});
describe('Next-only private dashboard',()=>{
 it('loads visible board summaries from PostgreSQL and leaves unmigrated animal counts empty',async()=>{
  const fetcher=vi.fn();vi.stubGlobal('fetch',fetcher);const response=await route.GET(request());expect(response.status).toBe(200);expect(response.headers.get('Cache-Control')).toBe('private, no-store');
  expect(mock.resolve).toHaveBeenCalledTimes(2);expect(mock.reader.workspace).toHaveBeenCalledOnce();expect(mock.reader.items).toHaveBeenCalledTimes(2);
  expect(mock.reader.items).toHaveBeenCalledWith(actorId,{resource:'stories.rescue',page:1,perPage:5,q:'',status:'all',sort:'modified_desc'});
  expect(await response.json()).toMatchObject({actorLabel:'담당자',animals:null,contentMode:'modified',content:[{status:'ready'},{status:'ready'}]});expect(fetcher).not.toHaveBeenCalled();
 });
 it('uses published ordering only for the published selection',async()=>{await dashboardRequest(request('/api/cms/dashboard?content=published'));expect(mock.reader.items).toHaveBeenCalledWith(actorId,expect.objectContaining({status:'publish',sort:'published_desc'}));});
 it('rejects WordPress cookies and invalid query state without reaching a data source',async()=>{
  const fetcher=vi.fn();vi.stubGlobal('fetch',fetcher);const old='wordpress_logged_in_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa=secret';
  expect((await dashboardRequest(request('/api/cms/dashboard',old))).status).toBe(401);expect((await dashboardRequest(request('/api/cms/dashboard?actor=17'))).status).toBe(400);
  expect(mock.reader.workspace).not.toHaveBeenCalled();expect(fetcher).not.toHaveBeenCalled();
 });
 it('discards buffered dashboard results if the session is revoked during the read',async()=>{
  mock.resolve.mockResolvedValueOnce(session()).mockRejectedValueOnce(new CmsSessionError('AUTH_REQUIRED'));const response=await dashboardRequest(request());
  expect(response.status).toBe(401);expect(await response.text()).not.toMatch(/담당자|stories/);
 });
 it('returns fixed unavailable errors for database failures',async()=>{
  mock.reader.workspace.mockRejectedValue(new CmsSourceError('SOURCE_UNAVAILABLE',503));const response=await dashboardRequest(request());expect(response.status).toBe(503);expect(await response.text()).not.toMatch(/SQL|table|query/);
 });
 it.each(['POST','PUT','PATCH','DELETE','HEAD','OPTIONS'] as const)('rejects %s',async method=>{const response=await route[method](request('/api/cms/dashboard',cookie,method));expect(response.status).toBe(405);expect(response.headers.get('Allow')).toBe('GET');});
});
