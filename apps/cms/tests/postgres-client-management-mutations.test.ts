import {describe,it,expect,vi} from 'vitest';
import {PostgresClientManagementRepository} from '../src/infrastructure/postgres-client-management-repository';
import type {ClientManagementSqlClient} from '../src/infrastructure/postgres-client-management-repository';
import type {ClientAccountChangeInput} from '../src/contracts/client-account-change';
import type {ClientPermissionChangeInput} from '../src/contracts/client-permission-change';
import {CLIENT_PERMISSION_RESOURCES,clientPermissionIsPage,type ClientPermissionResourceId} from '../src/contracts/client-permissions';
import {clientAccountsValue} from '../src/contracts/client-account-values';
import {clientPermissionsValue} from '../src/contracts/client-permission-values';
import {verifyWordPressPassword} from '../src/infrastructure/wordpress-password-hash';

const hash='$wp$2y$05$Snn4FB.iUFaOD8aKfG7M3uIyXoqYrqA73YOzGiryVPPvEBX1HJvSa',password='합성 암호 🐾';
const now=new Date('2026-10-12T00:00:00Z');
const admin={actor_id:'10',login:'maintainer',display_name:null,password_hash:hash,hash_profile:'wordpress-core',identity_version:'sha256:'+'a'.repeat(64),roles:['administrator'],capabilities:{manage_options:true,read:true},cms_policy:null,disabled:false};
const client={actor_id:'20',login:'client.one',display_name:'기존 담당자',password_hash:hash,hash_profile:'wordpress-core',identity_version:'sha256:'+'b'.repeat(64),roles:['weact_client'],capabilities:{read:true},cms_policy:{version:1,resources:{'stories.rescue':{view:true,edit:true}},accounts:{create:false,delete:false},donations:true},disabled:false};
function fakePool(seed:Record<string,unknown>[]=[admin,client]){
 let rows=structuredClone(seed) as Record<string,unknown>[],receiptRows:Record<string,unknown>[]=[];const txQueries:string[]=[],revisions:unknown[][]=[],receipts:unknown[][]=[];
 const query=vi.fn(async(sql:string,values:readonly unknown[]=[])=>{
  txQueries.push(sql);
  if(sql==='BEGIN'||sql==='COMMIT'||sql==='ROLLBACK')return {rows:[],rowCount:0};
  if(sql.includes('pg_advisory_xact_lock'))return {rows:[{pg_advisory_xact_lock:null}],rowCount:1};
  if(sql.startsWith('SELECT request_hash,result FROM weact_cms.cms_owned_client_management_revisions'))return {rows:receiptRows,rowCount:receiptRows.length};
  if(sql.includes('FROM weact_cms.cms_owned_accounts a'))return {rows:rows.map(row=>({...row})),rowCount:rows.length};
  if(sql.startsWith('INSERT INTO weact_cms.cms_owned_identities'))return {rows:[{actor_id:values[0]}],rowCount:1};
  if(sql.startsWith('INSERT INTO weact_cms.cms_owned_accounts')){rows.push({actor_id:values[0],login:values[1],display_name:values[2],password_hash:values[3],hash_profile:'wordpress-core',roles:JSON.parse(values[4] as string),capabilities:JSON.parse(values[5] as string),cms_policy:JSON.parse(values[6] as string),disabled:false,identity_version:'sha256:'+'d'.repeat(64)});return {rows:[{actor_id:values[0]}],rowCount:1};}
  if(sql.startsWith('UPDATE weact_cms.cms_owned_identities')){const row=rows.find(item=>item.actor_id===values[0])!;row.identity_version=values[1];if(sql.includes('disabled=true'))row.disabled=true;return {rows:[{actor_id:values[0]}],rowCount:1};}
  if(sql.startsWith('UPDATE weact_cms.cms_owned_accounts')){const row=rows.find(item=>item.actor_id===values[0])!;row.cms_policy=JSON.parse(values[1] as string);return {rows:[{actor_id:values[0]}],rowCount:1};}
  if(sql.startsWith('UPDATE weact_cms.cms_owned_sessions'))return {rows:[],rowCount:1};
  if(sql.startsWith('INSERT INTO weact_cms.cms_owned_client_management_revisions')){revisions.push([...values]);receiptRows=[{actor_id:values[0],mutation_id:values[1],request_hash:values[4],result:JSON.parse(values[10] as string)}];return {rows:[{revision_id:'1'}],rowCount:1};}
  throw new Error('unhandled SQL: '+sql);
 });
 const pool={query:async(sql:string,values:readonly unknown[]=[])=>query(sql,values),connect:async()=>({query,release:vi.fn()})};
 return {pool:pool as unknown as ClientManagementSqlClient,query,txQueries,revisions,receipts,get rows(){return rows;}};
}
const uuid='00000000-0000-4000-8000-000000000001';
const actorProof={actorId:'10',identityVersion:admin.identity_version};

