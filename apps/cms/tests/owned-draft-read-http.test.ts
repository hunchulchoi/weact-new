import {describe,expect,it,vi} from 'vitest';
import {CmsDraftServiceError} from '../src/application/cms-draft-service';
import {CmsSessionError} from '../src/application/cms-session-resolver';
import {createOwnedCmsDraftReadHandler} from '../src/server/owned-cms-draft-read-http';

const origin='https://weact-new.devfor.link',token='a'.repeat(64),id='f2b0c801-5708-4e0d-a242-5ac30103f760';
const draft={id,source:'next',status:'draft',resource:'stories.rescue',version:3,authorId:'actor-1',title:'구조 이야기',body:'<p>개인 초안</p>',createdAt:'2026-10-10T01:00:00Z',updatedAt:'2026-10-10T02:00:00Z'};
function request(url=`${origin}/api/cms/owned-drafts/${id}?resource=stories.rescue`,headers:Record<string,string>={}){return new Request(url,{method:'GET',headers:{'Sec-Fetch-Site':'same-origin',Cookie:`__Host-weact-cms=${token}`,...headers}});}
function setup(){const read=vi.fn(async(_id:string,_resource:string,_token:string):Promise<unknown>=>draft);return {read,handle:createOwnedCmsDraftReadHandler({publicOrigin:origin,read})};}
function privacy(response:Response){expect(response.headers.get('cache-control')).toBe('private, no-store');expect(response.headers.get('vary')).toBe('Cookie');expect(response.headers.get('x-robots-tag')).toBe('noindex, nofollow, noarchive');expect(response.headers.get('x-content-type-options')).toBe('nosniff');}

describe('GET /api/cms/owned-drafts/{id}',()=>{
 it('returns the exact owner draft for a normal same-origin cookie fetch without requiring browser-forbidden Origin',async()=>{
  const {handle,read}=setup(),response=await handle(request(),id);
  expect(response.status).toBe(200);expect(await response.json()).toEqual({draft:{id,resource:'stories.rescue',version:3,title:draft.title,body:draft.body,createdAt:draft.createdAt,updatedAt:draft.updatedAt}});
  expect(read).toHaveBeenCalledExactlyOnceWith(id,'stories.rescue',token);privacy(response);
 });
 it('does not expose a missing or non-owned draft',async()=>{const {handle,read}=setup();read.mockResolvedValueOnce(null);const response=await handle(request(),id);expect(response.status).toBe(404);expect(await response.text()).not.toContain('개인 초안');privacy(response);});
 it('hides resource mismatches as missing content',async()=>{const {handle,read}=setup();read.mockResolvedValueOnce(null);const response=await handle(request(`${origin}/api/cms/owned-drafts/${id}?resource=stories.press`),id);expect(response.status).toBe(404);expect(await response.text()).not.toContain('구조 이야기');privacy(response);});
 it('rejects ambiguous paths, selectors, cross-origin requests and malformed cookies before reading',async()=>{
  const urls=[`${origin}/api/cms/owned-drafts/${id}?resource=stories.rescue&resource=stories.press`,`${origin}/api/cms/owned-drafts/wp%3A17?resource=stories.rescue`];
  for(const url of urls){const {handle,read}=setup(),response=await handle(request(url),id);expect(response.status).toBe(400);expect(read).not.toHaveBeenCalled();privacy(response);}
  const cases:Record<string,string>[]=[{Origin:'https://attacker.invalid'},{'Sec-Fetch-Site':'cross-site'},{Cookie:`__Host-weact-cms=${token}; __Host-weact-cms=${token}`},{Cookie:''}];
  for(const headers of cases){const {handle,read}=setup(),response=await handle(request(undefined,headers),id);expect([401,403]).toContain(response.status);expect(read).not.toHaveBeenCalled();privacy(response);}
 });
 it('maps auth, draft errors and unexpected failures to fixed responses',async()=>{
  const {handle,read}=setup();read.mockRejectedValueOnce(new CmsSessionError('AUTH_REQUIRED'));expect((await handle(request(),id)).status).toBe(401);
  read.mockRejectedValueOnce(new CmsDraftServiceError('FORBIDDEN'));expect((await handle(request(),id)).status).toBe(403);
  read.mockRejectedValueOnce(new Error('private database password'));const failure=await handle(request(),id);expect(failure.status).toBe(503);expect(await failure.text()).not.toContain('password');privacy(failure);
 });
 it('allows only GET',async()=>{const {handle,read}=setup(),response=await handle(new Request(`${origin}/api/cms/owned-drafts/${id}?resource=stories.rescue`,{method:'POST'}),id);expect(response.status).toBe(405);expect(response.headers.get('Allow')).toBe('GET');expect(read).not.toHaveBeenCalled();privacy(response);});
});
