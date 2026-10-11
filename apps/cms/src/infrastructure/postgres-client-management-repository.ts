import 'server-only';
import {createHash,createHmac} from 'node:crypto';
import {hash as bcryptHash} from 'bcryptjs';
import {verifyWordPressPassword} from './wordpress-password-hash';
import type {ClientAccountChangeInput} from '@/contracts/client-account-change';
import type {ClientAccountMutationResult} from '@/contracts/client-account-mutation';
import type {ClientPermissionChangeInput} from '@/contracts/client-permission-change';
import type {ClientPermissionMutationChange,ClientPermissionMutationResult} from '@/contracts/client-permission-mutation';
import {CLIENT_PERMISSION_RESOURCES,clientPermissionResourceType,clientPermissionIsPage,type ClientPermissionResourceId,type ClientPermissionState} from '@/contracts/client-permissions';
import type {ClientAccountProtection} from '@/contracts/client-accounts';

type Mode='accounts'|'permissions';
type Row=Record<string,unknown>;
type Result={rows:Row[];rowCount:number|null};
export interface ClientManagementSqlClient{query(sql:string,values:readonly unknown[]):Promise<Result>;connect?():Promise<ClientManagementSqlConnection>}
export interface ClientManagementSqlConnection extends ClientManagementSqlClient{release():void}
export type ClientManagementSqlPool=ClientManagementSqlClient;
export class ClientManagementRepositoryError extends Error{
 constructor(public readonly code:'FORBIDDEN'|'SOURCE_UNAVAILABLE'|'CONFLICT'|'INVALID_REQUEST'){super('Client management data is unavailable');this.name='ClientManagementRepositoryError';}
}
const SQL=`SELECT a.actor_id,a.login,a.display_name,a.roles,a.capabilities,a.cms_policy,i.disabled
 FROM weact_cms.cms_owned_accounts a JOIN weact_cms.cms_owned_identities i ON i.actor_id=a.actor_id
 ORDER BY a.actor_id COLLATE "C" LIMIT 1001`;
const LOCK_SQL=`SELECT a.actor_id,a.login,a.display_name,a.password_hash,a.hash_profile,a.roles,a.capabilities,a.cms_policy,i.identity_version,i.disabled
 FROM weact_cms.cms_owned_accounts a JOIN weact_cms.cms_owned_identities i ON i.actor_id=a.actor_id
 ORDER BY a.actor_id COLLATE "C" LIMIT 1001 FOR UPDATE OF a,i`;
