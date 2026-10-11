import {describe,it,expect,vi} from 'vitest';
import {createHash} from 'node:crypto';
import {loginLocation} from '../src/server/login-location';
import {requestLogout} from '../src/lib/logout-client';
import {createOwnedCmsLogoutHandler} from '../src/server/owned-cms-logout-http';
import {OwnedCmsPasswordCredentialVerifier} from '../src/application/cms-password-credential-verifier';
import {OwnedCmsSessionLifecycle} from '../src/application/cms-session-lifecycle';
import type {SessionLifecycleTransaction} from '../src/contracts/owned-cms-session-lifecycle';
const version='sha256:'+'a'.repeat(64),actorId='actor:opaque';
describe('Next-owned auth cutover, no WordPress transport',()=>{
 it('all login links target the Next login page independently of native source',()=>{for(const source of ['http://weact-new-nginx-1','http://localhost:18080','https://weact-new.devfor.link'])expect(loginLocation(source)).toBe('/admin/login');});
 it('the real owned logout response completes the existing browser logout flow',async()=>{const revoke=vi.fn(async()=>({}));const handle=createOwnedCmsLogoutHandler({publicOrigin:'https://weact-new.devfor.link',revoke});const fetcher=vi.fn(async()=>handle(new Request('https://weact-new.devfor.link/api/cms/logout',{method:'POST',headers:{Origin:'https://weact-new.devfor.link',Cookie:'__Host-weact-cms='+'a'.repeat(64)}})));await expect(requestLogout(undefined,fetcher)).resolves.toEqual({loggedOut:true});expect(revoke).toHaveBeenCalledOnce();});
 it('credential verification returns the current security version, without password/hash/caps',async()=>{const account={actorId,login:'operator',passwordHash:createHash('md5').update('synthetic').digest('hex'),hashProfile:'wordpress-core' as const,identityVersion:version,disabled:false,roles:['operator'],capabilities:{read:true},policy:null};const service=new OwnedCmsPasswordCredentialVerifier({accounts:{read:async()=>account},identities:{read:async()=>({actorId,identityVersion:version,disabled:false})}});await expect(service.verify({login:'operator',password:'synthetic'})).resolves.toEqual({actorId,identityVersion:version});});
 it('a password verified against an old security frame cannot issue a new-version session',async()=>{const insert=vi.fn(async()=>true);const tx={readIdentity:async()=>({actorId,identityVersion:'sha256:'+'b'.repeat(64),disabled:false}),insertSession:insert,readSession:async()=>null,compareAndRevoke:async()=>false} satisfies SessionLifecycleTransaction;const service=new OwnedCmsSessionLifecycle({verifier:{verify:async()=>({actorId,identityVersion:version})},repository:{transaction:async callback=>callback(tx)},expiry:{expiresAt:()=>2000},now:()=>1000});await expect(service.issue({})).rejects.toMatchObject({code:'AUTH_REQUIRED'});expect(insert).not.toHaveBeenCalled();});
 it('an actor-only verifier receipt is not sufficient to issue a session',async()=>{const transaction=vi.fn();const service=new OwnedCmsSessionLifecycle({verifier:{verify:async()=>({actorId}) as never},repository:{transaction},expiry:{expiresAt:()=>2000}});await expect(service.issue({})).rejects.toMatchObject({code:'SOURCE_UNAVAILABLE'});expect(transaction).not.toHaveBeenCalled();});
});
