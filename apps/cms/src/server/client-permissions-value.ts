import 'server-only';
import {cmsSourceJson} from './cms-source-json';
import {CLIENT_PERMISSION_RESOURCES,clientPermissionResourceType,clientPermissionIsPage,type ClientPermissionResource,type ClientPermissionResourceId,type ClientPermissionOperations,type ClientPermissionState,type ClientPermissionsPage} from '@/contracts/client-permissions';
export const CLIENT_PERMISSIONS_MAX_BYTES=4*1024*1024;
function invalid():never{throw new Error('Invalid client permissions');}
function record(value:unknown,keys:readonly string[]):Record<string,unknown>{
 if(!value||typeof value!=='object'||Array.isArray(value)||Object.getPrototypeOf(value)!==Object.prototype)invalid();
 const row=value as Record<string,unknown>;if(Object.keys(row).length!==keys.length||Object.keys(row).some(key=>!keys.includes(key)))invalid();return row;
}
export function clientPermissionId(value:unknown):value is number{return typeof value==='number'&&Number.isSafeInteger(value)&&value>0;}
export function clientPermissionLabel(value:unknown):string{
 if(typeof value!=='string'||!value.isWellFormed()||[...value].length>250||Buffer.byteLength(value,'utf8')>1000||/[\u0000-\u001f\u007f]/.test(value))invalid();return value;
}
function operations(value:unknown,id:ClientPermissionResourceId,catalog:boolean):ClientPermissionOperations{
 const row=record(value,['view','create','edit','delete']);
 for(const key of ['view','create','edit','delete'] as const){
  const na=clientPermissionIsPage(id)&&(key==='create'||key==='delete');
  if(na?row[key]!=='na':catalog?row[key]!=='unset':!['allow','deny','unset'].includes(row[key] as string))invalid();
 }
 return {view:row.view as ClientPermissionState,create:row.create as ClientPermissionState,edit:row.edit as ClientPermissionState,delete:row.delete as ClientPermissionState};
}
function resourceArray(value:unknown):unknown[]{if(!Array.isArray(value)||value.length!==CLIENT_PERMISSION_RESOURCES.length)invalid();return value;}
/** Schema validation cannot infer developer authority; the native mode gate does. */
export function clientPermissionsValue(value:unknown,actorId:number):ClientPermissionsPage{
 if(!clientPermissionId(actorId))invalid();
 const row=record(value,['actor','version','canEdit','resources','clients']),actor=record(row.actor,['id','label']);
 if(!clientPermissionId(actor.id)||actor.id!==actorId||row.canEdit!==false||typeof row.version!=='string'||!/^sha256:[a-f0-9]{64}$/.test(row.version))invalid();
 const resources=resourceArray(row.resources).map((value,index)=>{
  const r=record(value,['id','label','type','operations']),id=CLIENT_PERMISSION_RESOURCES[index]!;
  if(r.id!==id||r.type!==clientPermissionResourceType(id))invalid();
  return {id,label:clientPermissionLabel(r.label),type:r.type as ClientPermissionResource['type'],operations:operations(r.operations,id,true)};
 });
 if(!Array.isArray(row.clients)||row.clients.length>1000)invalid();let previousId=0;
 const clients=row.clients.map(value=>{
  const c=record(value,['id','label','disabled','resources','accounts']),accounts=record(c.accounts,['create','delete']);
  if(!clientPermissionId(c.id)||c.id===actor.id||c.id<=previousId||typeof c.disabled!=='boolean'||typeof accounts.create!=='boolean'||typeof accounts.delete!=='boolean')invalid();previousId=c.id;
  const cr=resourceArray(c.resources).map((value,index)=>{const r=record(value,['id','operations']),id=CLIENT_PERMISSION_RESOURCES[index]!;if(r.id!==id)invalid();return{id,operations:operations(r.operations,id,false)};});
  return{id:c.id,label:clientPermissionLabel(c.label),disabled:c.disabled,resources:cr,accounts:{create:accounts.create,delete:accounts.delete}};
 });
 return{actor:{id:actor.id,label:clientPermissionLabel(actor.label)},version:row.version,canEdit:false,resources,clients};
}
/** Preserve integer token proof before JSON.parse collapses native1.0/1e0. */
export function clientPermissionsJson(bytes:Uint8Array):unknown{
 if(bytes.byteLength>CLIENT_PERMISSIONS_MAX_BYTES)invalid();const value=cmsSourceJson(bytes);
 const source=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(bytes);
 for(let i=0;i<source.length;i++){
  if(source[i]==='"'){for(i++;i<source.length;i++){if(source[i]==='\\'){i++;continue;}if(source[i]==='"')break;}continue;}
  if(!/[0-9-]/.test(source[i]!))continue;const start=i;while(/[0-9eE+.\-]/.test(source[i+1]??'!'))i++;
  const raw=source.slice(start,i+1);if(!/^(?:0|[1-9][0-9]*)$/.test(raw)||!Number.isSafeInteger(Number(raw)))invalid();
 }
 return value;
}