const catalog=[
 ['about','위액트 소개'],['volunteer','함께하기'],['donate','후원하기'],['stories.intro','활동 소식 안내'],
 ['stories.rescue','구조 소식'],['stories.animal_updates','구조 동물 소식'],['stories.press','언론 보도'],
 ['stories.notice','공지사항'],['stories.report','활동 보고'],['adopt','입양하기'],['popups','팝업 관리'],['schedules','일정 관리'],
] as const satisfies readonly (readonly [ClientPermissionResourceId,string])[];
const unavailable=():never=>{throw new ClientManagementRepositoryError('SOURCE_UNAVAILABLE');};
const forbidden=():never=>{throw new ClientManagementRepositoryError('FORBIDDEN');};
function obj(value:unknown):Record<string,unknown>|null{return value!==null&&typeof value==='object'&&!Array.isArray(value)&&Object.getPrototypeOf(value)===Object.prototype?value as Record<string,unknown>:null;}
function jsonObject(value:unknown):Record<string,unknown>|null{
 if(typeof value==='string'){try{value=JSON.parse(value) as unknown;}catch{return null;}}
 return obj(value);
}
function jsonArray(value:unknown):unknown[]|null{if(typeof value==='string'){try{value=JSON.parse(value) as unknown;}catch{return null;}}return Array.isArray(value)?value:null;}
function id(value:unknown):number{
 if(typeof value!=='string'||! /^(?:0|[1-9][0-9]{0,14})$/.test(value))return unavailable();
 const result=Number(value);if(!Number.isSafeInteger(result)||result<1)return unavailable();return result;
}
function login(value:unknown):string{if(typeof value!=='string'||!value||!value.isWellFormed()||[...value].length>60||Buffer.byteLength(value)>240||/[\u0000-\u001f\u007f]/.test(value))return unavailable();return value;}
function displayName(value:unknown,fallback:string):string{if(value===null||value===undefined)return fallback;if(typeof value!=='string'||!value||!value.isWellFormed()||[...value].length>250||Buffer.byteLength(value)>1000||/[\u0000-\u001f\u007f]/.test(value))return unavailable();return value;}
function policy(row:Row):Record<string,unknown>|null{
 if(row.cms_policy===null)return null;const policy=jsonObject(row.cms_policy);
 if(!policy||policy.version!==1||Object.keys(policy).some(k=>!['version','resources','accounts','donations'].includes(k)))return unavailable();
 const resources=policy.resources===undefined?{}:jsonObject(policy.resources),accounts=policy.accounts===undefined?{}:jsonObject(policy.accounts);
 if(!resources||!accounts||Object.keys(resources).length>100||Object.keys(accounts).some(k=>!['create','delete'].includes(k))||Object.values(accounts).some(v=>typeof v!=='boolean'))return unavailable();
 for(const [resource,raw] of Object.entries(resources)){if(!/^[a-z][a-z0-9_.-]{0,127}$/.test(resource))return unavailable();const ops=jsonObject(raw);if(!ops||Object.keys(ops).some(k=>!['view','fullRead','create','edit','delete','publish'].includes(k))||Object.values(ops).some(v=>typeof v!=='boolean'))return unavailable();}
 if(policy.donations!==undefined&&typeof policy.donations!=='boolean')return unavailable();
 return {version:1,resources,accounts,donations:policy.donations===true};
}
function mapRows(value:unknown):Array<{id:number;actorId:string;login:string;label:string;disabled:boolean;isClient:boolean;isDeveloper:boolean;delegation:{create:boolean;delete:boolean};policy:Record<string,unknown>|null;identityVersion?:string;passwordHash?:string;hashProfile?:string;roles:string[];capabilities:Record<string,unknown>}>{
 if(!value||typeof value!=='object'||!Array.isArray((value as Result).rows)||(value as Result).rowCount!==(value as Result).rows.length||(value as Result).rows.length>1000)return unavailable();
 let previous=0;return (value as Result).rows.map(row=>{
  const required=['actor_id','login','roles','capabilities','cms_policy','disabled'];
  if(!row||required.some(k=>!Object.hasOwn(row,k))||Object.keys(row).some(k=>![...required,'display_name','password_hash','hash_profile','identity_version'].includes(k))||typeof row.disabled!=='boolean')return unavailable();
  const actorId=id(row.actor_id),accountLogin=login(row.login),label=displayName(row.display_name,accountLogin),roles=jsonArray(row.roles),capabilities=jsonObject(row.capabilities);
  if(actorId<=previous||!roles||roles.length>100||roles.some(role=>typeof role!=='string')||new Set(roles).size!==roles.length||!capabilities||Object.values(capabilities).some(flag=>typeof flag!=='boolean'))return unavailable();previous=actorId;
  if(row.identity_version!==undefined&&(typeof row.identity_version!=='string'||!/^sha256:[a-f0-9]{64}$/.test(row.identity_version)))return unavailable();
  if(row.password_hash!==undefined&&(typeof row.password_hash!=='string'||!row.password_hash||row.password_hash.length>255||!/^[\x20-\x7e]+$/.test(row.password_hash)))return unavailable();
  if(row.hash_profile!==undefined&&!['wordpress-core','unsupported'].includes(row.hash_profile as string))return unavailable();
  const savedPolicy=policy(row),isClient=roles.length===1&&roles[0]==='weact_client'&&capabilities.manage_options!==true;
  const isDeveloper=!roles.includes('weact_client')&&capabilities.manage_options===true;
  const accounts=jsonObject(savedPolicy?.accounts);
  return{id:actorId,actorId:String(row.actor_id),login:accountLogin,label,disabled:row.disabled,isClient,isDeveloper,delegation:{create:accounts?.create===true,delete:accounts?.delete===true},policy:savedPolicy,...(typeof row.identity_version==='string'?{identityVersion:row.identity_version}:{}),...(typeof row.password_hash==='string'?{passwordHash:row.password_hash}:{}),...(typeof row.hash_profile==='string'?{hashProfile:row.hash_profile}:{}),roles:roles as string[],capabilities};
 });
}
function canonical(value:unknown):string{if(Array.isArray(value))return '['+value.map(canonical).join(',')+']';const row=obj(value);if(row)return '{'+Object.keys(row).sort().map(key=>JSON.stringify(key)+':'+canonical(row[key])).join(',')+'}';return JSON.stringify(value);}
function version(value:unknown):string{return 'sha256:'+createHash('sha256').update(canonical(value)).digest('hex');}
function identityVersion(row:{actorId:string;login:string;passwordHash:string;hashProfile:string;disabled:boolean;roles:string[];capabilities:Record<string,unknown>;policy:Record<string,unknown>|null}):string{
 return version({actorId:row.actorId,login:row.login,passwordHash:row.passwordHash,hashProfile:row.hashProfile,disabled:row.disabled,roles:row.roles,capabilities:row.capabilities,policy:row.policy});
}
function mutationUuid(value:unknown):value is string{return typeof value==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(value);}
function requestHash(value:unknown):string{return version(value);}
async function wordpressPasswordHash(value:string):Promise<string>{const hmac=createHmac('sha384','wp-sha384').update(value,'utf8').digest('base64');return '$wp'+await bcryptHash(hmac,12);}
function operationState(ops:Record<string,unknown>|null,operation:string):'allow'|'deny'|'unset'{return ops?.[operation]===true?'allow':ops?.[operation]===false?'deny':'unset';}
function minimalPolicy():Record<string,unknown>{return {version:1,resources:Object.fromEntries(['home',...CLIENT_PERMISSION_RESOURCES].map(id=>[id,{view:false,create:false,edit:false,delete:false}])),accounts:{create:false,delete:false},donations:false};}
function states(raw:unknown,id:ClientPermissionResourceId){
 const source=obj(raw),ops=(name:'view'|'create'|'edit'|'delete'):ClientPermissionState=>{
  if(clientPermissionIsPage(id)&&(name==='create'||name==='delete'))return 'na';
  const value=source?.[name];return value===true?'allow':value===false?'deny':'unset';
 };
 return {view:ops('view'),create:ops('create'),edit:ops('edit'),delete:ops('delete')};
}

