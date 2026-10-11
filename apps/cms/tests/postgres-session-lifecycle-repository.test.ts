import {describe,expect,it} from 'vitest';
import {CmsSessionError} from '../src/application/cms-session-resolver';
import {PostgresSessionLifecycleRepository,type SessionLifecycleSqlClient,type SessionLifecycleSqlPool} from '../src/infrastructure/postgres-session-lifecycle-repository';
import type {OwnedIdentityRecord,OwnedSessionRecord} from '../src/contracts/owned-cms-session';

type Call={sql:string;values:readonly unknown[]};
class FakeClient implements SessionLifecycleSqlClient{
 calls:Call[]=[];events:string[]=[];responses:Array<{rows:Record<string,unknown>[];rowCount:number|null}>=[];failures:Array<Error|null>=[];commitError:Error|null=null;
 async query(sql:string,values:readonly unknown[]=[]){this.calls.push({sql,values});this.events.push(sql.trim().split(/\s+/).slice(0,2).join(' '));
  if(/^COMMIT/i.test(sql)&&this.commitError)throw this.commitError;const failure=this.failures.shift();if(failure)throw failure;
  return this.responses.shift()??{rows:[],rowCount:0};}
 release(){this.events.push('RELEASE');}
}
class FakePool implements SessionLifecycleSqlPool{constructor(readonly client:FakeClient){} async connect(){return this.client;}}
const actorId='actor:7',digest='sha256:'+'a'.repeat(64),identityVersion='sha256:'+'b'.repeat(64),sessionId='f4d313a1-cb2d-4f6f-8efc-5b1c826e60e9';
const identity:OwnedIdentityRecord={actorId,identityVersion,disabled:false};
const session:OwnedSessionRecord={source:'next',tokenDigest:digest,sessionId,actorId,identityVersion,issuedAt:100,expiresAt:200,revokedAt:null};
const sessionRow={source:'next',token_digest:digest,session_id:sessionId,actor_id:actorId,identity_version:identityVersion,issued_at:'100',expires_at:'200',revoked_at:null};
const identityRow={actor_id:actorId,identity_version:identityVersion,disabled:false};
const create=(client=new FakeClient())=>({client,repository:new PostgresSessionLifecycleRepository(new FakePool(client))});
const empty={rows:[],rowCount:0};

