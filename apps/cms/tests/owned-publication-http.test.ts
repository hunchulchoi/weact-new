import {describe,expect,it,vi} from 'vitest';
import {CmsPublicationServiceError} from '../src/application/owned-cms-publication-service';
import {CmsSessionError} from '../src/application/cms-session-resolver';
import {createOwnedCmsPublicationHandler,OWNED_CMS_PUBLICATION_COOKIE} from '../src/server/owned-cms-publication-http';

const id='f2b0c801-5708-4e0d-a242-5ac30103f760',token='a'.repeat(64),origin='https://weact-new.devfor.link';
const payload=JSON.stringify({resource:'stories.rescue',version:4});
function request(method:'POST'|'DELETE'='POST',patch:RequestInit={},url=`${origin}/api/cms/owned-drafts/${id}/publish`){
 return new Request(url,{method,headers:{Origin:origin,'Sec-Fetch-Site':'same-origin','Content-Type':'application/json',Cookie:`${OWNED_CMS_PUBLICATION_COOKIE}=${token}`},body:payload,...patch});
}
function setup(){
 const publish=vi.fn(async()=>({contentId:id,version:'sha256:'+'b'.repeat(64),status:'published'} as const));
 const revoke=vi.fn(async()=>({contentId:id,status:'revoked'} as const));
 return {publish,revoke,handle:createOwnedCmsPublicationHandler({publicOrigin:origin,publish,revoke})};
}