/** Native account and permission snapshots. Roles never imply grants; only current stored capabilities/policy are projected. */
export class PostgresClientManagementRepository{
 constructor(private readonly client:ClientManagementSqlPool){}
 private project(mode:Mode,actorValue:string,result:unknown){
  if(!['accounts','permissions'].includes(mode))return unavailable();const actorId=id(actorValue),rows=mapRows(result),actor=rows.find(row=>row.id===actorId);
  if(!actor||actor.disabled)return forbidden();
  const authorized=mode==='permissions'?actor.isDeveloper:(actor.isDeveloper||actor.isClient&&(actor.delegation.create||actor.delegation.delete));
  if(!authorized)return forbidden();
  const clients=rows.filter(row=>row.isClient),clientRows=clients.map(row=>({id:row.id,label:row.label,disabled:row.disabled,delegation:row.delegation,policy:row.policy}));
  if(mode==='accounts'){
   const publicClients=clientRows.map(row=>({id:row.id,label:row.label,disabled:row.disabled,delegation:row.delegation,protectedReasons:[] as ClientAccountProtection[]}));
   const managerRows=clientRows.filter(row=>!row.disabled&&(row.delegation.create||row.delegation.delete));
   for(const row of publicClients){if(row.id===actorId)row.protectedReasons.push('self' as const);if(managerRows.length===1&&managerRows[0]?.id===row.id)row.protectedReasons.push('last_account_manager' as const);}
   const actorDelegation=actor.isClient?actor.delegation:{create:false,delete:false};
   const page={actor:{id:actorId,label:actor.label},canEdit:false as const,delegation:actorDelegation,clients:publicClients};
   return {page:{...page,version:version(page)},actor,clients};
  }
  const resources=catalog.map(([resourceId,label])=>({id:resourceId,label,type:clientPermissionResourceType(resourceId),operations:states(undefined,resourceId)}));
  const permissionClients=clientRows.filter(row=>row.id!==actorId).map(row=>{
   const values=obj(row.policy?.resources);
   return {id:row.id,label:row.label,disabled:row.disabled,resources:catalog.map(([resourceId])=>({id:resourceId,operations:states(values?.[resourceId],resourceId)})),accounts:row.delegation};
  });
  const page={actor:{id:actorId,label:actor.label},canEdit:false as const,resources,clients:permissionClients};
  return {page:{...page,version:version(page)},actor,clients};
 }
 async read(mode:Mode,actorValue:string):Promise<unknown>{
  try{return this.project(mode,actorValue,await this.client.query(SQL,[])).page;}catch(error){if(error instanceof ClientManagementRepositoryError)throw error;return unavailable();}
 }

