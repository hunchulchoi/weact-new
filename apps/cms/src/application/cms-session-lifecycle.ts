import type {OwnedIdentityRecord,OwnedSessionRecord,OwnedSessionProof} from '../contracts/owned-cms-session';
import type {OwnedCredentialVerifier,OwnedSessionExpiryPolicy,SessionLifecycleRepository,IssuedOwnedSession,RevokedOwnedSession} from '../contracts/owned-cms-session-lifecycle';
import {CmsSessionError} from './cms-session-resolver';

function fail(code:'AUTH_REQUIRED'|'SOURCE_UNAVAILABLE'='SOURCE_UNAVAILABLE'):never{throw new CmsSessionError(code);}
function shape(value:unknown,keys:readonly string[]):Record<string,unknown>{
 if(!value||typeof value!=='object'||Object.getPrototypeOf(value)!==Object.prototype||Reflect.ownKeys(value).length!==keys.length||keys.some(key=>!Object.hasOwn(value,key)))fail();return value as Record<string,unknown>;
}
function actor(value:unknown):string{
 if(typeof value!=='string'||!value||!value.isWellFormed()||[...value].length>128||new TextEncoder().encode(value).byteLength>512||/[\u0000-\u001f\u007f]/.test(value))fail();return value;
}
function digest(value:unknown):string{if(typeof value!=='string'||value.length!==71||!/^sha256:[a-f0-9]{64}$/.test(value))fail();return value;}
function uuid(value:unknown):string{if(typeof value!=='string'||value.length!==36||!/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(value))fail();return value;}
function epoch(value:unknown):number{if(!Number.isSafeInteger(value)||(value as number)<0)fail();return value as number;}
function identity(value:unknown,actorId:string):OwnedIdentityRecord{
 if(value===null)fail('AUTH_REQUIRED');const row=shape(value,['actorId','identityVersion','disabled']);
 if(actor(row.actorId)!==actorId||typeof row.disabled!=='boolean')fail();
 const current={actorId,identityVersion:digest(row.identityVersion),disabled:row.disabled};if(current.disabled)fail('AUTH_REQUIRED');return current;
}
function session(value:unknown,key:string):OwnedSessionRecord{
 if(value===null)fail('AUTH_REQUIRED');const row=shape(value,['source','tokenDigest','sessionId','actorId','identityVersion','issuedAt','expiresAt','revokedAt']);
 if(row.source!=='next'||digest(row.tokenDigest)!==key)fail();
 const issuedAt=epoch(row.issuedAt),expiresAt=epoch(row.expiresAt);if(expiresAt<=issuedAt)fail();
 return {source:'next',tokenDigest:key,sessionId:uuid(row.sessionId),actorId:actor(row.actorId),identityVersion:digest(row.identityVersion),issuedAt,expiresAt,revokedAt:row.revokedAt===null?null:epoch(row.revokedAt)};
}
const same=(before:unknown,after:unknown)=>JSON.stringify(before)===JSON.stringify(after);
async function hash(token:string):Promise<string>{
 const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(token));return 'sha256:'+Array.from(new Uint8Array(bytes),byte=>byte.toString(16).padStart(2,'0')).join('');
}
function proof(record:OwnedSessionRecord):OwnedSessionProof{return {actorId:record.actorId,sessionId:record.sessionId,expiresAt:record.expiresAt,identityVersion:record.identityVersion};}

/** Independently-owned issue/current-session revoke application service only.
 * No password/passkey implementation, account migration, cookies, HTTP or SQL. */
export class OwnedCmsSessionLifecycle{
 constructor(private readonly ports:{verifier:OwnedCredentialVerifier;repository:SessionLifecycleRepository;expiry:OwnedSessionExpiryPolicy;now?:()=>number}){}
 private now():number{return epoch(this.ports.now?.()??Date.now());}
 private current(record:OwnedSessionRecord):void{
  const now=this.now();if(record.revokedAt!==null||now<record.issuedAt||now>=record.expiresAt)fail('AUTH_REQUIRED');
 }
 async issue(credential:unknown):Promise<IssuedOwnedSession>{
  try{
   const verified=await this.ports.verifier.verify(credential);if(verified===null)fail('AUTH_REQUIRED');
   const verifiedFrame=shape(verified,['actorId','identityVersion']),actorId=actor(verifiedFrame.actorId),verifiedVersion=digest(verifiedFrame.identityVersion);let token:string|undefined,expected:OwnedSessionProof|undefined,called=false;
   const result=await this.ports.repository.transaction(async tx=>{
    if(called)fail();called=true;
    const initial=identity(await tx.readIdentity(actorId),actorId);if(initial.identityVersion!==verifiedVersion)fail('AUTH_REQUIRED');const issuedAt=this.now();
    const expiresAt=epoch(this.ports.expiry.expiresAt(Object.freeze({actorId,identityVersion:initial.identityVersion,issuedAt})));if(expiresAt<=issuedAt)fail();
    const bytes=crypto.getRandomValues(new Uint8Array(32));if(!(bytes instanceof Uint8Array)||bytes.length!==32)fail();
    token=Array.from(bytes,byte=>byte.toString(16).padStart(2,'0')).join('');
    const record:OwnedSessionRecord={source:'next',tokenDigest:await hash(token),sessionId:uuid(crypto.randomUUID()),actorId,identityVersion:initial.identityVersion,issuedAt,expiresAt,revokedAt:null};
    if(await tx.insertSession({...record})!==true)fail();
    const readback=await tx.readSession(record.tokenDigest);if(readback===null)fail();const stored=session(readback,record.tokenDigest);if(!same(record,stored))fail();
    const final=identity(await tx.readIdentity(actorId),actorId);if(!same(initial,final))fail('AUTH_REQUIRED');this.current(stored);
    expected=proof(stored);return {...expected};
   });
   if(!token||!expected||!same(result,expected))fail();return {token,proof:{...expected}};
  }catch(error){if(error instanceof CmsSessionError)throw error;fail();}
 }
 async revoke(bearer:unknown):Promise<RevokedOwnedSession>{
  try{
   if(typeof bearer!=='string'||bearer.length!==64||!/^[a-f0-9]{64}$/.test(bearer))fail('AUTH_REQUIRED');
   const key=await hash(bearer);let called=false,expected:RevokedOwnedSession|undefined;
   const result=await this.ports.repository.transaction(async tx=>{
    if(called)fail();called=true;
    const before=session(await tx.readSession(key),key);this.current(before);
    const initial=identity(await tx.readIdentity(before.actorId),before.actorId);if(initial.identityVersion!==before.identityVersion)fail('AUTH_REQUIRED');
    const revokedAt=this.now();if(revokedAt<before.issuedAt||revokedAt>=before.expiresAt)fail('AUTH_REQUIRED');
    if(await tx.compareAndRevoke({...before},revokedAt)!==true)fail();
    const readback=await tx.readSession(key);if(readback===null)fail();const after=session(readback,key);if(!same(after,{...before,revokedAt}))fail();
    const final=identity(await tx.readIdentity(before.actorId),before.actorId);if(!same(initial,final))fail('AUTH_REQUIRED');this.current(before);
    expected={actorId:before.actorId,sessionId:before.sessionId,revokedAt};return {...expected};
   });
   if(!expected||!same(result,expected))fail();return {...expected};
  }catch(error){if(error instanceof CmsSessionError)throw error;fail();}
 }
}
