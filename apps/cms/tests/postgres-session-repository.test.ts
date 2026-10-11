import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {describe,expect,it} from 'vitest';
import {PostgresOwnedSessionRepository,PostgresOwnedIdentityRepository,type SessionSqlClient} from '../src/infrastructure/postgres-session-repository';
import {OwnedCmsSessionResolver,CmsSessionError} from '../src/application/cms-session-resolver';

const token='ab'.repeat(32),digest='sha256:271a413bd339c5709fdceaec41f14f11e9fbfb5042d72d331c65f32b284cd09a';
const version='sha256:'+'b'.repeat(64),id='38f33f09-bd4a-4f8b-a32b-b8e2f42c20be',actor='principal:한글';
const sessionRow=()=>({source:'next',token_digest:digest,session_id:id,actor_id:actor,identity_version:version,issued_at:'0',expires_at:'2000',revoked_at:null});
const identityRow=()=>({actor_id:actor,identity_version:version,disabled:false});
class FakeClient implements SessionSqlClient{
 calls:{sql:string;values:readonly unknown[]}[]=[];
 constructor(public response:unknown={rows:[],rowCount:0},public error:unknown=null){}
 async query(sql:string,values:readonly unknown[]){this.calls.push({sql,values});if(this.error)throw this.error;return this.response as Awaited<ReturnType<SessionSqlClient['query']>>;}
}
const one=(row:unknown)=>({rows:[row],rowCount:1});
async function unavailable(promise:Promise<unknown>){await expect(promise).rejects.toMatchObject({code:'SOURCE_UNAVAILABLE',status:503,message:'CMS session could not be verified'});}

