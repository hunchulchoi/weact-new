import {describe,expect,it,vi} from 'vitest';
import {OwnedCmsSessionLifecycle} from '../src/application/cms-session-lifecycle';
import type {SessionLifecycleRepository,SessionLifecycleTransaction,OwnedCredentialVerifier,OwnedSessionExpiryPolicy} from '../src/contracts/owned-cms-session-lifecycle';
import type {OwnedIdentityRecord,OwnedSessionRecord} from '../src/contracts/owned-cms-session';
import {OwnedCmsSessionResolver} from '../src/application/cms-session-resolver';

const actor='actor:한글',version='sha256:'+'b'.repeat(64),sessionId='70eafda8-eb4f-43c8-a050-bf85fed20e35';
const identity=():OwnedIdentityRecord=>({actorId:actor,identityVersion:version,disabled:false});
const token='ab'.repeat(32),tokenDigest='sha256:271a413bd339c5709fdceaec41f14f11e9fbfb5042d72d331c65f32b284cd09a';
const session=():OwnedSessionRecord=>({source:'next',tokenDigest,sessionId,actorId:actor,identityVersion:version,issuedAt:1000,expiresAt:2000,revokedAt:null});
class FakeRepository implements SessionLifecycleRepository{
 identities=new Map<string,OwnedIdentityRecord>([[actor,identity()]]);sessions=new Map<string,OwnedSessionRecord>();events:string[]=[];persisted:unknown[]=[];
 failInsert=false;failRevoke=false;failAfterWrite=false;commitError=false;identityReads=0;sessionReads=0;
 onIdentity?:(count:number)=>void;onSession?:(count:number)=>void;
 async transaction<T>(callback:(tx:SessionLifecycleTransaction)=>Promise<T>):Promise<T>{
  this.events.push('BEGIN');const before=structuredClone([...this.sessions]),beforePersisted=structuredClone(this.persisted);
  const tx:SessionLifecycleTransaction={
   readIdentity:async id=>{this.events.push('IDENTITY');this.identityReads++;this.onIdentity?.(this.identityReads);return structuredClone(this.identities.get(id)??null);},
   readSession:async digest=>{this.events.push('SESSION');this.sessionReads++;this.onSession?.(this.sessionReads);if(this.failAfterWrite&&this.persisted.length)throw new Error('private afterwrite');return structuredClone(this.sessions.get(digest)??null);},
   insertSession:async row=>{this.events.push('INSERT');if(this.failInsert||this.sessions.has(row.tokenDigest)||[...this.sessions.values()].some(value=>value.sessionId===row.sessionId))return false;this.sessions.set(row.tokenDigest,structuredClone(row));this.persisted.push(structuredClone(row));return true;},
   compareAndRevoke:async(expected,at)=>{this.events.push('REVOKE');const current=this.sessions.get(expected.tokenDigest);if(this.failRevoke||JSON.stringify(current)!==JSON.stringify(expected))return false;const row={...current!,revokedAt:at};this.sessions.set(row.tokenDigest,row);this.persisted.push(structuredClone(row));return true;},
  };
  try{const result=await callback(tx);this.events.push('COMMIT');if(this.commitError)throw new Error('ambiguous private COMMIT');return result;}
  catch(error){if(!this.commitError){this.sessions=new Map(before);this.persisted=beforePersisted;this.events.push('ROLLBACK');}throw error;}
 }
}
function setup(){
 const repository=new FakeRepository(),verify=vi.fn(async(_credential:unknown)=>({actorId:actor,identityVersion:version}) as {actorId:string;identityVersion:string}|null),expiresAt=vi.fn((_frame:unknown)=>2000),now=vi.fn(()=>1000);
 const service=new OwnedCmsSessionLifecycle({verifier:{verify},repository,expiry:{expiresAt},now});return {repository,verify,expiresAt,now,service};
}
const fail=async(promise:Promise<unknown>,code='SOURCE_UNAVAILABLE')=>{await expect(promise).rejects.toMatchObject({code,message:'CMS session could not be verified'});};

