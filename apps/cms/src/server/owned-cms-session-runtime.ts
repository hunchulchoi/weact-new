import 'server-only';
import {OwnedCmsPasswordCredentialVerifier} from '../application/cms-password-credential-verifier';
import {OwnedCmsSessionLifecycle} from '../application/cms-session-lifecycle';
import type {OwnedPasswordCredential} from '../contracts/owned-cms-credentials';
import {OwnedCmsSessionResolver} from '../application/cms-session-resolver';
import {cmsPostgresRuntime} from './cms-postgres-runtime';

type Runtime={issue(credential:OwnedPasswordCredential):ReturnType<OwnedCmsSessionLifecycle['issue']>;revoke(token:string):Promise<unknown>;resolve(token:string):ReturnType<OwnedCmsSessionResolver['resolve']>};
function sessionTtlSeconds(value:string|undefined):number{
 if(!value||!/^[1-9][0-9]*$/.test(value))throw new Error('Missing Next CMS session TTL');const seconds=Number(value);
 if(!Number.isSafeInteger(seconds)||seconds<900||seconds>86400)throw new Error('Invalid Next CMS session TTL');return seconds;
}
/** Issues sessions only from explicitly migrated credentials and current identities. */
export const ownedCmsSessionRuntime:Runtime={
 async issue(credential){
  const ttl=sessionTtlSeconds(process.env.WEACT_CMS_SESSION_TTL_SECONDS),database=cmsPostgresRuntime();
  const verifier=new OwnedCmsPasswordCredentialVerifier({accounts:database.credentials,identities:database.identities});
  const lifecycle=new OwnedCmsSessionLifecycle({verifier,repository:database.sessionLifecycle,expiry:{expiresAt:({issuedAt})=>issuedAt+ttl*1000}});
  return lifecycle.issue(credential);
 },
 async revoke(token:string){
  const database=cmsPostgresRuntime(),lifecycle=new OwnedCmsSessionLifecycle({verifier:{verify:async()=>null},repository:database.sessionLifecycle,expiry:{expiresAt:()=>0}});
  return lifecycle.revoke(token);
 },
 async resolve(token:string){
  const database=cmsPostgresRuntime(),resolver=new OwnedCmsSessionResolver({sessions:database.sessions,identities:database.identities});
  return resolver.resolve(token);
 },
};
