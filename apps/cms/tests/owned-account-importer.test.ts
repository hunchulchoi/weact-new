import {describe,expect,it,vi} from 'vitest';
import {parseOwnedAccountImportBatch,PostgresOwnedAccountImporter} from '@/infrastructure/postgres-owned-account-importer';

const account={actorId:'legacy-user:7',login:'weact-admin',passwordHash:'$P$B123456789012345678901234567890.',hashProfile:'wordpress-core',disabled:false,roles:['administrator'],capabilities:{read:true},policy:{version:1,resources:{'stories.rescue':{view:true,fullRead:true,create:true,edit:true,delete:true,publish:true},'stories.press':{view:true,fullRead:true,create:true,edit:true,delete:true,publish:true}},accounts:{create:true,delete:true}}};
const batch={version:1,records:[account]};

describe('Postgres owned-account migration',()=>{
 it('preserves explicit legacy credentials and policy in one insert-only transaction',async()=>{
  const identityVersion=parseOwnedAccountImportBatch(batch).records[0]!.identityVersion;
  const imported=parseOwnedAccountImportBatch(batch).records[0]!;
  const client={query:vi.fn(async(sql:string,_values?:readonly unknown[])=>({rows:sql.includes('cms_owned_identities')?[{actor_id:account.actorId,identity_version:identityVersion,disabled:false}]:[{actor_id:account.actorId}],rowCount:1})),release:vi.fn()};
  const pool={connect:vi.fn(async()=>client)},importer=new PostgresOwnedAccountImporter(pool as never);
  await expect(importer.import(batch)).resolves.toEqual({inserted:1,replayed:0});
  expect(client.query.mock.calls.map(([sql])=>sql.trim().split(/\s+/)[0])).toEqual(['BEGIN','INSERT','INSERT','COMMIT']);
  expect(client.query.mock.calls[1]?.[0]).toContain('ON CONFLICT DO NOTHING');
  expect(client.query.mock.calls[2]?.[0]).toContain('ON CONFLICT DO NOTHING');
  expect(client.query.mock.calls[2]?.[1]).toContain(account.passwordHash);
  expect(client.query.mock.calls[2]?.[1]).toContain(JSON.stringify(imported.policy));
 });

 it('accepts an exact account replay without changing either identity or account rows',async()=>{
  const imported=parseOwnedAccountImportBatch(batch).records[0]!;
  const client={query:vi.fn(async(sql:string)=>{
   if(sql==='BEGIN'||sql==='COMMIT')return {rows:[],rowCount:null};
   if(sql.includes('INSERT INTO weact_cms.cms_owned_identities'))return {rows:[],rowCount:0};
   if(sql.startsWith('SELECT actor_id,identity_version,disabled'))return {rows:[{actor_id:imported.actorId,identity_version:imported.identityVersion,disabled:imported.disabled}],rowCount:1};
   if(sql.includes('INSERT INTO weact_cms.cms_owned_accounts'))return {rows:[],rowCount:0};
   if(sql.startsWith('SELECT actor_id,login,password_hash'))return {rows:[{actor_id:imported.actorId,login:imported.login,password_hash:imported.passwordHash,hash_profile:imported.hashProfile,identity_version:imported.identityVersion,disabled:imported.disabled,roles:imported.roles,capabilities:imported.capabilities,cms_policy:imported.policy}],rowCount:1};
   throw new Error('Unexpected account import query');
  }),release:vi.fn()};
  const pool={connect:vi.fn(async()=>client)},importer=new PostgresOwnedAccountImporter(pool as never);
  await expect(importer.import(batch)).resolves.toEqual({inserted:0,replayed:1});
  expect(client.query.mock.calls.map(([sql])=>sql.trim().split(/\s+/)[0])).toEqual(['BEGIN','INSERT','SELECT','INSERT','SELECT','COMMIT']);
 });

 it('validates before connecting and rejects ambiguous account identities',()=>{
  expect(()=>parseOwnedAccountImportBatch({version:1,records:[account,{...account,actorId:'legacy-user:8'}]})).toThrow();
  expect(()=>parseOwnedAccountImportBatch({version:1,records:[{...account,hashProfile:'wordpress'}]})).toThrow();
 });

 it('rolls back when an existing identity or account differs',async()=>{
  const client={query:vi.fn(async(sql:string)=>({rows:sql==='BEGIN'?[]:[],rowCount:sql==='BEGIN'?null:0})),release:vi.fn()};
  const pool={connect:vi.fn(async()=>client)},importer=new PostgresOwnedAccountImporter(pool as never);
  await expect(importer.import(batch)).rejects.toMatchObject({code:'SOURCE_UNAVAILABLE'});
  expect(client.query.mock.calls.at(-1)?.[0]).toBe('ROLLBACK');
 });
});