describe('native PostgreSQL client-management mutations',()=>{
 it('creates a minimum-access account under version CAS, audits only safe data, and replays idempotently',async()=>{
  const db=fakePool(),repository=new PostgresClientManagementRepository(db.pool),before=clientAccountsValue(await repository.read('accounts','10'),10);db.txQueries.length=0;
  const input:ClientAccountChangeInput={operation:'create',version:before.version,mutationId:uuid,reauthPassword:password,login:'new.worker',password:'New secret 123!',displayName:'새 담당자'};
  const result=await repository.changeAccount(actorProof,input);
  expect(db.txQueries[0]).toBe('BEGIN');expect(db.txQueries.at(-1)).toBe('COMMIT');expect(db.txQueries.some(sql=>sql.includes('pg_advisory_xact_lock'))).toBe(true);
  expect(result).toMatchObject({actorId:10,operation:'create',targetId:21,mutationId:uuid,replayed:false});
  const after=clientAccountsValue(await repository.read('accounts','10'),10);expect(after.version).toBe(result.version);expect(after.clients.find(row=>row.id===21)).toMatchObject({label:'새 담당자',disabled:false,delegation:{create:false,delete:false}});
  expect(db.rows.find(row=>row.actor_id==='21')).toMatchObject({roles:['weact_client'],capabilities:{read:true},hash_profile:'wordpress-core'});
  expect(String(db.rows.find(row=>row.actor_id==='21')?.password_hash)).toMatch(/^\$wp\$2[aby]\$/);
  await expect(verifyWordPressPassword(input.password,String(db.rows.find(row=>row.actor_id==='21')?.password_hash))).resolves.toBe(true);
  expect(JSON.stringify(db.revisions)).not.toContain(password);expect(JSON.stringify(db.receipts)).not.toContain('New secret 123!');
  await expect(repository.changeAccount(actorProof,input)).resolves.toMatchObject({...result,replayed:true});
  await expect(repository.changeAccount(actorProof,{...input,password:'a different secret'})).rejects.toMatchObject({code:'FORBIDDEN'});
 });
 it('refuses stale account snapshots and protects the last active account manager',async()=>{
  const db=fakePool(),repository=new PostgresClientManagementRepository(db.pool),before=clientAccountsValue(await repository.read('accounts','10'),10);
  const stale:ClientAccountChangeInput={operation:'create',version:'sha256:'+'f'.repeat(64),mutationId:uuid,reauthPassword:password,login:'new.worker',password:'New secret 123!',displayName:'새 담당자'};
  await expect(repository.changeAccount(actorProof,stale)).rejects.toMatchObject({code:'CONFLICT'});
  const manager={...client,actor_id:'20',cms_policy:{version:1,resources:{},accounts:{create:true,delete:true},donations:false}};
  const only=fakePool([admin,manager]),onlyRepo=new PostgresClientManagementRepository(only.pool),page=clientAccountsValue(await onlyRepo.read('accounts','10'),10);
  await expect(onlyRepo.changeAccount(actorProof,{operation:'delete',version:page.version,mutationId:uuid,reauthPassword:password,targetId:20})).rejects.toMatchObject({code:'CONFLICT'});
  expect(only.revisions).toHaveLength(0);
 });
 it('disables only an active client, fences its identity version, revokes sessions, and records a safe revision',async()=>{
  const db=fakePool(),repository=new PostgresClientManagementRepository(db.pool),before=clientAccountsValue(await repository.read('accounts','10'),10);
  const result=await repository.changeAccount(actorProof,{operation:'delete',version:before.version,mutationId:uuid,reauthPassword:password,targetId:20});
  expect(result).toMatchObject({operation:'delete',targetId:20,replayed:false});expect(db.rows.find(row=>row.actor_id==='20')?.disabled).toBe(true);
  expect(db.txQueries.some(sql=>sql.includes('UPDATE weact_cms.cms_owned_sessions'))).toBe(true);
  expect(db.revisions[0]?.[3]).toBe('account_disable');expect(JSON.stringify(db.revisions)).not.toContain(password);
  await expect(repository.changeAccount(actorProof,{operation:'delete',version:before.version,mutationId:uuid,reauthPassword:password,targetId:20})).resolves.toMatchObject({...result,replayed:true});
 });
 it('updates only reviewed permission keys, preserves unrelated policy, rotates identity and revokes target sessions',async()=>{
  const db=fakePool(),repository=new PostgresClientManagementRepository(db.pool),before=clientPermissionsValue(await repository.read('permissions','10'),10);db.txQueries.length=0;
  const resources=Object.fromEntries(CLIENT_PERMISSION_RESOURCES.map(id=>[id,{view:id==='stories.press',create:false,edit:false,delete:false}])) as Record<ClientPermissionResourceId,{view:boolean;create:boolean;edit:boolean;delete:boolean}>;
  const input:ClientPermissionChangeInput={version:before.version,targetId:20,policyVersion:1,resources,accounts:{create:true,delete:false},mutationId:uuid,reauthPassword:password};
  const result=await repository.changePermissions(actorProof,input);
  expect(result).toMatchObject({actorId:10,targetId:20,mutationId:uuid,replayed:false});expect(result.changes).toContainEqual({resource:'stories.press',operation:'view',before:'unset',after:'allow'});
  expect(result.changes).toContainEqual({resource:'accounts',operation:'create',before:'deny',after:'allow'});
  const saved=db.rows.find(row=>row.actor_id==='20')!;expect(saved.identity_version).not.toBe(client.identity_version);expect(saved.cms_policy).toMatchObject({donations:true,resources:{'stories.rescue':{view:false,edit:false},'stories.press':{view:true,create:false,edit:false,delete:false}},accounts:{create:true,delete:false}});
  expect(db.txQueries.some(sql=>sql.includes('UPDATE weact_cms.cms_owned_sessions'))).toBe(true);
  const after=clientPermissionsValue(await repository.read('permissions','10'),10);expect(after.version).toBe(result.version);
 });
 it('requires the current native account password and refuses role-only developer claims',async()=>{
  const db=fakePool(),repository=new PostgresClientManagementRepository(db.pool),before=clientAccountsValue(await repository.read('accounts','10'),10);
  await expect(repository.changeAccount({...actorProof,identityVersion:'sha256:'+'f'.repeat(64)},{operation:'create',version:before.version,mutationId:uuid,reauthPassword:'wrong',login:'new.worker',password:'New secret 123!',displayName:'새 담당자'})).rejects.toMatchObject({code:'FORBIDDEN'});
  const notAdmin=fakePool([{...admin,capabilities:{read:true},roles:['administrator']}]),noAdmin=new PostgresClientManagementRepository(notAdmin.pool),page=clientAccountsValue(await repository.read('accounts','10'),10);
  await expect(noAdmin.changeAccount(actorProof,{operation:'create',version:page.version,mutationId:uuid,reauthPassword:password,login:'new.worker',password:'New secret 123!',displayName:'새 담당자'})).rejects.toMatchObject({code:'FORBIDDEN'});
 });
});
