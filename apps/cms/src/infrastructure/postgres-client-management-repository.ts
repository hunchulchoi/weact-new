import 'server-only';
import {createHash} from 'node:crypto';
import {CLIENT_PERMISSION_RESOURCES,clientPermissionResourceType,clientPermissionIsPage,type ClientPermissionResourceId,type ClientPermissionState} from '@/contracts/client-permissions';
import type {ClientAccountProtection} from '@/contracts/client-accounts';

type Mode='accounts'|'permissions';
type Row=Record<string,unknown>;
type Result={rows:Row[];rowCount:number|null};
export interface ClientManagementSqlClient{query(sql:string,values:readonly unknown[]):Promise<Result>}
export class ClientManagementRepositoryError extends Error{
 constructor(public readonly code:'FORBIDDEN'|'SOURCE_UNAVAILABLE'){super('Client management data is unavailable');this.name='ClientManagementRepositoryError';}
}
const SQL=`SELECT a.actor_id,a.login,a.roles,a.capabilities,a.cms_policy,i.disabled
 FROM weact_cms.cms_owned_accounts a JOIN weact_cms.cms_owned_identities i ON i.actor_id=a.actor_id
 ORDER BY a.actor_id COLLATE "C" LIMIT 1001`;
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
function policy(row:Row):Record<string,unknown>|null{
 if(row.cms_policy===null)return null;const policy=jsonObject(row.cms_policy);
 if(!policy||policy.version!==1||Object.keys(policy).some(k=>!['version','resources','accounts','donations'].includes(k)))return unavailable();
 const resources=policy.resources===undefined?{}:jsonObject(policy.resources),accounts=policy.accounts===undefined?{}:jsonObject(policy.accounts);
 if(!resources||!accounts||Object.keys(resources).length>100||Object.keys(accounts).some(k=>!['create','delete'].includes(k))||Object.values(accounts).some(v=>typeof v!=='boolean'))return unavailable();
 for(const [resource,raw] of Object.entries(resources)){if(!/^[a-z][a-z0-9_.-]{0,127}$/.test(resource))return unavailable();const ops=jsonObject(raw);if(!ops||Object.keys(ops).some(k=>!['view','fullRead','create','edit','delete','publish'].includes(k))||Object.values(ops).some(v=>typeof v!=='boolean'))return unavailable();}
 if(policy.donations!==undefined&&typeof policy.donations!=='boolean')return unavailable();
 return {version:1,resources,accounts,donations:policy.donations===true};
}
function mapRows(value:unknown):Array<{id:number;label:string;disabled:boolean;isClient:boolean;isDeveloper:boolean;delegation:{create:boolean;delete:boolean};policy:Record<string,unknown>|null}>{
 if(!value||typeof value!=='object'||!Array.isArray((value as Result).rows)||(value as Result).rowCount!==(value as Result).rows.length||(value as Result).rows.length>1000)return unavailable();
 let previous=0;return (value as Result).rows.map(row=>{
  if(!row||Object.keys(row).length!==6||!['actor_id','login','roles','capabilities','cms_policy','disabled'].every(k=>Object.hasOwn(row,k))||typeof row.disabled!=='boolean')return unavailable();
  const actorId=id(row.actor_id),label=login(row.login),roles=jsonArray(row.roles),capabilities=jsonObject(row.capabilities);
  if(actorId<=previous||!roles||roles.length>100||roles.some(role=>typeof role!=='string')||new Set(roles).size!==roles.length||!capabilities||Object.values(capabilities).some(flag=>typeof flag!=='boolean'))return unavailable();previous=actorId;
  const savedPolicy=policy(row),isClient=roles.length===1&&roles[0]==='weact_client'&&capabilities.manage_options!==true;
  const isDeveloper=!roles.includes('weact_client')&&capabilities.manage_options===true;
  const accounts=jsonObject(savedPolicy?.accounts);
  return{id:actorId,label,disabled:row.disabled,isClient,isDeveloper,delegation:{create:accounts?.create===true,delete:accounts?.delete===true},policy:savedPolicy};
 });
}
function canonical(value:unknown):string{if(Array.isArray(value))return '['+value.map(canonical).join(',')+']';const row=obj(value);if(row)return '{'+Object.keys(row).sort().map(key=>JSON.stringify(key)+':'+canonical(row[key])).join(',')+'}';return JSON.stringify(value);}
function version(value:unknown):string{return 'sha256:'+createHash('sha256').update(canonical(value)).digest('hex');}
function states(raw:unknown,id:ClientPermissionResourceId){
 const source=obj(raw),ops=(name:'view'|'create'|'edit'|'delete'):ClientPermissionState=>{
  if(clientPermissionIsPage(id)&&(name==='create'||name==='delete'))return 'na';
  const value=source?.[name];return value===true?'allow':value===false?'deny':'unset';
 };
 return {view:ops('view'),create:ops('create'),edit:ops('edit'),delete:ops('delete')};
}

/** Native account and permission snapshots. Roles never imply grants; only current stored capabilities/policy are projected. */
export class PostgresClientManagementRepository{
 constructor(private readonly client:ClientManagementSqlClient){}
 async read(mode:Mode,actorValue:string):Promise<unknown>{
  if(!['accounts','permissions'].includes(mode))return unavailable();const actorId=id(actorValue);
  try{
   const result=await this.client.query(SQL,[]),rows=mapRows(result),actor=rows.find(row=>row.id===actorId);
   if(!actor||actor.disabled)return forbidden();
   const authorized=mode==='permissions'?actor.isDeveloper:(actor.isDeveloper||actor.isClient&&!actor.disabled&&(actor.delegation.create||actor.delegation.delete));
   if(!authorized)return forbidden();
   const clients=rows.filter(row=>row.isClient),clientRows=clients.map(row=>({id:row.id,label:row.label,disabled:row.disabled,delegation:row.delegation,policy:row.policy}));
   if(mode==='accounts'){
    const publicClients=clientRows.map(row=>({id:row.id,label:row.label,disabled:row.disabled,delegation:row.delegation,protectedReasons:[] as ClientAccountProtection[]}));
    const managerRows=clientRows.filter(row=>!row.disabled&&(row.delegation.create||row.delegation.delete));
    for(const row of publicClients){if(row.id===actorId)row.protectedReasons.push('self' as const);if(managerRows.length===1&&managerRows[0]?.id===row.id)row.protectedReasons.push('last_account_manager' as const);}
    const actorDelegation=actor.isClient?actor.delegation:{create:false,delete:false};
    return {actor:{id:actorId,label:actor.label},version:version({actor:actorId,clients:publicClients}),canEdit:false,delegation:actorDelegation,clients:publicClients};
   }
   const resources=catalog.map(([resourceId,label])=>({id:resourceId,label,type:clientPermissionResourceType(resourceId),operations:states(undefined,resourceId)}));
   const permissionClients=clientRows.filter(row=>row.id!==actorId).map(row=>{
    const values=obj(row.policy?.resources);
    return {id:row.id,label:row.label,disabled:row.disabled,resources:catalog.map(([resourceId])=>({id:resourceId,operations:states(values?.[resourceId],resourceId)})),accounts:row.delegation};
   });
   return {actor:{id:actorId,label:actor.label},version:version({actor:actorId,resources,clients:permissionClients}),canEdit:false,resources,clients:permissionClients};
  }catch(error){if(error instanceof ClientManagementRepositoryError)throw error;return unavailable();}
 }
}
