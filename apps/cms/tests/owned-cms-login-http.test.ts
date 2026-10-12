import {describe,expect,it,vi} from 'vitest';
import {createOwnedCmsLoginHandler,OWNED_CMS_SESSION_COOKIE} from '../src/server/owned-cms-login-http';
import {CmsSessionError} from '../src/application/cms-session-resolver';

const origin='https://weact-new.devfor.link',token='b'.repeat(64),issuedAt=Date.UTC(2026,9,11,10),expiresAt=issuedAt+8*60*60*1000;
const body=JSON.stringify({login:'staff',password:'not-trimmed '});
const request=(payload=body,headers:Record<string,string>={})=>new Request(`${origin}/api/cms/login`,{method:'POST',headers:{Origin:origin,'Sec-Fetch-Site':'same-origin','Content-Type':'application/json',...headers},body:payload});
function setup(){const issue=vi.fn(async()=>({token,proof:{actorId:'actor:staff',sessionId:'eeaef62a-3931-43c0-ae41-7c7caa6a2db3',expiresAt,identityVersion:'sha256:'+'a'.repeat(64)}}));return {issue,handle:createOwnedCmsLoginHandler({publicOrigin:origin,issue,now:()=>issuedAt})};}

describe('WP-independent owned CMS login HTTP boundary',()=>{
 it('resolves configured demo credentials on the server and issues the same native session cookie',async()=>{
  const demo={login:'demo-account',password:'server-only-secret'},issue=vi.fn(async()=>({token,proof:{actorId:'actor:demo',sessionId:'eeaef62a-3931-43c0-ae41-7c7caa6a2db3',expiresAt,identityVersion:'sha256:'+'a'.repeat(64)}}));
  const demoCredential=vi.fn(()=>demo),handle=createOwnedCmsLoginHandler({publicOrigin:origin,issue,demoCredential,now:()=>issuedAt});
  const response=await handle(request(JSON.stringify({demo:true})));
  expect(response.status).toBe(200);expect(demoCredential).toHaveBeenCalledOnce();expect(issue).toHaveBeenCalledWith(demo);
  expect(response.headers.get('set-cookie')).toContain(`${OWNED_CMS_SESSION_COOKIE}=${token}`);
  expect(await response.text()).not.toContain('server-only-secret');
 });
 it('does not invoke credential verification when demo login is not configured',async()=>{
  const {handle,issue}=setup();const response=await handle(request(JSON.stringify({demo:true})));
  expect(response.status).toBe(503);expect(issue).not.toHaveBeenCalled();
 });
 it('issues only an opaque HttpOnly host cookie on exact same-origin credentials',async()=>{
  const {issue,handle}=setup(),response=await handle(request());expect(response.status).toBe(200);expect(await response.clone().json()).toEqual({authenticated:true,expiresAt:new Date(expiresAt).toISOString()});
  expect(issue).toHaveBeenCalledExactlyOnceWith({login:'staff',password:'not-trimmed '});
  const cookie=response.headers.get('set-cookie');expect(cookie).toContain(`${OWNED_CMS_SESSION_COOKIE}=${token}`);expect(cookie).toContain('Path=/');expect(cookie).toContain('HttpOnly');expect(cookie).toContain('Secure');expect(cookie).toContain('SameSite=Lax');expect(cookie).toContain(`Expires=${new Date(expiresAt).toUTCString()}`);expect(cookie).not.toMatch(/Domain=/i);
  expect(response.headers.get('cache-control')).toBe('no-store');expect(response.headers.get('x-robots-tag')).toContain('noindex');expect(await response.text()).not.toContain(token);
 });
 it('rejects cross-origin, cross-site and query requests before credential verification',async()=>{
  const {handle,issue}=setup();expect((await handle(request(body,{Origin:'https://evil.example'}))).status).toBe(403);
  expect((await handle(request(body,{'Sec-Fetch-Site':'cross-site'}))).status).toBe(403);
  expect((await handle(new Request(`${origin}/api/cms/login?next=https://evil.example`,{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body}))).status).toBe(400);expect(issue).not.toHaveBeenCalled();
 });
 it.each([
  ['missing field','{"login":"staff"}'],['extra field','{"login":"staff","password":"x","actorId":"admin"}'],['duplicate key','{"login":"staff","login":"other","password":"x"}'],['empty credential','{"login":"","password":"x"}'],['invalid JSON','{"login":']
 ])('rejects %s without invoking the verifier',async(_label,payload)=>{const {handle,issue}=setup();expect((await handle(request(payload))).status).toBe(400);expect(issue).not.toHaveBeenCalled();});
 it('bounds streamed credential bytes before verifier work',async()=>{const {handle,issue}=setup(),response=await handle(request(JSON.stringify({login:'staff',password:'x'.repeat(6000)})));expect(response.status).toBe(400);expect(issue).not.toHaveBeenCalled();});
 it('uses indistinguishable 401 for bad credentials and fixed 503 for unavailable storage',async()=>{const {handle,issue}=setup();issue.mockRejectedValueOnce(new CmsSessionError('AUTH_REQUIRED'));const denied=await handle(request());expect(denied.status).toBe(401);expect(await denied.text()).not.toContain('actor:staff');
  issue.mockRejectedValueOnce(new Error('postgres secret'));const unavailable=await handle(request());expect(unavailable.status).toBe(503);expect(await unavailable.text()).not.toContain('postgres secret');expect(unavailable.headers.get('set-cookie')).toBeNull();});
 it('rejects non-POST methods and malformed session receipts without cookies',async()=>{const {handle,issue}=setup();expect((await handle(new Request(`${origin}/api/cms/login`,{method:'GET'}))).status).toBe(405);
  issue.mockResolvedValueOnce({token:'short',proof:{actorId:'actor:staff',sessionId:'bad',expiresAt,identityVersion:'sha256:'+'a'.repeat(64)}} as never);const response=await handle(request());expect(response.status).toBe(503);expect(response.headers.get('set-cookie')).toBeNull();});
});
