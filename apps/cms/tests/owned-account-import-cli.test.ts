import {createHash} from 'node:crypto';
import {chmod,mkdtemp,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {afterEach,describe,expect,it,vi} from 'vitest';
import {runOwnedAccountImport} from '@/scripts/import-owned-accounts';
import {parseOwnedAccountImportBatch} from '@/infrastructure/postgres-owned-account-importer';

const account={actorId:'legacy-user:7',login:'weact-admin',passwordHash:'$P$B123456789012345678901234567890.',hashProfile:'wordpress-core',disabled:false,roles:['administrator'],capabilities:{read:true},policy:{version:1,resources:{'stories.rescue':{view:true,fullRead:true,create:true,edit:true,delete:true,publish:true}},accounts:{create:true,delete:true}}};
const batch={version:1,records:[account]},dbUrl='postgresql://weact_cms:secret@stage-postgres.devfor.link/weact?sslmode=verify-full';
let directory:string;
afterEach(async()=>{if(directory)await rm(directory,{recursive:true,force:true});});

describe('WP-free account provisioning command',()=>{
 it('imports only an explicit private offline account manifest into verified PostgreSQL',async()=>{
  directory=await mkdtemp(join(tmpdir(),'weact-cms-accounts-'));
  const file=join(directory,'accounts.json');await writeFile(file,JSON.stringify(batch),{mode:0o600});await chmod(file,0o600);
  const identityVersion=parseOwnedAccountImportBatch(batch).records[0]!.identityVersion;
  const query=vi.fn(async(sql:string)=>({rows:sql.includes('cms_owned_identities')?[{actor_id:account.actorId,identity_version:identityVersion,disabled:false}]:[{actor_id:account.actorId}],rowCount:1}));
  const client={query,release:vi.fn()},pool={connect:vi.fn(async()=>client),end:vi.fn(async()=>{})},open=vi.fn(()=>pool);
  await expect(runOwnedAccountImport({file,reviewDigest:'sha256:'+createHash('sha256').update(JSON.stringify(batch)).digest('hex'),env:{WEACT_CMS_DATABASE_URL:dbUrl},openPool:open})).resolves.toEqual({inserted:1,replayed:0,records:1});
  expect(query.mock.calls.map(([sql])=>sql.trim().split(/\s+/)[0])).toEqual(['BEGIN','INSERT','INSERT','COMMIT']);
  expect(pool.end).toHaveBeenCalledOnce();
 });

 it('rejects group-readable hash exports before opening PostgreSQL',async()=>{
  directory=await mkdtemp(join(tmpdir(),'weact-cms-accounts-'));
  const file=join(directory,'accounts.json');await writeFile(file,JSON.stringify(batch),{mode:0o644});await chmod(file,0o644);
  const open=vi.fn();
  await expect(runOwnedAccountImport({file,reviewDigest:'sha256:'+createHash('sha256').update(JSON.stringify(batch)).digest('hex'),env:{WEACT_CMS_DATABASE_URL:dbUrl},openPool:open})).rejects.toThrow();
  expect(open).not.toHaveBeenCalled();
 });
});