describe('WP-independent session issue/revoke with offline atomic ports',()=>{
 it('issues a CSPRNG 32-byte hex bearer only after commit, stores only its digest and current frame',async()=>{
  const {service,repository,verify,expiresAt}=setup(),credential={opaque:'synthetic secret',actorId:'caller forgery'};
  const issued=await service.issue(credential);expect(verify).toHaveBeenCalledExactlyOnceWith(credential);expect(issued.token).toMatch(/^[a-f0-9]{64}$/);
  expect(issued.proof).toEqual({actorId:actor,identityVersion:version,sessionId:expect.stringMatching(/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/),expiresAt:2000});
  const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(issued.token)),hash='sha256:'+Array.from(new Uint8Array(bytes),byte=>byte.toString(16).padStart(2,'0')).join('');
  expect(repository.sessions.get(hash)).toEqual({source:'next',tokenDigest:hash,sessionId:issued.proof.sessionId,actorId:actor,identityVersion:version,issuedAt:1000,expiresAt:2000,revokedAt:null});
  expect(expiresAt).toHaveBeenCalledExactlyOnceWith({actorId:actor,identityVersion:version,issuedAt:1000});expect(repository.events).toEqual(['BEGIN','IDENTITY','INSERT','SESSION','IDENTITY','COMMIT']);
  const persisted=JSON.stringify(repository.persisted);expect(persisted).not.toContain(issued.token);expect(persisted).not.toContain('synthetic secret');expect(persisted).not.toContain('caller forgery');
 });
 it('different successful issues produce independent secrets and session IDs',async()=>{
  const {service}=setup(),first=await service.issue(null),second=await service.issue(null);expect(first.token).not.toBe(second.token);expect(first.proof.sessionId).not.toBe(second.proof.sessionId);
 });
 it('denies an unverified credential before any transaction or policy call',async()=>{
  const {service,verify,repository,expiresAt}=setup();verify.mockResolvedValue(null);await fail(service.issue({actorId:actor}),'AUTH_REQUIRED');expect(repository.events).toEqual([]);expect(expiresAt).not.toHaveBeenCalled();
 });
 it.each([{actorId:''},{actorId:'x\n'},{actorId:'x'.repeat(129)},{actorId:'\ud800'},{actorId:1},{actorId:actor,role:'developer'},{}])('rejects malformed trusted verifier output %j',async output=>{
  const {service,verify,repository}=setup();verify.mockResolvedValue(output as {actorId:string;identityVersion:string});await fail(service.issue('credential'));expect(repository.events).toEqual([]);
 });
 it('does not expose verifier failures, credentials or nested causes',async()=>{
  const {service,verify}=setup();verify.mockRejectedValue(new Error('secret credential details'));try{await service.issue('raw secret');throw new Error('must fail');}catch(error){expect(String(error)).toBe('CmsSessionError: CMS session could not be verified');expect(error).not.toHaveProperty('cause');}
 });
 it.each(['missing','disabled'] as const)('denies %s current identity',async mode=>{
  const {service,repository}=setup();if(mode==='missing')repository.identities.clear();else repository.identities.set(actor,{...identity(),disabled:true});await fail(service.issue('credential'),'AUTH_REQUIRED');expect(repository.persisted).toEqual([]);expect(repository.events.at(-1)).toBe('ROLLBACK');
 });
 it.each([{actorId:'other'},{identityVersion:version+'\n'},{identityVersion:'v1'},{disabled:0},{grant:true}])('rejects malformed current identity %j',async override=>{
  const {service,repository}=setup();repository.identities.set(actor,{...identity(),...override} as OwnedIdentityRecord);await fail(service.issue('credential'));expect(repository.persisted).toEqual([]);
 });
 it.each([0,1000,-1,1.1,Number.MAX_SAFE_INTEGER+1,NaN,Infinity,null,undefined,'2000'])('requires explicit valid expiry policy: %s',async expiry=>{
  const {service,expiresAt,repository}=setup();expiresAt.mockReturnValue(expiry as number);await fail(service.issue('credential'));expect(repository.persisted).toEqual([]);
 });
 it('has no default expiry or fallback on policy errors',async()=>{
  const {repository,verify}=setup();const service=new OwnedCmsSessionLifecycle({repository,verifier:{verify},expiry:undefined as unknown as OwnedSessionExpiryPolicy,now:()=>1000});await fail(service.issue(null));expect(repository.persisted).toEqual([]);
 });
 it.each([true,false])('rolls back issue on final identity revoke/security change (%s)',async disabled=>{
  const {service,repository}=setup();repository.onIdentity=count=>{if(count===2)repository.identities.set(actor,{...identity(),disabled,identityVersion:disabled?version:'sha256:'+'c'.repeat(64)});};await fail(service.issue('credential'),'AUTH_REQUIRED');expect(repository.sessions.size).toBe(0);expect(repository.persisted).toEqual([]);
 });
 it('checks expiry again at the commit boundary and rolls back a late expiration',async()=>{
  const {service,now,repository}=setup();now.mockReturnValueOnce(1000).mockReturnValue(2000);await fail(service.issue('credential'),'AUTH_REQUIRED');expect(repository.sessions.size).toBe(0);
 });
 it('failed insert/collision does not retry entropy or issue another session',async()=>{
  const {service,repository,verify}=setup();repository.failInsert=true;await fail(service.issue(null));expect(repository.events.filter(event=>event==='INSERT')).toHaveLength(1);expect(verify).toHaveBeenCalledTimes(1);expect(repository.sessions.size).toBe(0);
 });
 it('readback failure rolls back inserted session without returning a token',async()=>{
  const {service,repository}=setup();repository.failAfterWrite=true;await fail(service.issue(null));expect(repository.sessions.size).toBe(0);expect(repository.events.at(-1)).toBe('ROLLBACK');
 });
 it('does not retry or compensate an ambiguous issue COMMIT and returns no bearer',async()=>{
  const {service,repository}=setup();repository.commitError=true;await fail(service.issue(null));expect(repository.events.filter(event=>event==='COMMIT')).toHaveLength(1);expect(repository.events).not.toContain('ROLLBACK');expect(repository.sessions.size).toBe(1);
 });
 it('revokes only the current actor/session derived from its bearer',async()=>{
  const {service,repository,verify}=setup();repository.sessions.set(tokenDigest,session());const other={...session(),tokenDigest:'sha256:'+'c'.repeat(64),sessionId:'c32b937c-0e68-4804-bae1-e9dd843d07b3'};repository.sessions.set(other.tokenDigest,other);
  await expect(service.revoke(token)).resolves.toEqual({actorId:actor,sessionId,revokedAt:1000});expect(repository.sessions.get(tokenDigest)?.revokedAt).toBe(1000);expect(repository.sessions.get(other.tokenDigest)).toEqual(other);expect(verify).not.toHaveBeenCalled();
  expect(repository.events).toEqual(['BEGIN','SESSION','IDENTITY','REVOKE','SESSION','IDENTITY','COMMIT']);expect(JSON.stringify(repository.persisted)).not.toContain(token);
 });
 it.each(['',token+'\n',token.toUpperCase(),'a'.repeat(63),{},null,1])('invalid bearer %j causes zero transaction activity',async bearer=>{
  const {service,repository}=setup();await fail(service.revoke(bearer),'AUTH_REQUIRED');expect(repository.events).toEqual([]);
 });
 it.each(['missing','expired','future','revoked','disabled','security'] as const)('denies non-current %s revoke without writes',async kind=>{
  const {service,repository}=setup();const row=session();if(kind==='expired'){row.issuedAt=0;row.expiresAt=1000;}if(kind==='future')row.issuedAt=1001;if(kind==='revoked')row.revokedAt=999;
  if(kind!=='missing')repository.sessions.set(tokenDigest,row);if(kind==='disabled')repository.identities.set(actor,{...identity(),disabled:true});if(kind==='security')repository.identities.set(actor,{...identity(),identityVersion:'sha256:'+'c'.repeat(64)});
  await fail(service.revoke(token),'AUTH_REQUIRED');expect(repository.persisted).toEqual([]);
 });
 it.each([{source:'wordpress'},{tokenDigest:'sha256:'+'c'.repeat(64)},{sessionId:sessionId+'\n'},{actorId:''},{identityVersion:'v1'},{issuedAt:'1000'},{expiresAt:1},{revokedAt:'1000'},{cookie:'secret'}])('rejects malformed stored revoke frame %j',async override=>{
  const {service,repository}=setup();repository.sessions.set(tokenDigest,{...session(),...override} as OwnedSessionRecord);await fail(service.revoke(token));expect(repository.persisted).toEqual([]);
 });
 it('full-session CAS refusal rolls back without replacing any other frame',async()=>{
  const {service,repository}=setup();repository.sessions.set(tokenDigest,session());repository.failRevoke=true;await fail(service.revoke(token));expect(repository.sessions.get(tokenDigest)).toEqual(session());expect(repository.persisted).toEqual([]);
 });
 it('denies late identity drift and rolls back revocation atomically',async()=>{
  const {service,repository}=setup();repository.sessions.set(tokenDigest,session());repository.onIdentity=count=>{if(count===2)repository.identities.set(actor,{...identity(),disabled:true});};await fail(service.revoke(token),'AUTH_REQUIRED');expect(repository.sessions.get(tokenDigest)).toEqual(session());
 });
 it('does not pretend a second revoke is a fresh current grant',async()=>{
  const {service,repository}=setup();repository.sessions.set(tokenDigest,session());await service.revoke(token);await fail(service.revoke(token),'AUTH_REQUIRED');expect(repository.persisted).toHaveLength(1);
 });
 it('issued records compose with the existing resolver; revoked records stop authenticating',async()=>{
  const {service,repository}=setup(),issued=await service.issue(null),resolver=new OwnedCmsSessionResolver({sessions:{read:async key=>structuredClone(repository.sessions.get(key)??null)},identities:{read:async key=>structuredClone(repository.identities.get(key)??null)},now:()=>1000});
  await expect(resolver.resolve(issued.token)).resolves.toEqual(issued.proof);await service.revoke(issued.token);await expect(resolver.resolve(issued.token)).rejects.toMatchObject({code:'AUTH_REQUIRED'});
 });
 it('CSPRNG failure is generic and writes no session',async()=>{
  const {service,repository}=setup();vi.spyOn(crypto,'getRandomValues').mockImplementation(()=>{throw new Error('private entropy failure');});await fail(service.issue(null));expect(repository.sessions.size).toBe(0);
 });
 it('policy exceptions do not reveal configuration or issue a default TTL',async()=>{
  const {service,expiresAt,repository}=setup();expiresAt.mockImplementation(()=>{throw new Error('private expiry configuration');});await fail(service.issue(null));expect(repository.persisted).toEqual([]);
 });
 it.each([-1,1.5,NaN,'1000',Number.MAX_SAFE_INTEGER+1])('invalid trusted clock %s fails before insert',async clock=>{
  const {service,now,repository}=setup();now.mockReturnValue(clock as number);await fail(service.issue(null));expect(repository.persisted).toEqual([]);
 });
 it('repository callback retry is refused and rolls back the first insert',async()=>{
  const {repository,verify,expiresAt}=setup();const service=new OwnedCmsSessionLifecycle({verifier:{verify},expiry:{expiresAt},now:()=>1000,repository:{transaction:callback=>repository.transaction(async tx=>{await callback(tx);return callback(tx);})}});
  await fail(service.issue(null));expect(repository.sessions.size).toBe(0);expect(repository.events.filter(event=>event==='INSERT')).toHaveLength(1);
 });
 it('a partial insert followed by false rolls back and returns no bearer',async()=>{
  const {repository,verify,expiresAt}=setup();const service=new OwnedCmsSessionLifecycle({verifier:{verify},expiry:{expiresAt},now:()=>1000,repository:{transaction:callback=>repository.transaction(tx=>callback({...tx,insertSession:async row=>{await tx.insertSession(row);return false;}}))}});
  await fail(service.issue(null));expect(repository.sessions.size).toBe(0);
 });
 it('missing post-insert readback is storage failure and rolls back',async()=>{
  const {repository,verify,expiresAt}=setup();const service=new OwnedCmsSessionLifecycle({verifier:{verify},expiry:{expiresAt},now:()=>1000,repository:{transaction:callback=>repository.transaction(tx=>callback({...tx,readSession:async()=>null}))}});
  await fail(service.issue(null));expect(repository.sessions.size).toBe(0);
 });
 it('changed issue readback cannot return a credential for a mismatched stored session',async()=>{
  const {repository,verify,expiresAt}=setup();const service=new OwnedCmsSessionLifecycle({verifier:{verify},expiry:{expiresAt},now:()=>1000,repository:{transaction:callback=>repository.transaction(tx=>callback({...tx,readSession:async key=>{const row=await tx.readSession(key);return row&&{...row,expiresAt:1999};}}))}});
  await fail(service.issue(null));expect(repository.sessions.size).toBe(0);
 });
 it('changed unrelated field after revoke CAS rolls back instead of revoking a new owner',async()=>{
  const {repository,verify,expiresAt}=setup();repository.sessions.set(tokenDigest,session());const service=new OwnedCmsSessionLifecycle({verifier:{verify},expiry:{expiresAt},now:()=>1000,repository:{transaction:callback=>repository.transaction(tx=>callback({...tx,readSession:async key=>{const row=await tx.readSession(key);return row&&repository.sessionReads===2?{...row,actorId:'other'}:row;}}))}});
  await fail(service.revoke(token));expect(repository.sessions.get(tokenDigest)).toEqual(session());
 });
 it('ambiguous revocation COMMIT does not retry or compensate',async()=>{
  const {service,repository}=setup();repository.sessions.set(tokenDigest,session());repository.commitError=true;await fail(service.revoke(token));expect(repository.events.filter(event=>event==='REVOKE')).toHaveLength(1);expect(repository.events).not.toContain('ROLLBACK');expect(repository.sessions.get(tokenDigest)?.revokedAt).toBe(1000);
 });
});
