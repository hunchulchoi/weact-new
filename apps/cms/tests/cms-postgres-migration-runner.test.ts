import {describe,expect,it,vi} from 'vitest';
import {applyCmsPostgresMigrations,type CmsMigrationClient,type CmsMigrationFile,type CmsMigrationPool} from '../src/infrastructure/cms-postgres-migration-runner';
import {readFileSync,readdirSync} from 'node:fs';
import {resolve} from 'node:path';
import {runCmsPostgresMigrations} from '../src/scripts/migrate-cms-postgres';

const migration=(name:string,body:string):CmsMigrationFile=>({name,sql:`-- migration ${name}\nBEGIN;\n${body}\nCOMMIT;\n`});
function fakePool(database='weact',existing=new Map<string,string>(),failBody?:string){
 const applied=existing,queries:string[]=[],release=vi.fn();
 const client:CmsMigrationClient={release,async query<Row extends Record<string,unknown>>(sql:string,values:readonly unknown[]=[]){
  queries.push(sql);
  if(sql.includes('SELECT current_database()'))return {rows:[{database} as unknown as Row]};
  if(sql.includes('SELECT checksum FROM weact_cms.cms_schema_migrations')){const checksum=applied.get(String(values[0]));return {rows:checksum===undefined?[]:[{checksum} as unknown as Row]};}
  if(sql.startsWith('INSERT INTO weact_cms.cms_schema_migrations')){applied.set(String(values[0]),String(values[1]));return {rows:[]};}
  if(failBody&&sql.includes(failBody))throw new Error('synthetic SQL failure');
  return {rows:[]};
 }};
 const pool:CmsMigrationPool={connect:async()=>client};
 return {pool,queries,applied,release};
}

describe('dedicated PostgreSQL schema migration runner',()=>{
 it('applies sorted wrapped migration files and records content checksums atomically',async()=>{
  const first=migration('20261011_001_owned_cms_drafts.sql','CREATE TABLE weact_cms.first_table (id integer);');
  const second=migration('20261011_002_owned_cms_sessions.sql','CREATE TABLE weact_cms.second_table (id integer);');
  const db=fakePool();
  await expect(applyCmsPostgresMigrations(db.pool,[second,first])).resolves.toEqual({applied:2,skipped:0});
  expect(db.queries.indexOf('CREATE TABLE weact_cms.first_table (id integer);')).toBeLessThan(db.queries.indexOf('CREATE TABLE weact_cms.second_table (id integer);'));
  expect(db.applied.get(first.name)).toMatch(/^sha256:[a-f0-9]{64}$/);
  expect(db.applied.get(second.name)).toMatch(/^sha256:[a-f0-9]{64}$/);
  expect(db.queries.filter(sql=>sql==='BEGIN')).toHaveLength(2);
  expect(db.queries.filter(sql=>sql==='COMMIT')).toHaveLength(2);
  expect(db.release).toHaveBeenCalledOnce();
 });

 it('refuses a non-weact database before schema or table writes',async()=>{
  const db=fakePool('wordpress');
  await expect(applyCmsPostgresMigrations(db.pool,[migration('20261011_001_owned_cms_drafts.sql','CREATE TABLE weact_cms.x (id integer);')])).rejects.toThrow('dedicated weact database');
  expect(db.queries).toEqual(['SELECT current_database() AS database']);
 });

 it('skips exact replays but refuses edited migrations already in history',async()=>{
  const file=migration('20261011_001_owned_cms_drafts.sql','CREATE TABLE weact_cms.x (id integer);');
  const db=fakePool();
  await expect(applyCmsPostgresMigrations(db.pool,[file])).resolves.toEqual({applied:1,skipped:0});
  await expect(applyCmsPostgresMigrations(db.pool,[file])).resolves.toEqual({applied:0,skipped:1});
  const appliedBodies=db.queries.filter(sql=>sql==='CREATE TABLE weact_cms.x (id integer);').length;
  const changed=migration(file.name,'CREATE TABLE weact_cms.x (id text);');
  await expect(applyCmsPostgresMigrations(db.pool,[changed])).rejects.toThrow('migration checksum mismatch');
  expect(db.queries.filter(sql=>sql==='CREATE TABLE weact_cms.x (id integer);')).toHaveLength(appliedBodies);
 });

 it('rolls back schema changes when a migration body fails',async()=>{
  const file=migration('20261011_001_owned_cms_drafts.sql','CREATE TABLE weact_cms.x (id integer);');
  const db=fakePool('weact',new Map(), 'CREATE TABLE weact_cms.x');
  await expect(applyCmsPostgresMigrations(db.pool,[file])).rejects.toThrow('migration failed');
  expect(db.queries.at(-1)).toBe('ROLLBACK');
  expect(db.applied.size).toBe(0);
 });

 it('loads every checked-in SQL migration using the dedicated, verify-full connection config',async()=>{
  const directory=resolve(process.cwd(),'../../db/migrations'),db=fakePool(),end=vi.fn(async()=>{});
  const pool=Object.assign(db.pool,{end});
  const result=await runCmsPostgresMigrations({directory,env:{WEACT_CMS_DATABASE_URL:'postgresql://cms:private@stage.devfor.link:5432/weact?sslmode=verify-full'},openPool:connectionString=>{
   expect(connectionString).toContain('sslmode=verify-full');return pool;
  }});
  const count=readdirSync(directory).filter(name=>/^\d{8}_\d{3}_[a-z0-9_]+\.sql$/.test(name)).length;
  expect(result).toEqual({applied:count,skipped:0});expect(db.applied.size).toBe(count);expect(end).toHaveBeenCalledOnce();
 });

 it('rejects malformed migration catalogs before connecting',async()=>{
  for(const files of [
   [migration('bad.sql','SELECT 1;')],
   [migration('20261011_001_owned_cms_drafts.sql','SELECT 1;'),migration('20261011_001_owned_cms_drafts.sql','SELECT 2;')],
  ]){
   const db=fakePool();
   await expect(applyCmsPostgresMigrations(db.pool,files)).rejects.toThrow();
   expect(db.queries).toEqual([]);
  }
 });

 it('keeps all migration Unicode escapes representable in PostgreSQL text',()=>{
  const directory=resolve(process.cwd(),'../../db/migrations');
  const files=readdirSync(directory).filter(name=>/^\d{8}_\d{3}_[a-z0-9_]+\.sql$/.test(name));
  for(const file of files){
   const sql=readFileSync(resolve(directory,file),'utf8');
   expect(sql,`migration ${file}`).not.toContain(String.raw`U&'[\0000`);
  }
  const popup=readFileSync(resolve(directory,'20261011_008_owned_cms_popups.sql'),'utf8');
  expect(popup).toContain(String.raw`U&'[\0001-\001F\007F]'`);
 });
});
