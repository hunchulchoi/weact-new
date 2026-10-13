import {CmsPublicationServiceError} from '@/application/owned-cms-publication-service';
import {describe,expect,it,vi} from 'vitest';
import {PostgresOwnedPublicationRepository} from '@/infrastructure/postgres-owned-publication-repository';

const id='f2b0c801-5708-4e0d-a242-5ac30103f760';
const draftRow={id,source:'next',status:'draft',resource:'stories.rescue',version:4,author_id:'actor-17',title:'구조 기록',body:'<p>안전</p>',created_at:'2026-10-10T00:00:00Z',updated_at:'2026-10-10T01:00:00Z'};
function pool(query:ReturnType<typeof vi.fn>){const client={query,release:vi.fn()};return {connect:vi.fn(async()=>client),client};}

describe('PostgresOwnedPublicationRepository',()=>{
 it('locks the current owned draft and inserts its immutable snapshot in one transaction',async()=>{
  const query=vi.fn(async(sql:string,_values?:readonly unknown[])=>{
   if(sql.includes('SELECT id,source,status,resource,version,author_id'))return {rows:[draftRow],rowCount:1};
   if(sql.includes('SELECT to_char(transaction_timestamp()'))return {rows:[{now:'2026-10-11T03:00:00Z'}],rowCount:1};
   if(sql.includes('INSERT INTO weact_cms.cms_owned_publications'))return {rows:[{content_id:id}],rowCount:1};
   return {rows:[],rowCount:0};
  });
  const {connect,client}=pool(query),repo=new PostgresOwnedPublicationRepository({connect} as never);
  await repo.transaction(async tx=>{
   await expect(tx.lockDraft(id)).resolves.toMatchObject({id,authorId:'actor-17',version:4,status:'draft'});
   await expect(tx.transactionTime()).resolves.toBe('2026-10-11T03:00:00Z');
   await expect(tx.insertPublication({contentId:id,resource:'stories.rescue',version:'sha256:'+'b'.repeat(64),title:'구조 기록',summary:'안전',document:{type:'doc',content:[]},omittedMedia:0,omittedLinks:0,publishedAt:'2026-10-11T03:00:00Z',modifiedAt:'2026-10-11T03:00:00Z',status:'published'})).resolves.toBe(true);
  });
  expect(query.mock.calls[0]?.[0]).toBe('BEGIN ISOLATION LEVEL READ COMMITTED');
  expect(query.mock.calls[1]?.[0]).toMatch(/FROM weact_cms\.cms_owned_drafts[\s\S]*FOR UPDATE/);
  expect(query.mock.calls[2]?.[0]).toMatch(/transaction_timestamp\(\)/);
  expect(query.mock.calls[3]?.[0]).toMatch(/INSERT INTO weact_cms\.cms_owned_publications/);
  expect(query.mock.calls[4]?.[0]).toBe('COMMIT');
  expect(client.release).toHaveBeenCalledOnce();
  expect(query.mock.calls[3]![0]).toMatch(/ON CONFLICT|DO UPDATE/i);
 });
 it('revokes by changing only status on the expected active immutable snapshot',async()=>{
  const query=vi.fn(async(sql:string,_values?:readonly unknown[])=>sql.includes('UPDATE weact_cms.cms_owned_publications')?{rows:[{content_id:id}],rowCount:1}:{rows:[],rowCount:0});
  const {connect}=pool(query),repo=new PostgresOwnedPublicationRepository({connect} as never);
  await repo.transaction(async tx=>expect(await tx.revokePublication(id,'sha256:'+'b'.repeat(64))).toBe(true));
  const [sql,values]=query.mock.calls[1]!;
  expect(sql).toMatch(/SET status\s*=\s*'revoked'/i);
  expect(sql).toMatch(/status\s*=\s*'published'/i);
  expect(sql).toMatch(/version\s*=\s*\$2/i);
  expect(sql).not.toMatch(/SET[\s\S]*(title|summary|document|resource|published_at|modified_at)/i);
  expect(values).toEqual([id,'sha256:'+'b'.repeat(64)]);
 });
 it('rolls back on a failed or conflicting insert and never retries the transaction callback',async()=>{
  const query=vi.fn(async(sql:string,_values?:readonly unknown[])=>{
   if(sql.includes('INSERT INTO weact_cms.cms_owned_publications'))return {rows:[],rowCount:0};
   return {rows:[draftRow],rowCount:1};
  });
  const {connect}=pool(query),repo=new PostgresOwnedPublicationRepository({connect} as never),callback=vi.fn(async tx=>{await tx.lockDraft(id);return tx.insertPublication({contentId:id,resource:'stories.rescue',version:'sha256:'+'b'.repeat(64),title:'x',summary:'',document:{type:'doc',content:[]},omittedMedia:0,omittedLinks:0,publishedAt:'2026-10-11T03:00:00Z',modifiedAt:'2026-10-11T03:00:00Z',status:'published'});});
  await expect(repo.transaction(callback)).resolves.toBe(false);
  expect(callback).toHaveBeenCalledOnce();
  expect(query.mock.calls.at(-1)?.[0]).toBe('COMMIT');
 });
 it('rolls back callback failures and returns generic storage failures',async()=>{
  const query=vi.fn(async(sql:string,_values?:readonly unknown[])=>sql==='BEGIN ISOLATION LEVEL READ COMMITTED'?{rows:[],rowCount:0}:Promise.reject(new Error('host=db.internal password=secret')));
  const {connect,client}=pool(query),repo=new PostgresOwnedPublicationRepository({connect} as never);
  await expect(repo.transaction(tx=>tx.lockDraft(id))).rejects.toMatchObject({code:'PUBLICATION_STORAGE_FAILURE'});
  expect(query.mock.calls[0]?.[0]).toBe('BEGIN ISOLATION LEVEL READ COMMITTED');
  expect(query.mock.calls[1]?.[0]).toMatch(/FROM weact_cms\.cms_owned_drafts[\s\S]*FOR UPDATE/);
  expect(query.mock.calls[2]?.[0]).toBe('ROLLBACK');
  expect(client.release).toHaveBeenCalledOnce();
 });
});

it('preserves an expected publication conflict after rolling back instead of reporting a storage outage',async()=>{
 const query=vi.fn(async()=>({rows:[],rowCount:0})),{connect,client}=pool(query),repo=new PostgresOwnedPublicationRepository({connect} as never),conflict=new CmsPublicationServiceError('CONFLICT');
 await expect(repo.transaction(async()=>{throw conflict;})).rejects.toBe(conflict);
 expect(query.mock.calls.at(-1)?.[0]).toBe('ROLLBACK');expect(client.release).toHaveBeenCalledOnce();
});
