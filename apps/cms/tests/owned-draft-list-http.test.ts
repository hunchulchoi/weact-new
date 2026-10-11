import {describe,expect,it,vi} from 'vitest';
import {CmsDraftServiceError} from '../src/application/cms-draft-service';
import {CmsSessionError} from '../src/application/cms-session-resolver';
import {createOwnedCmsDraftListHandler} from '../src/server/owned-cms-draft-list-http';

const origin='https://weact-new.devfor.link',token='a'.repeat(64),id='f2b0c801-5708-4e0d-a242-5ac30103f760';
const item={id,resource:'stories.rescue',version:4,title:'구조 기록',updatedAt:'2026-10-10T01:00:00Z',status:'published'};
function request(url=`${origin}/api/cms/owned-drafts`,headers:Record<string,string>={}){return new Request(url,{method:'GET',headers:{Origin:origin,'Sec-Fetch-Site':'same-origin',Cookie:`__Host-weact-cms=${token}`,...headers}});}
function setup(){const list=vi.fn(async()=>({items:[item],hasMore:false}));return {list,handle:createOwnedCmsDraftListHandler({publicOrigin:origin,list})};}
function privacy(response:Response){expect(response.headers.get('cache-control')).toBe('private, no-store');expect(response.headers.get('vary')).toBe('Cookie');expect(response.headers.get('x-robots-tag')).toBe('noindex, nofollow, noarchive');expect(response.headers.get('x-content-type-options')).toBe('nosniff');}

describe('GET /api/cms/owned-drafts',()=>{
 it('returns bounded metadata for the current cookie session and never serializes bodies or revisions',async()=>{
  const {handle,list}=setup(),response=await handle(request(`${origin}/api/cms/owned-drafts?limit=20`));
  expect(response.status).toBe(200);expect(await response.json()).toEqual({items:[item],hasMore:false});
  expect(list).toHaveBeenCalledExactlyOnceWith(token,20);privacy(response);
 });
 it('defaults to a hard page bound and rejects invalid selectors before repository work',async()=>{
  const {handle,list}=setup();
  const response=await handle(request());expect(response.status).toBe(200);expect(list).toHaveBeenCalledExactlyOnceWith(token,50);
  for(const query of ['?limit=0','?limit=51','?limit=1&limit=2','?resource=stories.rescue','?cursor=x']){
   const {handle:next,list:nextList}=setup(),bad=await next(request(`${origin}/api/cms/owned-drafts${query}`));expect(bad.status).toBe(400);privacy(bad);expect(nextList).not.toHaveBeenCalled();
  }
 });
 it('requires same origin and one valid opaque Next session cookie',async()=>{
  const cases:Record<string,string>[]=[{Origin:'https://attacker.invalid'},{'Sec-Fetch-Site':'cross-site'},{Origin:''},{Cookie:''},{Cookie:`__Host-weact-cms=${token}; __Host-weact-cms=${token}`}];
  for(const headers of cases){
   const {handle,list}=setup(),response=await handle(request(undefined,headers));expect([401,403]).toContain(response.status);privacy(response);expect(list).not.toHaveBeenCalled();
  }
  const {handle,list}=setup(),sameOriginFetch=new Request(`${origin}/api/cms/owned-drafts`,{headers:{'Sec-Fetch-Site':'same-origin',Cookie:`__Host-weact-cms=${token}`}});
  expect((await handle(sameOriginFetch)).status).toBe(200);expect(list).toHaveBeenCalledOnce();
 });
 it('maps auth and service errors and rejects malformed receipts without leaking details',async()=>{
  const {handle,list}=setup();list.mockRejectedValueOnce(new CmsSessionError('AUTH_REQUIRED'));
  expect((await handle(request())).status).toBe(401);
  list.mockRejectedValueOnce(new CmsDraftServiceError('FORBIDDEN'));expect((await handle(request())).status).toBe(403);
  list.mockRejectedValueOnce(new Error('database password=secret'));const failure=await handle(request());expect(failure.status).toBe(503);expect(await failure.text()).not.toContain('secret');privacy(failure);
  list.mockResolvedValueOnce({items:[{...item,body:'private'}],hasMore:false} as never);expect((await handle(request())).status).toBe(503);
 });
 it('rejects methods other than GET with an explicit Allow header',async()=>{
  const {handle,list}=setup(),response=await handle(new Request(`${origin}/api/cms/owned-drafts`,{method:'POST'}));
  expect(response.status).toBe(405);expect(response.headers.get('allow')).toBe('GET');privacy(response);expect(list).not.toHaveBeenCalled();
 });
});