 private async transact<T>(callback:(tx:ClientManagementSqlClient)=>Promise<T>):Promise<T>{
  const pool=this.client;
  if(typeof pool.connect!=='function')return unavailable();
  let connection:ClientManagementSqlConnection|undefined,begun=false;
  try{
   connection=await pool.connect();await connection.query('BEGIN',[]);begun=true;
   const lock=await connection.query("SELECT pg_advisory_xact_lock(hashtext('weact-client-management-native-v1'))",[]);
   if(lock.rowCount!==1||lock.rows.length!==1)return unavailable();
   const value=await callback(connection);await connection.query('COMMIT',[]);begun=false;return value;
  }catch(error){if(begun)try{await connection?.query('ROLLBACK',[]);}catch{}if(error instanceof ClientManagementRepositoryError)throw error;return unavailable();}
  finally{try{connection?.release();}catch{}}
 }
 private async lockedRows(tx:ClientManagementSqlClient){const raw=await tx.query(LOCK_SQL,[]);return {raw,rows:mapRows(raw)};}
 private actorAndReauth(rows:ReturnType<typeof mapRows>,proof:{actorId:string;identityVersion:string},password:string,mode:'accounts'|'permissions',operation?:'create'|'delete'){
  const actor=rows.find(row=>row.actorId===proof.actorId);
  if(!actor||actor.disabled||actor.identityVersion!==proof.identityVersion)return forbidden();
  const authorized=mode==='permissions'?actor.isDeveloper:(actor.isDeveloper||actor.isClient&&(operation==='create'?actor.delegation.create:actor.delegation.delete));
  if(!authorized||!actor.passwordHash||actor.hashProfile!=='wordpress-core'||actor.capabilities.read!==true)return forbidden();
  return verifyWordPressPassword(password,actor.passwordHash).then(ok=>ok?actor:forbidden());
 }
 private async receipt(tx:ClientManagementSqlClient,actorId:string,mutationId:string,hash:string,mode:'accounts'|'permissions'):Promise<Record<string,unknown>|null>{
  const result=await tx.query('SELECT request_hash,result FROM weact_cms.cms_owned_client_management_revisions WHERE actor_id=$1 COLLATE "C" AND mutation_id=$2::uuid LIMIT 2',[actorId,mutationId]);
  if(!result||result.rowCount!==result.rows.length||result.rows.length>2)return unavailable();if(!result.rows.length)return null;if(result.rows.length!==1)return unavailable();
  const row=result.rows[0]!,saved=jsonObject(row.result);if(typeof row.request_hash!=='string'||!/^sha256:[a-f0-9]{64}$/.test(row.request_hash)||!saved)return unavailable();if(row.request_hash!==hash)return forbidden();
  const keys=mode==='accounts'?['actorId','operation','targetId','version','mutationId','replayed']:['actorId','targetId','version','mutationId','changes','replayed'];
  if(Object.keys(saved).length!==keys.length||keys.some(key=>!Object.hasOwn(saved,key))||!Number.isSafeInteger(saved.actorId)||Number(saved.actorId)<1||saved.mutationId!==mutationId||saved.replayed!==false||typeof saved.version!=='string'||!/^sha256:[a-f0-9]{64}$/.test(saved.version)||!Number.isSafeInteger(saved.targetId)||Number(saved.targetId)<1)return unavailable();
  if(mode==='accounts'?!['create','delete'].includes(saved.operation as string):!Array.isArray(saved.changes)||saved.changes.length>100)return unavailable();
  if(mode==='permissions')for(const raw of saved.changes as unknown[]){const change=obj(raw);if(!change||Object.keys(change).length!==4||!['resource','operation','before','after'].every(key=>Object.hasOwn(change,key))||typeof change.resource!=='string'||change.resource!=='accounts'&&!CLIENT_PERMISSION_RESOURCES.includes(change.resource as ClientPermissionResourceId)||!['view','create','edit','delete'].includes(change.operation as string)||!['allow','deny','unset'].includes(change.before as string)||!['allow','deny'].includes(change.after as string))return unavailable();}
  return saved;
 }
 private async revision(tx:ClientManagementSqlClient,args:{actorId:string;targetId:string;mutationId:string;operation:string;requestHash:string;beforeVersion:string;afterVersion:string;beforeSnapshot:unknown;afterSnapshot:unknown;changes:unknown[];result:unknown}){
  const inserted=await tx.query(`INSERT INTO weact_cms.cms_owned_client_management_revisions(actor_id,target_actor_id,mutation_id,operation,request_hash,before_version,after_version,before_snapshot,after_snapshot,changes,result)
   VALUES($1,$2,$3::uuid,$4,$5,$6,$7,$8::jsonb,$9::jsonb,$10::jsonb,$11::jsonb) RETURNING revision_id`,[args.actorId,args.targetId,args.mutationId,args.operation,args.requestHash,args.beforeVersion,args.afterVersion,JSON.stringify(args.beforeSnapshot),JSON.stringify(args.afterSnapshot),JSON.stringify(args.changes),JSON.stringify(args.result)]);
  if(inserted.rowCount!==1||inserted.rows.length!==1)return unavailable();
 }
 async changeAccount(proof:{actorId:string;identityVersion:string},input:ClientAccountChangeInput):Promise<ClientAccountMutationResult>{
  if(!mutationUuid(input.mutationId)||!/^sha256:[a-f0-9]{64}$/.test(input.version)||typeof input.reauthPassword!=='string'||!input.reauthPassword)return unavailable();
  if(input.operation==='create'&&(!/^[a-z0-9][a-z0-9._-]{2,59}$/.test(input.login)||!input.password||Buffer.byteLength(input.password)>4096||!input.displayName||Buffer.byteLength(input.displayName)>1000))return unavailable();
  const hashPassword=input.operation==='create'?await wordpressPasswordHash(input.password):null;
  const fingerprint=requestHash(input.operation==='create'?{operation:'create',version:input.version,login:input.login,displayName:input.displayName}:{operation:'delete',version:input.version,targetId:input.targetId});
  return this.transact(async tx=>{
   const locked=await this.lockedRows(tx),{rows}=locked,actor=await this.actorAndReauth(rows,proof,input.reauthPassword,'accounts',input.operation),before=this.project('accounts',proof.actorId,locked.raw),replayed=await this.receipt(tx,proof.actorId,input.mutationId,fingerprint,'accounts');
   if(replayed){
    if(input.operation==='create'){
     const previous=rows.find(row=>row.id===replayed.targetId&&row.isClient);
     if(!previous||previous.login!==input.login||previous.label!==input.displayName||!previous.passwordHash||!await verifyWordPressPassword(input.password,previous.passwordHash))forbidden();
    }else if(replayed.operation!=='delete'||replayed.targetId!==input.targetId)forbidden();
    return {...replayed,replayed:true} as unknown as ClientAccountMutationResult;
   }
   if(before.page.version!==input.version)throw new ClientManagementRepositoryError('CONFLICT');
   let targetId:string,operation:'account_create'|'account_disable',changes:unknown[]=[];
   if(input.operation==='create'){
    if(rows.length>=1000)throw new ClientManagementRepositoryError('CONFLICT');
    if(rows.some(row=>row.login===input.login))throw new ClientManagementRepositoryError('CONFLICT');
    const largest=rows.reduce((max,row)=>Math.max(max,row.id),0);if(largest>=Number.MAX_SAFE_INTEGER)throw new ClientManagementRepositoryError('SOURCE_UNAVAILABLE');targetId=String(largest+1);
    const base={actorId:targetId,login:input.login,passwordHash:hashPassword!,hashProfile:'wordpress-core',disabled:false,roles:['weact_client'],capabilities:{read:true},policy:minimalPolicy()};
    const identity=identityVersion(base);
    const identityInsert=await tx.query(`INSERT INTO weact_cms.cms_owned_identities(actor_id,identity_version,disabled) VALUES($1,$2,false) RETURNING actor_id`,[targetId,identity]);
    if(identityInsert.rowCount!==1||identityInsert.rows.length!==1)throw new ClientManagementRepositoryError('CONFLICT');
    const accountInsert=await tx.query(`INSERT INTO weact_cms.cms_owned_accounts(actor_id,login,display_name,password_hash,hash_profile,roles,capabilities,cms_policy) VALUES($1,$2,$3,$4,'wordpress-core',$5::jsonb,$6::jsonb,$7::jsonb) RETURNING actor_id`,[targetId,input.login,input.displayName,hashPassword,JSON.stringify(base.roles),JSON.stringify(base.capabilities),JSON.stringify(base.policy)]);
    if(accountInsert.rowCount!==1||accountInsert.rows.length!==1)throw new ClientManagementRepositoryError('CONFLICT');
    operation='account_create';changes=[{field:'login',after:input.login},{field:'display_name',after:input.displayName},{field:'role',after:'weact_client'}];
   }else{
    if(!Number.isSafeInteger(input.targetId)||input.targetId<1||input.targetId===actor.id)throw new ClientManagementRepositoryError('FORBIDDEN');
    const target=rows.find(row=>row.id===input.targetId&&row.isClient);if(!target||target.disabled)throw new ClientManagementRepositoryError('FORBIDDEN');
    const managerRows=rows.filter(row=>row.isClient&&!row.disabled&&(row.delegation.create||row.delegation.delete));
    if((target.delegation.create||target.delegation.delete)&&managerRows.length<=1)throw new ClientManagementRepositoryError('CONFLICT');
    if(!target.passwordHash||!target.hashProfile||!target.identityVersion)throw new ClientManagementRepositoryError('SOURCE_UNAVAILABLE');
    const newVersion=identityVersion({actorId:target.actorId,login:target.login,passwordHash:target.passwordHash,hashProfile:target.hashProfile,disabled:true,roles:target.roles,capabilities:target.capabilities,policy:target.policy});
    const update=await tx.query(`UPDATE weact_cms.cms_owned_identities SET identity_version=$2,disabled=true WHERE actor_id=$1 COLLATE "C" AND identity_version=$3 COLLATE "C" AND disabled=false RETURNING actor_id`,[target.actorId,newVersion,target.identityVersion]);
    if(update.rowCount!==1||update.rows.length!==1)throw new ClientManagementRepositoryError('CONFLICT');
    await tx.query(`UPDATE weact_cms.cms_owned_sessions SET revoked_at=$2 WHERE actor_id=$1 COLLATE "C" AND revoked_at IS NULL`,[target.actorId,Date.now()]);
    targetId=target.actorId;operation='account_disable';changes=[{field:'disabled',before:false,after:true}];
   }
   const readback=await tx.query(LOCK_SQL,[]),after=this.project('accounts',proof.actorId,readback),target=after.page.clients.find(row=>row.id===Number(targetId));if(!target)throw new ClientManagementRepositoryError('SOURCE_UNAVAILABLE');
   const receipt={actorId:actor.id,operation:input.operation,targetId:Number(targetId),version:after.page.version,mutationId:input.mutationId,replayed:false};
   await this.revision(tx,{actorId:actor.actorId,targetId,mutationId:input.mutationId,operation,requestHash:fingerprint,beforeVersion:before.page.version,afterVersion:after.page.version,beforeSnapshot:before.page,afterSnapshot:after.page,changes,result:receipt});
   return receipt;
  });
 }
 async changePermissions(proof:{actorId:string;identityVersion:string},input:ClientPermissionChangeInput):Promise<ClientPermissionMutationResult>{
  if(!mutationUuid(input.mutationId)||!/^sha256:[a-f0-9]{64}$/.test(input.version)||!Number.isSafeInteger(input.targetId)||input.targetId<1||input.policyVersion!==1||typeof input.reauthPassword!=='string'||!input.reauthPassword)return unavailable();
  const fingerprint=requestHash({version:input.version,targetId:input.targetId,policyVersion:input.policyVersion,resources:input.resources,accounts:input.accounts});
  return this.transact(async tx=>{
   const locked=await this.lockedRows(tx),{rows}=locked,actor=await this.actorAndReauth(rows,proof,input.reauthPassword,'permissions'),before=this.project('permissions',proof.actorId,locked.raw),replayed=await this.receipt(tx,proof.actorId,input.mutationId,fingerprint,'permissions');
   if(replayed)return {...replayed,replayed:true} as unknown as ClientPermissionMutationResult;
   if(before.page.version!==input.version)throw new ClientManagementRepositoryError('CONFLICT');
   const target=rows.find(row=>row.id===input.targetId&&row.isClient&&!row.disabled);if(!target||target.actorId===actor.actorId)throw new ClientManagementRepositoryError('FORBIDDEN');
   const oldPolicy=target.policy??{version:1,resources:{},accounts:{create:false,delete:false},donations:false},oldResources=obj(oldPolicy.resources)??{},newResources={...oldResources},changes:ClientPermissionMutationChange[]=[];
   for(const resourceId of CLIENT_PERMISSION_RESOURCES){
    const previous=obj(oldResources[resourceId])??{},next=input.resources[resourceId];
    const normalized={...previous,view:next.view,create:next.create,edit:next.edit,delete:next.delete};
    if(clientPermissionIsPage(resourceId)){normalized.create=false;normalized.delete=false;}
    for(const operation of ['view','create','edit','delete'] as const)if(previous[operation]!==normalized[operation])changes.push({resource:resourceId,operation,before:operationState(previous,operation),after:normalized[operation]?'allow':'deny'});
    newResources[resourceId]=normalized;
   }
   const oldAccounts=obj(oldPolicy.accounts)??{},newAccounts={create:input.accounts.create,delete:input.accounts.delete};
   for(const operation of ['create','delete'] as const)if(oldAccounts[operation]!==newAccounts[operation])changes.push({resource:'accounts',operation,before:operationState(oldAccounts,operation),after:newAccounts[operation]?'allow':'deny'});
   const newPolicy={...oldPolicy,version:1,resources:newResources,accounts:newAccounts};
   if(!changes.length)throw new ClientManagementRepositoryError('INVALID_REQUEST');
   if(!target.passwordHash||!target.hashProfile||!target.identityVersion)throw new ClientManagementRepositoryError('SOURCE_UNAVAILABLE');
   const nextIdentity=identityVersion({actorId:target.actorId,login:target.login,passwordHash:target.passwordHash,hashProfile:target.hashProfile,disabled:target.disabled,roles:target.roles,capabilities:target.capabilities,policy:newPolicy});
   const accountUpdate=await tx.query(`UPDATE weact_cms.cms_owned_accounts SET cms_policy=$2::jsonb WHERE actor_id=$1 COLLATE "C" RETURNING actor_id`,[target.actorId,JSON.stringify(newPolicy)]);
   if(accountUpdate.rowCount!==1||accountUpdate.rows.length!==1)throw new ClientManagementRepositoryError('CONFLICT');
   const identityUpdate=await tx.query(`UPDATE weact_cms.cms_owned_identities SET identity_version=$2 WHERE actor_id=$1 COLLATE "C" AND identity_version=$3 COLLATE "C" AND disabled=false RETURNING actor_id`,[target.actorId,nextIdentity,target.identityVersion]);
   if(identityUpdate.rowCount!==1||identityUpdate.rows.length!==1)throw new ClientManagementRepositoryError('CONFLICT');
   await tx.query(`UPDATE weact_cms.cms_owned_sessions SET revoked_at=$2 WHERE actor_id=$1 COLLATE "C" AND revoked_at IS NULL`,[target.actorId,Date.now()]);
   const readback=await tx.query(LOCK_SQL,[]),after=this.project('permissions',proof.actorId,readback);
   const receipt={actorId:actor.id,targetId:target.id,version:after.page.version,mutationId:input.mutationId,changes,replayed:false};
   await this.revision(tx,{actorId:actor.actorId,targetId:target.actorId,mutationId:input.mutationId,operation:'permissions_update',requestHash:fingerprint,beforeVersion:before.page.version,afterVersion:after.page.version,beforeSnapshot:before.page,afterSnapshot:after.page,changes,result:receipt});
   return receipt;
  });
 }
}
