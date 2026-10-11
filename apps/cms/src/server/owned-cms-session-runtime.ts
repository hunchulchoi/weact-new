import 'server-only';
import {OwnedCmsPasswordCredentialVerifier} from '../application/cms-password-credential-verifier';
import {OwnedCmsSessionLifecycle} from '../application/cms-session-lifecycle';
import {createCmsPostgresRuntime} from '../infrastructure/postgres-runtime';
import type {OwnedPasswordCredential} from '../contracts/owned-cms-credentials';

type Runtime={issue(credential:OwnedPasswordCredential):ReturnType<OwnedCmsSessionLifecycle['issue']>};
const KEY=Symbol.for('weact.cms.next.postgres.runtime');
function postgres(){
 const root=globalThis as typeof globalThis&{[KEY]?:ReturnType<typeof createCmsPostgresRuntime>};
 return root[KEY]??(root[KEY]=createCmsPostgresRuntime());
}
function sessionTtlSeconds(value:string|undefined):number{
 if(!value||!/^[1-9][0-9]*$/.test(value))throw new Error('Missing Next CMS session TTL');const seconds=Number(value);
 if(!Number.isSafeInteger(seconds)||seconds<900||seconds>86400)throw new Error('Invalid Next CMS session TTL');return seconds;
}
/** Issues sessions only from explicitly migrated credentials and current identities. */
export const ownedCmsSessionRuntime:Runtime={
 async issue(credential){
  const ttl=sessionTtlSeconds(process.env.WEACT_CMS_SESSION_TTL_SECONDS),database=postgres();
  const verifier=new OwnedCmsPasswordCredentialVerifier({accounts:database.credentials,identities:database.identities});
  const lifecycle=new OwnedCmsSessionLifecycle({verifier,repository:database.sessionLifecycle,expiry:{expiresAt:({issuedAt})=>issuedAt+ttl*1000}});
  return lifecycle.issue(credential);
 },
};
