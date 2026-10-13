import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {describe,expect,it,vi} from 'vitest';
import {PostgresDraftRepository,type DraftSqlClient,type DraftSqlPool,type DraftSqlResult} from '../src/infrastructure/postgres-draft-repository';
import {OwnedCmsDraftService} from '../src/application/cms-draft-service';
import type {DraftMutationReceipt,DraftRevision,OwnedCmsDraft} from '../src/contracts/owned-cms-draft';

type QueryCall={sql:string;values:readonly unknown[]};
class FakeClient implements DraftSqlClient{
 calls:QueryCall[]=[];events:string[]=[];responses:Array<{rows:unknown[];rowCount:number|null}>=[];failures:Array<Error|null>=[];commitError:Error|null=null;
 async query<Row extends Record<string,unknown>=Record<string,unknown>>(sql:string,values:readonly unknown[]=[]):Promise<DraftSqlResult<Row>>{
  this.calls.push({sql,values});this.events.push(sql.trim().split(/\s+/).slice(0,2).join(' '));
  if(/^COMMIT/i.test(sql)&&this.commitError)throw this.commitError;
  const failure=this.failures.shift();if(failure)throw failure;
  const response=this.responses.shift()??{rows:[],rowCount:0};return response as DraftSqlResult<Row>;
 }
 release(){this.events.push('RELEASE');}
}
class FakePool implements DraftSqlPool{
 constructor(readonly client:FakeClient){}
 async connect(){return this.client;}
}
const id='f4d313a1-cb2d-4f6f-8efc-5b1c826e60e9',mutationId='6cdacbb4-324f-4cc4-8fe7-7b75dc1af303';
const draft:OwnedCmsDraft={id,source:'next',status:'draft',resource:'stories.rescue',version:1,authorId:'actor:7',title:'초안',body:'<p>private</p>',createdAt:'2026-10-11T01:02:03Z',updatedAt:'2026-10-11T01:02:03Z'};
const revision:DraftRevision={mutationId,draftId:id,version:1,actorId:'actor:7',before:null,after:draft};
const receipt:DraftMutationReceipt={mutationId,actorId:'actor:7',operation:'create',resource:'stories.rescue',draftId:id,beforeVersion:null,afterVersion:1,requestHash:'sha256:'+'a'.repeat(64),draftDigest:'sha256:'+'b'.repeat(64)};
const draftRow={id,source:'next',status:'draft',resource:'stories.rescue',version:'1',author_id:'actor:7',title:'초안',body:'<p>private</p>',created_at:'2026-10-11T01:02:03Z',updated_at:'2026-10-11T01:02:03Z'};
const createRepository=(client=new FakeClient())=>({client,repository:new PostgresDraftRepository(new FakePool(client))});

