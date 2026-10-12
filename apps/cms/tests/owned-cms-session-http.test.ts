import {describe,expect,it,vi} from 'vitest';
import {createOwnedCmsSessionHandler,OWNED_CMS_SESSION_COOKIE} from '../src/server/owned-cms-session-http';
import {CmsSessionError} from '../src/application/cms-session-resolver';

const origin='https://weact-new.devfor.link',token='a'.repeat(64),expiresAt=Date.UTC(2026,9,12);
const proof={actorId:'actor:staff',sessionId:'eeaef62a-3931-43c0-ae41-7c7caa6a2db3',expiresAt,identityVersion:'sha256:'+'b'.repeat(64)};
const request=(headers:Record<string,string>={})=>new Request(`${origin}/api/cms/session`,{headers:{Origin:origin,'Sec-Fetch-Site':'same-origin',Cookie:`${OWNED_CMS_SESSION_COOKIE}=${token}`,...headers}});
function setup(){const resolve=vi.fn(async()=>proof);return {resolve,handle:createOwnedCmsSessionHandler({publicOrigin:origin,resolve,now:()=>expiresAt-60_000})};}

describe('WP-independent PostgreSQL-backed CMS session boundary',()=>{
 it('returns only the verified current principal and expiry, never the bearer or identity version',async()=>{
  const {handle,resolve}=setup(),response=await handle(request());
  expect(response.status).toBe(200);const payload=await response.clone().json();expect(payload).toEqual({authenticated:true,actorId:proof.actorId,expiresAt:new Date(expiresAt).toISOString()});
  expect(resolve).toHaveBeenCalledExactlyOnceWith(token);expect(await response.text()).not.toContain(token);expect(JSON.stringify(payload)).not.toContain('identityVersion');
  expect(response.headers.get('cache-control')).toBe('private, no-store');expect(response.headers.get('vary')).toBe('Cookie');expect(response.headers.get('x-robots-tag')).toContain('noindex');
 });
 it('rejects absent, malformed and duplicate native cookies without a repository lookup',async()=>{
  for(const cookie of ['',`${OWNED_CMS_SESSION_COOKIE}=bad`,`${OWNED_CMS_SESSION_COOKIE}=${token}; ${OWNED_CMS_SESSION_COOKIE}=${token}`]){
   const {handle,resolve}=setup(),response=await handle(request({Cookie:cookie}));expect(response.status).toBe(401);expect(resolve).not.toHaveBeenCalled();
  }
 });
 it('requires exact same-origin requests and rejects cross-site fetches',async()=>{
  const {handle,resolve}=setup();expect((await handle(request({Origin:'https://evil.example'}))).status).toBe(403);
  expect((await handle(request({'Sec-Fetch-Site':'cross-site'}))).status).toBe(403);expect(resolve).not.toHaveBeenCalled();
 });
 it('accepts the configured public origin behind the trusted HTTPS reverse proxy',async()=>{
  const {handle,resolve}=setup();
  const proxied=new Request('http://next-cms:3000/api/cms/session',{headers:{
   Origin:origin,'Sec-Fetch-Site':'same-origin',Cookie:`${OWNED_CMS_SESSION_COOKIE}=${token}`,
   Host:'next-cms:3000','X-Forwarded-Host':'weact-new.devfor.link','X-Forwarded-Proto':'https',
  }});
  expect((await handle(proxied)).status).toBe(200);expect(resolve).toHaveBeenCalledExactlyOnceWith(token);
 });
 it('returns fixed unauthenticated responses for expired, revoked or stale principals',async()=>{
  const {handle,resolve}=setup();resolve.mockRejectedValueOnce(new CmsSessionError('AUTH_REQUIRED'));
  const response=await handle(request());expect(response.status).toBe(401);expect(await response.text()).not.toContain('actor:staff');
 });
 it('hides database errors and never clears or rotates a session cookie',async()=>{
  const {handle,resolve}=setup();resolve.mockRejectedValueOnce(new Error('postgres secret'));
  const response=await handle(request());expect(response.status).toBe(503);expect(await response.text()).not.toContain('postgres secret');expect(response.headers.get('set-cookie')).toBeNull();
 });
 it('rejects methods and URL variants',async()=>{
  const {handle,resolve}=setup();expect((await handle(new Request(`${origin}/api/cms/session`,{method:'POST'}))).status).toBe(405);
  expect((await handle(new Request(`${origin}/api/cms/session?next=/admin`,{headers:{Origin:origin,Cookie:`${OWNED_CMS_SESSION_COOKIE}=${token}`}}))).status).toBe(400);expect(resolve).not.toHaveBeenCalled();
 });
});
