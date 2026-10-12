import {describe,expect,it,vi} from 'vitest';
import {createOwnedDraftPreviewHandler,OWNED_CMS_SESSION_COOKIE} from '../src/server/owned-draft-preview-http';
import {CmsSessionError} from '../src/application/cms-session-resolver';

const id='eeaef62a-3931-43c0-ae41-7c7caa6a2db3',token='a'.repeat(64),origin='https://weact-new.devfor.link';
const body=JSON.stringify({resource:'stories.rescue',version:2});
const request=(patch:RequestInit={},url=`${origin}/api/cms/owned-drafts/${id}/preview`)=>new Request(url,{method:'POST',headers:{Origin:origin,'Sec-Fetch-Site':'same-origin','Content-Type':'application/json',Cookie:`${OWNED_CMS_SESSION_COOKIE}=${token}`},body,...patch});
const previewResult={id,resource:'stories.rescue',version:2,title:'제목',body:{document:{type:'doc',content:[]},omittedMedia:0,omittedLinks:0},publication:'draft',access:'owner-only',cacheControl:'private, no-store',robots:'noindex, nofollow'} as const;
function setup(){const preview=vi.fn(async()=>previewResult as typeof previewResult|null);return {preview,handle:createOwnedDraftPreviewHandler({publicOrigin:origin,preview})};}

describe('WP-independent owned draft preview HTTP route',()=>{
 it('authenticates from the opaque host-only session cookie and serves only private no-store output',async()=>{
  const {handle,preview}=setup(),response=await handle(request(),id);expect(response.status).toBe(200);expect(await response.json()).toEqual(previewResult);
  expect(preview).toHaveBeenCalledExactlyOnceWith({id,resource:'stories.rescue',version:2},token);
  expect(response.headers.get('cache-control')).toBe('private, no-store');expect(response.headers.get('vary')).toBe('Cookie');expect(response.headers.get('x-robots-tag')).toBe('noindex, nofollow, noarchive');
 });

 it('accepts a container request URL when the proxy identifies the configured public origin',async()=>{
  const {handle,preview}=setup(),headers=new Headers({Origin:origin,'Sec-Fetch-Site':'same-origin','Content-Type':'application/json',Cookie:`${OWNED_CMS_SESSION_COOKIE}=${token}`,'X-Forwarded-Host':'weact-new.devfor.link','X-Forwarded-Proto':'https'});
  const response=await handle(new Request(`http://weact-cms:3000/api/cms/owned-drafts/${id}/preview`,{method:'POST',headers,body}),id);
  expect(response.status).toBe(200);expect(preview).toHaveBeenCalledExactlyOnceWith({id,resource:'stories.rescue',version:2},token);
 });

 it('does not call private preview for missing, duplicated, or malformed cookies',async()=>{
  for(const cookie of [null,`${OWNED_CMS_SESSION_COOKIE}=${token}; ${OWNED_CMS_SESSION_COOKIE}=${token}`,`${OWNED_CMS_SESSION_COOKIE}=wp%3A1`]){
   const {handle,preview}=setup(),headers=new Headers({Origin:origin,'Sec-Fetch-Site':'same-origin','Content-Type':'application/json'});if(cookie!==null)headers.set('Cookie',cookie);
   expect((await handle(new Request(`${origin}/api/cms/owned-drafts/${id}/preview`,{method:'POST',headers,body}),id)).status).toBe(401);expect(preview).not.toHaveBeenCalled();
  }
 });

 it('blocks cross-origin and cross-site requests before authentication or reads',async()=>{
  for(const headers of [{Origin:'https://evil.example','Sec-Fetch-Site':'same-origin'},{Origin:origin,'Sec-Fetch-Site':'cross-site'},{'Sec-Fetch-Site':'same-origin'}]){
   const {handle,preview}=setup(),requestHeaders=new Headers({...headers,'Content-Type':'application/json',Cookie:`${OWNED_CMS_SESSION_COOKIE}=${token}`} as Record<string,string>);
   expect((await handle(new Request(`${origin}/api/cms/owned-drafts/${id}/preview`,{method:'POST',headers:requestHeaders,body}),id)).status).toBe(403);expect(preview).not.toHaveBeenCalled();
  }
 });

 it.each([
  ['wrong type',{ 'Content-Type':'text/plain'},body],['extra property',{'Content-Type':'application/json'},'{"resource":"stories.rescue","version":2,"html":"private"}'],
  ['duplicate JSON key',{'Content-Type':'application/json'},'{"resource":"stories.rescue","version":2,"version":2}'],
  ['invalid version',{'Content-Type':'application/json'},'{"resource":"stories.rescue","version":0}'],
 ])('rejects %s before a private read',async(_name,headers,payload)=>{
  const {handle,preview}=setup(),requestHeaders=new Headers({Origin:origin,'Sec-Fetch-Site':'same-origin',Cookie:`${OWNED_CMS_SESSION_COOKIE}=${token}`,...headers as Record<string,string>});
  expect((await handle(new Request(`${origin}/api/cms/owned-drafts/${id}/preview`,{method:'POST',headers:requestHeaders,body:payload as string}),id)).status).toBe(400);expect(preview).not.toHaveBeenCalled();
 });

 it('stops oversized streamed JSON at the 1 KiB request boundary before any private read',async()=>{
  const {handle,preview}=setup(),oversized=JSON.stringify({resource:'stories.rescue',version:2})+' '.repeat(1025),headers=new Headers({Origin:origin,'Sec-Fetch-Site':'same-origin','Content-Type':'application/json',Cookie:`${OWNED_CMS_SESSION_COOKIE}=${token}`});
  const response=await handle(new Request(`${origin}/api/cms/owned-drafts/${id}/preview`,{method:'POST',headers,body:oversized}),id);expect(response.status).toBe(400);expect(preview).not.toHaveBeenCalled();
 });

 it('validates the route UUID/query and does not emit a preview for missing or changed drafts',async()=>{
  const {handle,preview}=setup();expect((await handle(request(), 'wp:4')).status).toBe(400);expect(preview).not.toHaveBeenCalled();
  expect((await handle(request({},`${origin}/api/cms/owned-drafts/${id}/preview?html=private`),id)).status).toBe(400);expect(preview).not.toHaveBeenCalled();
  preview.mockResolvedValueOnce(null);expect((await handle(request(),id)).status).toBe(404);
 });

 it('maps authentication/revocation and unavailable dependency errors to fixed private responses',async()=>{
  const {handle,preview}=setup();preview.mockRejectedValueOnce(new CmsSessionError('AUTH_REQUIRED'));
  const auth=await handle(request(),id);expect(auth.status).toBe(401);expect(await auth.text()).not.toContain('private hash');
  preview.mockRejectedValueOnce(new Error('database password'));const error=await handle(request(),id);expect(error.status).toBe(503);expect(await error.text()).not.toContain('database password');
 });

 it('rejects other methods with explicit Allow and no private preview',async()=>{
  const {handle,preview}=setup(),response=await handle(new Request(`${origin}/api/cms/owned-drafts/${id}/preview`,{method:'GET'}),id);
  expect(response.status).toBe(405);expect(response.headers.get('allow')).toBe('POST');expect(preview).not.toHaveBeenCalled();
 });
});