describe('PostgresSessionLifecycleRepository offline adapter',()=>{
 it('uses one READ COMMITTED transaction, locks identity before issue insert, reads back, commits once and releases',async()=>{
  const {client,repository}=create();client.responses=[empty,{rows:[identityRow],rowCount:1},{rows:[{token_digest:digest}],rowCount:1},{rows:[{}],rowCount:1},{rows:[sessionRow],rowCount:1},{rows:[identityRow],rowCount:1}];let callbacks=0;
  await repository.transaction(async tx=>{callbacks++;expect(await tx.readIdentity(actorId)).toEqual(identity);expect(await tx.insertSession(session)).toBe(true);expect(await tx.readSession(digest)).toEqual(session);expect(await tx.readIdentity(actorId)).toEqual(identity);});
  expect(callbacks).toBe(1);expect(client.events).toEqual(['BEGIN ISOLATION','SELECT actor_id,identity_version,disabled','INSERT INTO','SELECT pg_advisory_xact_lock(hashtext($1),','SELECT source,token_digest,session_id,actor_id,identity_version,issued_at,expires_at,revoked_at','SELECT actor_id,identity_version,disabled','COMMIT','RELEASE']);
  expect(client.calls[0]?.sql).toMatch(/^BEGIN ISOLATION LEVEL READ COMMITTED$/i);expect(client.calls[1]?.sql).toMatch(/FROM weact_cms\.cms_owned_identities WHERE actor_id = \$1 COLLATE "C" FOR UPDATE/i);expect(client.calls[1]?.values).toEqual([actorId]);
  const insert=client.calls[2]!;expect(insert.sql).toMatch(/ON CONFLICT DO NOTHING RETURNING token_digest/i);expect(insert.values).toEqual(['next',digest,sessionId,actorId,identityVersion,100,200,null]);
  expect(client.calls[3]?.values).toEqual(['weact.cms.session',digest]);expect(client.calls[4]?.sql).not.toMatch(/FOR UPDATE/i);expect(client.calls[4]?.values).toEqual([digest]);
 });
 it('takes digest advisory lock before the initial non-row-locked revoke read, then identity lock and exact CAS',async()=>{
  const lock={rows:[{}],rowCount:1};const {client,repository}=create();client.responses=[empty,lock,{rows:[sessionRow],rowCount:1},{rows:[identityRow],rowCount:1},lock,{rows:[sessionRow],rowCount:1},{rows:[{token_digest:digest}],rowCount:1},lock,{rows:[{...sessionRow,revoked_at:'150'}],rowCount:1},{rows:[identityRow],rowCount:1}];
  await repository.transaction(async tx=>{expect(await tx.readSession(digest)).toEqual(session);expect(await tx.readIdentity(actorId)).toEqual(identity);expect(await tx.readSession(digest)).toEqual(session);expect(await tx.compareAndRevoke(session,150)).toBe(true);expect(await tx.readSession(digest)).toEqual({...session,revokedAt:150});expect(await tx.readIdentity(actorId)).toEqual(identity);});
  const calls=client.calls.slice(1);expect(calls[0]?.sql).toMatch(/pg_advisory_xact_lock/i);expect(calls[1]?.sql).toMatch(/FROM weact_cms\.cms_owned_sessions WHERE token_digest = \$1 COLLATE "C" LIMIT 2/i);expect(calls[1]?.sql).not.toMatch(/FOR UPDATE/i);
  expect(calls[2]?.sql).toMatch(/FROM weact_cms\.cms_owned_identities WHERE actor_id = \$1 COLLATE "C" FOR UPDATE/i);expect(calls[3]?.sql).toMatch(/pg_advisory_xact_lock/i);
  const update=calls[5]!;expect(update.sql).toMatch(/UPDATE weact_cms\.cms_owned_sessions SET revoked_at = \$1/i);expect(update.sql).toMatch(/WHERE source = \$2 AND token_digest = \$3 COLLATE "C" AND session_id = \$4::uuid AND actor_id = \$5 COLLATE "C"\s+AND identity_version = \$6 COLLATE "C" AND issued_at = \$7 AND expires_at = \$8 AND revoked_at IS NULL RETURNING token_digest/i);
  expect(update.values).toEqual([150,'next',digest,sessionId,actorId,identityVersion,100,200]);expect(client.events.at(-2)).toBe('COMMIT');expect(client.events.at(-1)).toBe('RELEASE');
 });
 it('returns false on either digest or UUID uniqueness conflict and parameterizes all session data',async()=>{
  const {client,repository}=create();client.responses=[empty,{rows:[],rowCount:0}];
  await repository.transaction(async tx=>expect(await tx.insertSession({...session,actorId:"x'); DROP TABLE cms_owned_sessions;--"})).toBe(false));
  const insert=client.calls[1]!;expect(insert.sql).not.toContain('DROP TABLE');expect(insert.values).toContain("x'); DROP TABLE cms_owned_sessions;--");expect(insert.sql).toMatch(/ON CONFLICT DO NOTHING/);
 });
 it('rolls back callback failures once and preserves their original error',async()=>{
  const {client,repository}=create(),failure=new Error('callback failure');let callbacks=0;
  await expect(repository.transaction(async()=>{callbacks++;throw failure;})).rejects.toBe(failure);expect(callbacks).toBe(1);expect(client.events).toEqual(['BEGIN ISOLATION','ROLLBACK','RELEASE']);
 });
 it('sanitizes query failures, rolls back, and releases',async()=>{
  const {client,repository}=create();client.responses=[empty];client.failures=[null,new Error('secret SQL/connection details')];
  await expect(repository.transaction(tx=>tx.readIdentity(actorId))).rejects.toBeInstanceOf(CmsSessionError);expect(client.events).toEqual(['BEGIN ISOLATION','SELECT actor_id,identity_version,disabled','ROLLBACK','RELEASE']);
 });
 it('does not rollback or retry an ambiguous COMMIT failure',async()=>{
  const {client,repository}=create();client.commitError=new Error('ambiguous private commit failure');let callbacks=0;
  await expect(repository.transaction(async()=>{callbacks++;return 'ok';})).rejects.toMatchObject({name:'CmsSessionError',code:'SOURCE_UNAVAILABLE'});expect(callbacks).toBe(1);expect(client.events).toEqual(['BEGIN ISOLATION','COMMIT','RELEASE']);
 });
 it('rolls back malformed or absent identity/session frames and rejects affected-row ambiguity',async()=>{
  const {client,repository}=create();client.responses=[empty,{rows:[],rowCount:0}];
  await expect(repository.transaction(tx=>tx.readIdentity(actorId))).resolves.toBeNull();expect(client.events).toEqual(['BEGIN ISOLATION','SELECT actor_id,identity_version,disabled','COMMIT','RELEASE']);
  const second=create();second.client.responses=[empty,{rows:[identityRow],rowCount:1},{rows:[],rowCount:0}];
  await expect(second.repository.transaction(async tx=>{await tx.readIdentity(actorId);await expect(tx.insertSession(session)).resolves.toBe(false);})).resolves.toBeUndefined();
 });
});