describe('PostgresDraftRepository offline adapter',()=>{
 it('commits once after callback success and never replays the callback',async()=>{
  const {client,repository}=createRepository();let callbacks=0;
  await expect(repository.transaction(async()=>{callbacks++;return 'ok';})).resolves.toBe('ok');
  expect(callbacks).toBe(1);expect(client.events).toEqual(['BEGIN ISOLATION','COMMIT','RELEASE']);
  expect(client.calls[0]?.sql).toMatch(/BEGIN ISOLATION LEVEL READ COMMITTED/i);
 });
 it('rolls back all callback failures and does not commit or retry',async()=>{
  const {client,repository}=createRepository(),failure=new Error('private callback');let callbacks=0;
  await expect(repository.transaction(async()=>{callbacks++;throw failure;})).rejects.toBe(failure);
  expect(callbacks).toBe(1);expect(client.events).toEqual(['BEGIN ISOLATION','ROLLBACK','RELEASE']);
 });
 it('rolls back a partial write when a later unique constraint aborts the callback',async()=>{
  const {client,repository}=createRepository(),constraint=new Error('duplicate key');Object.assign(constraint,{code:'23505'});
  client.responses=[{rows:[],rowCount:null},{rows:[{id}],rowCount:1}];client.failures=[null,null,constraint];
  await expect(repository.transaction(async tx=>{expect(await tx.insert(draft)).toBe(true);await tx.appendRevision(revision);})).rejects.toMatchObject({code:'DRAFT_UNIQUE_CONFLICT'});
  expect(client.calls.filter(call=>/INSERT INTO/.test(call.sql))).toHaveLength(2);
  expect(client.events).toEqual(['BEGIN ISOLATION','INSERT INTO','INSERT INTO','ROLLBACK','RELEASE']);
 });
 it('serializes an absent draft ID before the parameterized locked read',async()=>{
  const {client,repository}=createRepository();client.responses=[{rows:[],rowCount:null},{rows:[],rowCount:null},{rows:[],rowCount:null}];
  await repository.transaction(tx=>tx.read(id));
  const [lock,read]=client.calls.slice(1);
  expect(lock?.sql).toMatch(/pg_advisory_xact_lock\(hashtext\(\$1\),\s*hashtext\(\$2\)\)/i);expect(lock?.values).toEqual(['weact.cms.draft',id]);
  expect(read?.sql).toMatch(/FROM\s+weact_cms\.cms_owned_drafts\s+WHERE\s+id\s*=\s*\$1[\s\S]*FOR UPDATE/i);expect(read?.values).toEqual([id]);
 });
 it('serializes absent actor-scoped mutation/revision keys before selecting them',async()=>{
  const {client,repository}=createRepository();client.responses=Array.from({length:5},()=>({rows:[],rowCount:null}));
  await repository.transaction(async tx=>{await tx.readMutation('actor:7',mutationId);await tx.readRevision('actor:7',mutationId);});
  expect(client.calls.slice(1,5).map(call=>call.values)).toEqual([
   ['weact.cms.mutation',JSON.stringify(['actor:7',mutationId])],['actor:7',mutationId],
   ['weact.cms.mutation',JSON.stringify(['actor:7',mutationId])],['actor:7',mutationId],
  ]);
  expect(client.calls[2]?.sql).toMatch(/FROM\s+weact_cms\.cms_owned_draft_mutation_receipts/i);
  expect(client.calls[4]?.sql).toMatch(/FROM\s+weact_cms\.cms_owned_draft_revisions/i);
 });
 it('maps locked draft, revision snapshots and actor-scoped receipt rows exactly',async()=>{
  const {client,repository}=createRepository();client.responses=[
   {rows:[],rowCount:null},
   {rows:[],rowCount:null},{rows:[draftRow],rowCount:1},
   {rows:[],rowCount:null},{rows:[{actor_id:'actor:7',mutation_id:mutationId,draft_id:id,version:'1',before_snapshot:null,after_snapshot:draft}],rowCount:1},
   {rows:[],rowCount:null},{rows:[{actor_id:'actor:7',mutation_id:mutationId,operation:'create',resource:'stories.rescue',draft_id:id,before_version:null,after_version:'1',request_hash:receipt.requestHash,draft_digest:receipt.draftDigest}],rowCount:1},
  ];
  await repository.transaction(async tx=>{
   await expect(tx.read(id)).resolves.toEqual(draft);
   await expect(tx.readRevision('actor:7',mutationId)).resolves.toEqual(revision);
   await expect(tx.readMutation('actor:7',mutationId)).resolves.toEqual(receipt);
  });
 });
 it('integrates authenticated detail read as a parameterized read-only transaction',async()=>{
  const {client,repository}=createRepository();client.responses=[{rows:[],rowCount:null},{rows:[],rowCount:null},{rows:[draftRow],rowCount:1},{rows:[],rowCount:null}];
  const authorize=vi.fn(async()=>({actorId:'actor:7',version:'sha256:'+'c'.repeat(64)}));
  const service=new OwnedCmsDraftService({authority:{authorize},repository});
  await expect(service.read({resource:'stories.rescue',id})).resolves.toEqual(draft);
  expect(authorize.mock.calls).toEqual(Array.from({length:4},()=>['read','stories.rescue',id]));
  expect(client.calls.map(call=>call.sql.trim().split(/\s+/)[0].toUpperCase())).toEqual(['BEGIN','SELECT','SELECT','COMMIT']);
  expect(client.calls[2]?.sql).toMatch(/FROM\s+weact_cms\.cms_owned_drafts\s+WHERE\s+id\s*=\s*\$1\s+AND deleted_at IS NULL\s+FOR UPDATE/i);
  expect(client.calls[2]?.values).toEqual([id]);
  expect(client.calls.every(call=>!/(?:INSERT|UPDATE|DELETE)\s+(?:INTO\s+)?weact_cms/i.test(call.sql))).toBe(true);
 });
 it('uses parameterized insert and version-guarded CAS and reports affected-row conflicts',async()=>{
  const {client,repository}=createRepository();client.responses=[{rows:[],rowCount:null},{rows:[],rowCount:0},{rows:[],rowCount:0}];
  await repository.transaction(async tx=>{
   await expect(tx.insert({...draft,title:"x'); DROP TABLE cms_owned_drafts;--"})).resolves.toBe(false);
   await expect(tx.compareAndSet(0,{...draft,version:2,body:'raw $1'})).resolves.toBe(false);
  });
  const insert=client.calls.find(call=>/INSERT INTO/.test(call.sql))!,cas=client.calls.find(call=>/UPDATE weact_cms/.test(call.sql))!;
  expect(insert.sql).not.toContain("DROP TABLE");expect(insert.values).toContain("x'); DROP TABLE cms_owned_drafts;--");
  expect(cas.sql).toMatch(/WHERE\s+id\s*=\s*\$1\s+AND\s+version\s*=\s*\$11/i);expect(cas.values).toEqual([id,'next','draft','stories.rescue',2,'actor:7','초안','raw $1',draft.createdAt,draft.updatedAt,0]);
  expect(cas.sql).not.toContain('raw $1');
 });
 it('reports success only when the insert/CAS affects exactly one row',async()=>{
  const {client,repository}=createRepository();client.responses=[{rows:[],rowCount:null},{rows:[{id}],rowCount:1},{rows:[{id}],rowCount:1}];
  await repository.transaction(async tx=>{
   expect(await tx.insert(draft)).toBe(true);
   expect(await tx.compareAndSet(1,{...draft,version:2,updatedAt:'2026-10-11T01:02:04Z'})).toBe(true);
  });
 });
 it('writes revision and receipt snapshots with unique scoped-key conflict reporting',async()=>{
  const {client,repository}=createRepository();client.responses=[{rows:[],rowCount:null},{rows:[],rowCount:1}];client.failures=[null,null,new Error('23505')];
  const duplicate=client.failures[2]!;Object.assign(duplicate,{code:'23505'});
  await repository.transaction(async tx=>{
   await tx.appendRevision(revision);
   await expect(tx.recordMutation(receipt)).rejects.toMatchObject({code:'DRAFT_UNIQUE_CONFLICT'});
  });
  const history=client.calls.find(call=>/cms_owned_draft_revisions/.test(call.sql))!,mutation=client.calls.find(call=>/cms_owned_draft_mutation_receipts/.test(call.sql))!;
  expect(history.sql).toMatch(/INSERT INTO\s+weact_cms\.cms_owned_draft_revisions/i);expect(history.values).toEqual([id,1,mutationId,'actor:7',null,JSON.stringify(draft)]);
  expect(mutation.sql).toMatch(/INSERT INTO\s+weact_cms\.cms_owned_draft_mutation_receipts/i);expect(mutation.values).toEqual([mutationId,'actor:7','create','stories.rescue',id,null,1,receipt.requestHash,receipt.draftDigest]);
 });
 it('defines service-owned UUID uniqueness, draft/version history, actor-scoped idempotency and absent-key indexes',()=>{
  const migration=readFileSync(resolve(process.cwd(),'../../db/migrations/20261011_001_owned_cms_drafts.sql'),'utf8');
  expect(migration).toMatch(/CREATE TABLE\s+weact_cms\.cms_owned_drafts/i);expect(migration).toMatch(/id uuid PRIMARY KEY/i);
  expect(migration).toMatch(/created_at timestamptz NOT NULL,\s*updated_at timestamptz NOT NULL,\s*CHECK \(updated_at >= created_at\)/i);
  expect(migration).toMatch(/CREATE TABLE\s+weact_cms\.cms_owned_draft_revisions/i);expect(migration).toMatch(/PRIMARY KEY\s*\(draft_id,\s*version\)/i);expect(migration).toMatch(/UNIQUE\s*\(actor_id,\s*mutation_id\)/i);
  expect(migration).toMatch(/CREATE TABLE\s+weact_cms\.cms_owned_draft_mutation_receipts/i);expect(migration).toMatch(/PRIMARY KEY\s*\(actor_id,\s*mutation_id\)/i);expect(migration).toMatch(/UNIQUE\s*\(draft_id,\s*after_version\)/i);expect(migration).toMatch(/before_version IS NOT NULL/i);
 });
 it('does not attempt rollback after an ambiguous commit rejection and never retries',async()=>{
  const {client,repository}=createRepository();client.commitError=new Error('connection lost after commit');let callbacks=0;
  await expect(repository.transaction(async()=>{callbacks++;return 'ok';})).rejects.toThrow('connection lost after commit');
  expect(callbacks).toBe(1);expect(client.events).toEqual(['BEGIN ISOLATION','COMMIT','RELEASE']);
 });
});
