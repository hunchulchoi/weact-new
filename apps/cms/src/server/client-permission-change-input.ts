import 'server-only';
import {CLIENT_PERMISSION_RESOURCES,clientPermissionIsPage,type ClientPermissionResourceId} from '@/contracts/client-permissions';
import type {ClientPermissionBooleanOperations,ClientPermissionPatch,ClientPermissionChangeInput} from '@/contracts/client-permission-change';
import {clientPermissionsJson} from './client-permissions-value';
export const CLIENT_PERMISSION_CHANGE_MAX_BYTES=32768;
const PATCH_KEYS=['version','targetId','policyVersion','resources','accounts','mutationId'] as const;
function invalid():never{throw new Error('Invalid client permission change');}
function record(value:unknown,keys:readonly string[]):Record<string,unknown>{
 if(!value||typeof value!=='object'||Array.isArray(value)||Object.getPrototypeOf(value)!==Object.prototype)invalid();const row=value as Record<string,unknown>;
 if(Object.keys(row).length!==keys.length||Object.keys(row).some(key=>!keys.includes(key)))invalid();return row;
}
function operations(value:unknown,id:ClientPermissionResourceId):ClientPermissionBooleanOperations{
 const row=record(value,['view','create','edit','delete']);if(Object.values(row).some(value=>typeof value!=='boolean'))invalid();
 const page=clientPermissionIsPage(id);if(page&&(row.create!==false||row.delete!==false))invalid();
 return{view:row.view as boolean,create:row.create as boolean,edit:row.edit as boolean,delete:row.delete as boolean};
}
function patch(row:Record<string,unknown>):ClientPermissionPatch{
 if(typeof row.version!=='string'||!/^sha256:[a-f0-9]{64}$/.test(row.version)||typeof row.targetId!=='number'||!Number.isSafeInteger(row.targetId)||row.targetId<1||row.policyVersion!==1
  ||typeof row.mutationId!=='string'||!/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(row.mutationId))invalid();
 const given=record(row.resources,CLIENT_PERMISSION_RESOURCES),accounts=record(row.accounts,['create','delete']);if(typeof accounts.create!=='boolean'||typeof accounts.delete!=='boolean')invalid();
 const resources=Object.fromEntries(CLIENT_PERMISSION_RESOURCES.map(id=>[id,operations(given[id],id)])) as Record<ClientPermissionResourceId,ClientPermissionBooleanOperations>;
 return{version:row.version,targetId:row.targetId,policyVersion:1,resources,accounts:{create:accounts.create,delete:accounts.delete},mutationId:row.mutationId};
}
/** Input syntax only: current role, schema, digest, grant and reauth stay native. */
export function clientPermissionPatch(value:unknown):ClientPermissionPatch{
 try{return patch(record(value,PATCH_KEYS));}catch{invalid();}
}
export function clientPermissionChangeInput(value:unknown):ClientPermissionChangeInput{
 try{
  const row=record(value,[...PATCH_KEYS,'reauthPassword']),password=row.reauthPassword;
  if(typeof password!=='string'||!password.isWellFormed()||password.length===0||[...password].length>4096||Buffer.byteLength(password,'utf8')>4096)invalid();
  return{...patch(row),reauthPassword:password};
 }catch{invalid();}
}
/** Raw bytes keep decoded duplicate keys and canonical integer token proof. */
export function clientPermissionChangeJson(bytes:Uint8Array):unknown{
 try{if(!(bytes instanceof Uint8Array)||bytes.byteLength===0||bytes.byteLength>CLIENT_PERMISSION_CHANGE_MAX_BYTES)invalid();return clientPermissionsJson(bytes);}catch{invalid();}
}