describe('owned Next CMS publication HTTP endpoint',()=>{
 it('publishes only the exact UUID/resource/version from the opaque cookie and keeps response private',async()=>{
  const {handle,publish}=setup(),response=await handle(request(),id,'publish');
  expect(response.status).toBe(200);expect(await response.json()).toEqual({contentId:id,version:'sha256:'+'b'.repeat(64),status:'published'});
  expect(publish).toHaveBeenCalledExactlyOnceWith(token,{id,resource:'stories.rescue',version:4});
  expect(response.headers.get('cache-control')).toBe('private, no-store');expect(response.headers.get('vary')).toBe('Cookie');
  expect(response.headers.get('x-robots-tag')).toBe('noindex, nofollow, noarchive');expect(response.headers.get('x-content-type-options')).toBe('nosniff');
 });

 it('accepts publication requests routed through the configured HTTPS reverse proxy',async()=>{
  const {handle,publish}=setup(),headers=new Headers({Origin:origin,'Sec-Fetch-Site':'same-origin','Content-Type':'application/json',Cookie:`${OWNED_CMS_PUBLICATION_COOKIE}=${token}`,'X-Forwarded-Host':'weact-new.devfor.link','X-Forwarded-Proto':'https'});
  const response=await handle(new Request(`http://weact-cms:3000/api/cms/owned-drafts/${id}/publish`,{method:'POST',headers,body:payload}),id,'publish');
  expect(response.status).toBe(200);expect(publish).toHaveBeenCalledTimes(1);
 });

 it('revokes through DELETE with the same current-session and version contract',async()=>{
  const {handle,revoke}=setup(),response=await handle(request('DELETE'),id,'revoke');
  expect(response.status).toBe(200);expect(await response.json()).toEqual({contentId:id,status:'revoked'});
  expect(revoke).toHaveBeenCalledExactlyOnceWith(token,{id,resource:'stories.rescue',version:4});
  expect(response.headers.get('cache-control')).toBe('private, no-store');
 });

 it('rejects absent, duplicated, or malformed session cookies before service calls',async()=>{
  for(const cookie of [null,`${OWNED_CMS_PUBLICATION_COOKIE}=${token}; ${OWNED_CMS_PUBLICATION_COOKIE}=${token}`,`${OWNED_CMS_PUBLICATION_COOKIE}=wp%3A42`]){
   const {handle,publish,revoke}=setup(),headers=new Headers({Origin:origin,'Sec-Fetch-Site':'same-origin','Content-Type':'application/json'});if(cookie)headers.set('Cookie',cookie);
   const response=await handle(new Request(`${origin}/api/cms/owned-drafts/${id}/publish`,{method:'POST',headers,body:payload}),id,'publish');
   expect(response.status).toBe(401);expect(response.headers.get('cache-control')).toBe('private, no-store');expect(publish).not.toHaveBeenCalled();expect(revoke).not.toHaveBeenCalled();
  }
 });

 it('rejects cross-origin, cross-site, and missing Origin before reading the session',async()=>{
  for(const requestHeaders of [{Origin:'https://evil.invalid','Sec-Fetch-Site':'same-origin'},{Origin:origin,'Sec-Fetch-Site':'cross-site'},{'Sec-Fetch-Site':'same-origin'}]){
   const {handle,publish}=setup(),headers=new Headers({...requestHeaders,'Content-Type':'application/json',Cookie:`${OWNED_CMS_PUBLICATION_COOKIE}=${token}`} as Record<string,string>);
   const response=await handle(new Request(`${origin}/api/cms/owned-drafts/${id}/publish`,{method:'POST',headers,body:payload}),id,'publish');
   expect(response.status).toBe(403);expect(response.headers.get('cache-control')).toBe('private, no-store');expect(publish).not.toHaveBeenCalled();
  }
 });

 it.each([
  ['wrong content type',{'Content-Type':'text/plain'},payload],
  ['extra fields',{'Content-Type':'application/json'},' {"resource":"stories.rescue","version":4,"status":"published"}'],
  ['duplicate JSON keys',{'Content-Type':'application/json'},'{"resource":"stories.rescue","version":4,"version":4}'],
  ['invalid draft version',{'Content-Type':'application/json'},'{"resource":"stories.rescue","version":0}'],
  ['legacy resource',{'Content-Type':'application/json'},'{"resource":"wp:posts","version":4}'],
 ])('rejects %s before publication',async(_name,overrides,body)=>{
  const {handle,publish}=setup(),headers=new Headers({Origin:origin,'Sec-Fetch-Site':'same-origin',Cookie:`${OWNED_CMS_PUBLICATION_COOKIE}=${token}`,...overrides as Record<string,string>});
  const response=await handle(new Request(`${origin}/api/cms/owned-drafts/${id}/publish`,{method:'POST',headers,body:body as string}),id,'publish');
  expect(response.status).toBe(400);expect(publish).not.toHaveBeenCalled();
 });

 it('checks canonical path, UUID and query string before service calls',async()=>{
  const {handle,publish}=setup();
  expect((await handle(request(),`wp:${id}`,'publish')).status).toBe(400);
  expect((await handle(request('POST',{},`${origin}/api/cms/owned-drafts/${id}/publish?next=wp`),id,'publish')).status).toBe(400);
  expect(publish).not.toHaveBeenCalled();
 });

 it('accepts a separately configured legacy draft path without changing the owned draft route',async()=>{
  const publish=vi.fn(async()=>({contentId:id,version:'sha256:'+'b'.repeat(64),status:'published'} as const)),revoke=vi.fn(async()=>({contentId:id,status:'revoked'} as const));
  const handle=createOwnedCmsPublicationHandler({publicOrigin:origin,pathPrefix:'/api/cms/legacy-drafts',versionFormat:'legacy-cas',publish,revoke});
  const casPayload=JSON.stringify({resource:'stories.rescue',version:'sha256:'+'a'.repeat(64)});
  const casRequest=new Request(`${origin}/api/cms/legacy-drafts/${id}/publish`,{method:'POST',headers:{Origin:origin,'Sec-Fetch-Site':'same-origin','Content-Type':'application/json',Cookie:`${OWNED_CMS_PUBLICATION_COOKIE}=${token}`},body:casPayload});
  const response=await handle(casRequest,id,'publish');
  expect(response.status).toBe(200);expect(publish).toHaveBeenCalledExactlyOnceWith(token,{id,resource:'stories.rescue',version:'sha256:'+'a'.repeat(64)});
  expect((await handle(request(),id,'publish')).status).toBe(400);
  const numericRequest=new Request(`${origin}/api/cms/legacy-drafts/${id}/publish`,{method:'POST',headers:{Origin:origin,'Sec-Fetch-Site':'same-origin','Content-Type':'application/json',Cookie:`${OWNED_CMS_PUBLICATION_COOKIE}=${token}`},body:payload});
  expect((await handle(numericRequest,id,'publish')).status).toBe(400);
 });

 it('maps explicit session/service errors and hides dependency details with private headers',async()=>{
  const {handle,publish}=setup();publish.mockRejectedValueOnce(new CmsSessionError('AUTH_REQUIRED'));
  const unauthorized=await handle(request(),id,'publish');expect(unauthorized.status).toBe(401);expect(await unauthorized.text()).not.toContain('secret');
  publish.mockRejectedValueOnce(new CmsPublicationServiceError('CONFLICT'));
  expect((await handle(request(),id,'publish')).status).toBe(409);
  publish.mockRejectedValueOnce(new Error('database password=secret'));
  const unavailable=await handle(request(),id,'publish');expect(unavailable.status).toBe(503);expect(await unavailable.text()).not.toContain('secret');
  expect(unavailable.headers.get('cache-control')).toBe('private, no-store');
 });

 it('rejects mismatched or malformed service receipts instead of returning a false success',async()=>{
  const {handle,publish}=setup();publish.mockResolvedValueOnce({contentId:'11111111-1111-4111-8111-111111111111',version:'sha256:'+'b'.repeat(64),status:'published'} as never);
  const response=await handle(request(),id,'publish');expect(response.status).toBe(503);expect(await response.text()).not.toContain('11111111');
 });

 it('enforces method-specific Allow headers',async()=>{
  const {handle,publish,revoke}=setup();
  const get=await handle(new Request(`${origin}/api/cms/owned-drafts/${id}/publish`,{method:'GET'}),id,'publish');
  const wrong=await handle(request('POST'),id,'revoke');
  expect(get.status).toBe(405);expect(get.headers.get('allow')).toBe('POST');expect(wrong.status).toBe(405);expect(wrong.headers.get('allow')).toBe('DELETE');
  expect(publish).not.toHaveBeenCalled();expect(revoke).not.toHaveBeenCalled();
 });
});
