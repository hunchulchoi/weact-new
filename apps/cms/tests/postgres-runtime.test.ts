import {afterEach,describe,expect,it,vi} from 'vitest';
import {createCmsPostgresRuntime,parseCmsPostgresConfig,type CmsPostgresConfig} from '../src/infrastructure/postgres-runtime';
import {Pool,type PoolClient} from 'pg';

const valid='postgresql://cms_user:s3cret@stage.devfor.link:5432/weact?sslmode=verify-full';
const config=(connectionString=valid):CmsPostgresConfig=>({connectionString,max:8,connectionTimeoutMillis:5000,idleTimeoutMillis:30000,applicationName:'weact-cms'});

describe('Next CMS PostgreSQL runtime',()=>{
 afterEach(()=>vi.restoreAllMocks());
 it('requires a dedicated WEACT_CMS_DATABASE_URL and never includes its value in errors',()=>{
  expect(()=>parseCmsPostgresConfig({})).toThrow('WEACT_CMS_DATABASE_URL');
  expect(()=>parseCmsPostgresConfig({WEACT_CMS_DATABASE_URL:'postgresql://private:secret@host/weact'})).toThrow();
  try{parseCmsPostgresConfig({WEACT_CMS_DATABASE_URL:'postgresql://private:secret@host/weact'});}catch(error){expect(String(error)).not.toContain('private');expect(String(error)).not.toContain('secret');}
 });
 it.each(['http://host/weact','postgres://u:p@localhost/weact?sslmode=require','postgres://u:p@127.0.0.1/weact?sslmode=require','postgres://u:p@stage.devfor.link/wordpress?sslmode=require','postgres://u:p@stage.devfor.link/weact'])('rejects unsafe or malformed database target %s',value=>{
  expect(()=>parseCmsPostgresConfig({WEACT_CMS_DATABASE_URL:value})).toThrow();
 });
 it.each(['sslmode=require','sslmode=verify-ca','sslmode=disable','sslmode=verify-full&sslmode=verify-full'])('requires PostgreSQL certificate and hostname verification: %s',mode=>{
  expect(()=>parseCmsPostgresConfig({WEACT_CMS_DATABASE_URL:`postgresql://user:secret@stage.devfor.link/weact?${mode}`})).toThrow();
 });
 it('allows plaintext only for the exact shared-network service with an explicit opt-in',()=>{
  const env={WEACT_CMS_DATABASE_URL:'postgresql://user:secret@postgres:5432/weact?sslmode=disable',WEACT_CMS_PG_INTERNAL_PLAINTEXT:'1'};
  expect(parseCmsPostgresConfig(env).connectionString).toBe(env.WEACT_CMS_DATABASE_URL);
  expect(()=>parseCmsPostgresConfig({...env,WEACT_CMS_PG_INTERNAL_PLAINTEXT:'0'})).toThrow();
  expect(()=>parseCmsPostgresConfig({...env,WEACT_CMS_DATABASE_URL:'postgresql://user:secret@stage.devfor.link/weact?sslmode=disable'})).toThrow();
  expect(()=>parseCmsPostgresConfig({...env,WEACT_CMS_DATABASE_URL:'postgresql://user:secret@postgres/weact?sslmode=verify-full'})).not.toThrow();
 });
 it('accepts a remote weact database and sets bounded pool defaults',()=>{
  const parsed=parseCmsPostgresConfig({WEACT_CMS_DATABASE_URL:valid});
  expect(parsed).toEqual(config());
  expect(()=>parseCmsPostgresConfig({WEACT_CMS_DATABASE_URL:valid,WEACT_CMS_PG_POOL_MAX:'0'})).toThrow();
  expect(()=>parseCmsPostgresConfig({WEACT_CMS_DATABASE_URL:valid,WEACT_CMS_PG_CONNECT_TIMEOUT_MS:'60001'})).toThrow();
 });
 it('wires all seven WP-free repositories to one actual pg Pool and closes it once',async()=>{
  const runtime=createCmsPostgresRuntime({env:{WEACT_CMS_DATABASE_URL:valid}});
  try{
   expect(runtime.pool).toBeInstanceOf(Pool);
   expect(runtime.drafts).toBeDefined();expect(runtime.sessions).toBeDefined();expect(runtime.identities).toBeDefined();expect(runtime.credentials).toBeDefined();expect(runtime.sessionLifecycle).toBeDefined();expect(runtime.publications).toBeDefined();expect(runtime.ownedDraftList).toBeDefined();
   expect(runtime.pool.options.connectionString).toBe(valid);
   expect(runtime.pool.options.max).toBe(8);
  }finally{await runtime.close();}
 });
 it('routes all repository operations through the same concrete pg pool',async()=>{
  const runtime=createCmsPostgresRuntime({env:{WEACT_CMS_DATABASE_URL:valid}}),queries:string[]=[];
  const query=async(sql:string)=>{queries.push(sql);return {rows:[],rowCount:0};};
  const client={query,release:()=>{queries.push('RELEASE');}} as unknown as PoolClient;
  const connectSpy=vi.spyOn(runtime.pool,'connect') as unknown as {mockImplementation(implementation:()=>Promise<PoolClient>):void};
  connectSpy.mockImplementation(async()=>client);
  vi.spyOn(runtime.pool,'query').mockImplementation(query as never);
  try{
   await expect(runtime.sessions.read(`sha256:${'a'.repeat(64)}`)).resolves.toBeNull();
   await expect(runtime.identities.read('actor-1')).resolves.toBeNull();
   await expect(runtime.credentials.read('staff')).resolves.toBeNull();
   await expect(runtime.drafts.transaction(tx=>tx.read('11111111-1111-4111-8111-111111111111'))).resolves.toBeNull();
   await expect(runtime.sessionLifecycle.transaction(tx=>tx.readIdentity('actor-1'))).resolves.toBeNull();
   await expect(runtime.publications.transaction(tx=>tx.lockDraft('11111111-1111-4111-8111-111111111111'))).resolves.toBeNull();
   await expect(runtime.ownedDraftList.listOwned('actor-1',10)).resolves.toEqual({items:[],hasMore:false});
   expect(queries.filter(sql=>sql!=='RELEASE')).toEqual(expect.arrayContaining([
    expect.stringContaining('FROM weact_cms.cms_owned_sessions'),
    expect.stringContaining('FROM weact_cms.cms_owned_identities'),
    expect.stringContaining('FROM weact_cms.cms_owned_accounts'),
    'BEGIN ISOLATION LEVEL READ COMMITTED',
    expect.stringContaining('FROM weact_cms.cms_owned_drafts'),
    expect.stringContaining('FROM weact_cms.cms_owned_drafts d'),
    'COMMIT',
   ]));
   expect(queries.filter(sql=>sql==='RELEASE')).toHaveLength(3);
  }finally{await runtime.close();}
 });
 it('uses a pool adapter that releases checked-out clients even when repository work fails',async()=>{
  const calls:string[]=[];
  const runtime=createCmsPostgresRuntime({env:{WEACT_CMS_DATABASE_URL:valid}});
  const client={query:async(sql:string)=>{calls.push(sql);return {rows:[],rowCount:0};},release:()=>{calls.push('RELEASE');}} as unknown as PoolClient;
  const connectSpy=vi.spyOn(runtime.pool,'connect') as unknown as {mockImplementation(implementation:()=>Promise<PoolClient>):void};
  connectSpy.mockImplementation(async()=>client);
  try{
   await expect(runtime.drafts.transaction(async()=>{throw new Error('callback');})).rejects.toThrow('callback');
   expect(calls).toEqual(['BEGIN ISOLATION LEVEL READ COMMITTED','ROLLBACK','RELEASE']);
  }finally{await runtime.close();}
 });
});
