import {afterEach,describe,expect,it,vi} from 'vitest';
import {readFileSync,readdirSync} from 'node:fs';
import {resolve} from 'node:path';

const state=vi.hoisted(()=>({query:vi.fn(),release:vi.fn()}));
vi.mock('../src/server/cms-postgres-runtime',()=>({cmsPostgresRuntime:()=>({pool:{connect:async()=>({query:state.query,release:state.release})}})}));
import {ownedCmsReadinessRuntime,REQUIRED_OWNED_CMS_SCHEMA_TABLES} from '../src/server/owned-cms-readiness-runtime';

afterEach(()=>{state.query.mockReset();state.release.mockReset();});

describe('Next CMS PostgreSQL readiness schema inventory',()=>{
 it('requires every table defined by the current application migrations',()=>{
  const directory=resolve(process.cwd(),'../../db/migrations');
  const migrationTables=new Set(readdirSync(directory).filter(name=>name.endsWith('.sql')).flatMap(name=>
   [...readFileSync(resolve(directory,name),'utf8').matchAll(/CREATE TABLE weact_cms\.([a-z0-9_]+)/g)].map(match=>match[1]!),
  ));
  expect(REQUIRED_OWNED_CMS_SCHEMA_TABLES).toHaveLength(migrationTables.size);
  expect(new Set(REQUIRED_OWNED_CMS_SCHEMA_TABLES)).toEqual(migrationTables);
 });

 it('opens read-only, checks every required table and always closes the connection',async()=>{
  state.query.mockImplementation(async(sql:string)=>{
   if(sql.includes('SELECT current_database()'))return {rowCount:1,rows:[{dedicated_database:true,required_tables:Array(REQUIRED_OWNED_CMS_SCHEMA_TABLES.length).fill(true)}]};
   return {rowCount:null,rows:[]};
  });
  await expect(ownedCmsReadinessRuntime.probe()).resolves.toBe(true);
  expect(state.query.mock.calls.map(([sql])=>sql)).toEqual(['BEGIN READ ONLY',"SET LOCAL statement_timeout = '2000ms'",expect.stringContaining('current_database()'),'ROLLBACK']);
  for(const table of REQUIRED_OWNED_CMS_SCHEMA_TABLES)expect(state.query.mock.calls[2]?.[0]).toContain(`to_regclass('weact_cms.${table}')`);
  expect(state.release).toHaveBeenCalledOnce();
 });

 it('reports unavailable if a single migration-owned table is missing',async()=>{
  const tables=Array(REQUIRED_OWNED_CMS_SCHEMA_TABLES.length).fill(true);tables[REQUIRED_OWNED_CMS_SCHEMA_TABLES.length-1]=false;
  state.query.mockImplementation(async(sql:string)=>sql.includes('SELECT current_database()')?{rowCount:1,rows:[{dedicated_database:true,required_tables:tables}]}:{rowCount:null,rows:[]});
  await expect(ownedCmsReadinessRuntime.probe()).resolves.toBe(false);
 });
});