describe('Postgres independently-owned session/identity reads (fake client only)',()=>{
 it('maps exact session columns, canonical BIGINT strings and nullable revocation',async()=>{
  const client=new FakeClient(one(sessionRow()));
  await expect(new PostgresOwnedSessionRepository(client).read(digest)).resolves.toEqual({source:'next',tokenDigest:digest,sessionId:id,actorId:actor,identityVersion:version,issuedAt:0,expiresAt:2000,revokedAt:null});
  expect(client.calls).toHaveLength(1);const call=client.calls[0]!;
  expect(call.values).toEqual([digest]);expect(call.sql).toMatch(/^SELECT source,token_digest,session_id,actor_id,identity_version,issued_at,expires_at,revoked_at FROM weact_cms\.cms_owned_sessions WHERE token_digest = \$1 COLLATE "C" LIMIT 2$/);
  expect(call.sql).not.toContain(digest);
 });
 it('maps current opaque identity with native boolean only and bound exact actor',async()=>{
  const client=new FakeClient(one(identityRow()));
  await expect(new PostgresOwnedIdentityRepository(client).read(actor)).resolves.toEqual({actorId:actor,identityVersion:version,disabled:false});
  expect(client.calls[0]).toEqual({sql:'SELECT actor_id,identity_version,disabled FROM weact_cms.cms_owned_identities WHERE actor_id = $1 COLLATE "C" LIMIT 2',values:[actor]});
 });
 it.each(['session','identity'] as const)('returns missing %s only on a valid empty query receipt',async kind=>{
  const client=new FakeClient();await expect(kind==='session'?new PostgresOwnedSessionRepository(client).read(digest):new PostgresOwnedIdentityRepository(client).read(actor)).resolves.toBeNull();expect(client.calls).toHaveLength(1);
 });
 it.each([0,1,Number.MAX_SAFE_INTEGER])('accepts lossless epoch mapping for %s',async revoked=>{
  const row={...sessionRow(),expires_at:String(Number.MAX_SAFE_INTEGER),revoked_at:String(revoked)};
  await expect(new PostgresOwnedSessionRepository(new FakeClient(one(row))).read(digest)).resolves.toMatchObject({expiresAt:Number.MAX_SAFE_INTEGER,revokedAt:revoked});
 });
 it('accepts driver-configured safe numeric epoch values',async()=>{
  await expect(new PostgresOwnedSessionRepository(new FakeClient(one({...sessionRow(),issued_at:0,expires_at:2000,revoked_at:1000}))).read(digest)).resolves.toMatchObject({issuedAt:0,expiresAt:2000,revokedAt:1000});
 });
 it('does not normalize opaque keys or interpolate quote/SQL-like text',async()=>{
  const key=" principal'); DROP TABLE sessions;-- ",client=new FakeClient(one({...identityRow(),actor_id:key}));
  await expect(new PostgresOwnedIdentityRepository(client).read(key)).resolves.toMatchObject({actorId:key});expect(client.calls[0]!.values).toEqual([key]);expect(client.calls[0]!.sql).not.toContain(key);
 });
 it('preserves maximum Unicode opaque identity and empty authority defaults are not fabricated',async()=>{
  const key='😀'.repeat(128);await expect(new PostgresOwnedIdentityRepository(new FakeClient(one({...identityRow(),actor_id:key,disabled:true}))).read(key)).resolves.toEqual({actorId:key,identityVersion:version,disabled:true});
 });
 it.each(['','a'.repeat(64),'SHA256:'+'a'.repeat(64),'sha256:'+'A'.repeat(64),'sha256:'+'a'.repeat(63),digest+'\n',null,1])('rejects invalid digest %j before SQL',async input=>{
  const client=new FakeClient();await unavailable(new PostgresOwnedSessionRepository(client).read(input as string));expect(client.calls).toHaveLength(0);
 });
 it.each(['','a'.repeat(129),'😀'.repeat(129),'\ud800','x\n','x\u007f',null,1])('rejects invalid opaque actor %j before SQL',async input=>{
  const client=new FakeClient();await unavailable(new PostgresOwnedIdentityRepository(client).read(input as string));expect(client.calls).toHaveLength(0);
 });
 it.each(['-1','01','1.0','1e3','+1',' 1','1 ','1\n','9007199254740992',-1,1.5,NaN,Infinity,true,1n,undefined])('rejects noncanonical/unsafe epoch %s',async input=>{
  await unavailable(new PostgresOwnedSessionRepository(new FakeClient(one({...sessionRow(),issued_at:input}))).read(digest));
 });
 it.each([
  {source:'wordpress'},{token_digest:'sha256:'+'a'.repeat(64)},{session_id:id.toUpperCase()},{session_id:id+'\n'},{session_id:'38f33f09-bd4a-1f8b-a32b-b8e2f42c20be'},
  {actor_id:''},{identity_version:'v1'},{identity_version:version+'\n'},{expires_at:'0'},{expires_at:null},{revoked_at:''},{revoked_at:-1},{password:'not allowed'},
 ])('rejects malformed session column override %j',async override=>{
  await unavailable(new PostgresOwnedSessionRepository(new FakeClient(one({...sessionRow(),...override}))).read(digest));
 });
 it.each([{actor_id:'other'},{identity_version:'v1'},{disabled:'false'},{disabled:0},{disabled:null},{role:'admin'}])('rejects malformed/mismatched identity %j',async override=>{
  await unavailable(new PostgresOwnedIdentityRepository(new FakeClient(one({...identityRow(),...override}))).read(actor));
 });
 it.each(['source','token_digest','session_id','actor_id','identity_version','issued_at','expires_at','revoked_at'])('rejects missing session column %s',async key=>{
  const row:Record<string,unknown>=sessionRow();delete row[key];await unavailable(new PostgresOwnedSessionRepository(new FakeClient(one(row))).read(digest));
 });
 it.each(['actor_id','identity_version','disabled'])('rejects missing identity column %s',async key=>{
  const row:Record<string,unknown>=identityRow();delete row[key];await unavailable(new PostgresOwnedIdentityRepository(new FakeClient(one(row))).read(actor));
 });
 it.each([null,[],Object.create(sessionRow())])('rejects non-plain/inherited session rows',async row=>{await unavailable(new PostgresOwnedSessionRepository(new FakeClient(one(row))).read(digest));});
 it.each([null,{},[],{rows:null,rowCount:0},{rows:[],rowCount:null},{rows:[],rowCount:'0'},{rows:[],rowCount:1},{rows:[sessionRow()],rowCount:0},{rows:[sessionRow()],rowCount:true},{rows:[sessionRow(),sessionRow()],rowCount:2}])('rejects broken or duplicate query receipt %j',async response=>{
  await unavailable(new PostgresOwnedSessionRepository(new FakeClient(response)).read(digest));
 });
 it('rejects duplicate identities and never chooses the first enabled row',async()=>{
  await unavailable(new PostgresOwnedIdentityRepository(new FakeClient({rows:[identityRow(),{...identityRow(),disabled:true}],rowCount:2})).read(actor));
 });
 it('isolates database error details without retry, side effects or connection ownership',async()=>{
  const client=new FakeClient(null,new Error('password=private SQL table connection detail'));
  for(const repository of [new PostgresOwnedSessionRepository(client),new PostgresOwnedIdentityRepository(client)]){
   try{await repository.read(repository instanceof PostgresOwnedSessionRepository?digest:actor);throw new Error('must fail');}catch(error){expect(error).toBeInstanceOf(CmsSessionError);expect(String(error)).not.toContain('private');expect(error).not.toHaveProperty('cause');}
  }expect(client.calls).toHaveLength(2);expect(client.calls.every(call=>call.sql.startsWith('SELECT '))).toBe(true);
 });
 it('returns fresh detached values on every read without repository caching',async()=>{
  const row:Record<string,unknown>=sessionRow(),client=new FakeClient(one(row)),repo=new PostgresOwnedSessionRepository(client),first=await repo.read(digest);
  first!.actorId='caller changed';row.revoked_at='1000';
  await expect(repo.read(digest)).resolves.toMatchObject({actorId:actor,revokedAt:1000});expect(client.calls).toHaveLength(2);
 });
 it('composes real repositories and resolver with four current reads and no raw token sent to SQL',async()=>{
  const sessionClient=new FakeClient(one(sessionRow())),identityClient=new FakeClient(one(identityRow()));
  const resolver=new OwnedCmsSessionResolver({sessions:new PostgresOwnedSessionRepository(sessionClient),identities:new PostgresOwnedIdentityRepository(identityClient),now:()=>1000});
  await expect(resolver.resolve(token)).resolves.toEqual({actorId:actor,sessionId:id,expiresAt:2000,identityVersion:version});
  expect(sessionClient.calls.map(call=>call.values)).toEqual([[digest],[digest]]);expect(identityClient.calls.map(call=>call.values)).toEqual([[actor],[actor]]);expect(JSON.stringify([...sessionClient.calls,...identityClient.calls])).not.toContain(token);
  identityClient.response=one({...identityRow(),disabled:true});await expect(resolver.resolve(token)).rejects.toMatchObject({code:'AUTH_REQUIRED'});
 });
 it('resolver rejects a session revoked between adapter reads',async()=>{
  const client=new FakeClient(one(sessionRow())),query=client.query.bind(client);client.query=async(sql,values)=>{if(client.calls.length)client.response=one({...sessionRow(),revoked_at:'1000'});return query(sql,values);};
  await expect(new OwnedCmsSessionResolver({sessions:new PostgresOwnedSessionRepository(client),identities:new PostgresOwnedIdentityRepository(new FakeClient(one(identityRow()))),now:()=>1000}).resolve(token)).rejects.toMatchObject({code:'AUTH_REQUIRED'});
 });
 it('additive migration maps exact opaque frames without passwords, roles, WP identifiers or migration execution',()=>{
  const sql=readFileSync(resolve(process.cwd(),'../../db/migrations/20261011_002_owned_cms_sessions.sql'),'utf8');
  expect(sql).toMatch(/CREATE TABLE weact_cms\.cms_owned_identities/);expect(sql).toMatch(/actor_id text COLLATE "C" PRIMARY KEY/);expect(sql).toMatch(/identity_version text COLLATE "C" NOT NULL/);expect(sql).toMatch(/disabled boolean NOT NULL/);expect(sql).not.toMatch(/disabled boolean NOT NULL DEFAULT/);
  expect(sql).toMatch(/CREATE TABLE weact_cms\.cms_owned_sessions/);expect(sql).toMatch(/token_digest text COLLATE "C" PRIMARY KEY/);expect(sql).toMatch(/session_id uuid NOT NULL UNIQUE/);expect(sql).toMatch(/REFERENCES weact_cms\.cms_owned_identities\(actor_id\) ON DELETE RESTRICT/);
  expect(sql).toMatch(/expires_at > issued_at/);expect(sql).toMatch(/9007199254740991/);expect(sql).toMatch(/char_length\(actor_id\) BETWEEN 1 AND 128/);expect(sql).toMatch(/octet_length\(actor_id\) <= 512/);
  expect(sql).not.toMatch(/INSERT INTO|UPDATE |DELETE FROM|wp_users|password|CREATE ROLE|GRANT /i);
 });
});
