import 'server-only';
import type {ClientAccountChangeInput} from '@/contracts/client-account-change';
import {clientPermissionLabel,clientPermissionsJson} from './client-permissions-value';
export const CLIENT_ACCOUNT_CHANGE_MAX_BYTES=32768;
const COMMON=['operation','version','mutationId','reauthPassword'] as const;
function invalid():never{throw new Error('Invalid client account change');}
function record(value:unknown):Record<string,unknown>{
 if(!value||typeof value!=='object'||Array.isArray(value)||Object.getPrototypeOf(value)!==Object.prototype)invalid();return value as Record<string,unknown>;
}
function exact(row:Record<string,unknown>,keys:readonly string[]){const own=Reflect.ownKeys(row);if(own.length!==keys.length||own.some(key=>typeof key!=='string'||!keys.includes(key)))invalid();}
/** Preserve credential bytes. Native hashing and reauthentication remain authoritative. */
function password(value:unknown):string{if(typeof value!=='string'||!value.isWellFormed()||value.length===0||Buffer.byteLength(value,'utf8')>4096)invalid();return value;}
export function clientAccountChangeInput(value:unknown):ClientAccountChangeInput{
 try{
  const row=record(value);
  if(row.operation!=='create'&&row.operation!=='delete')invalid();
  exact(row,[...COMMON,...(row.operation==='create'?['login','password','displayName']:['targetId'])]);
  if(typeof row.version!=='string'||!/^sha256:[a-f0-9]{64}$/.test(row.version)||typeof row.mutationId!=='string'||!/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(row.mutationId))invalid();
  const reauthPassword=password(row.reauthPassword);
  if(row.operation==='create'){
   if(typeof row.login!=='string'||!/^[a-z0-9][a-z0-9._-]{2,59}$/.test(row.login))invalid();
   const displayName=clientPermissionLabel(row.displayName);if(displayName.length===0)invalid();
   return {operation:'create',version:row.version,mutationId:row.mutationId,reauthPassword,login:row.login,password:password(row.password),displayName};
  }
  if(typeof row.targetId!=='number'||!Number.isSafeInteger(row.targetId)||row.targetId<1)invalid();
  return {operation:'delete',version:row.version,mutationId:row.mutationId,reauthPassword,targetId:row.targetId};
 }catch{invalid();}
}
/** Parse raw bytes before schema validation to retain duplicate-key/integer proof.
 * Call clientAccountChangeInput on the returned value; this function grants nothing. */
export function clientAccountChangeJson(bytes:Uint8Array):unknown{
 try{if(!(bytes instanceof Uint8Array)||bytes.byteLength===0||bytes.byteLength>CLIENT_ACCOUNT_CHANGE_MAX_BYTES)invalid();return clientPermissionsJson(bytes);}catch{invalid();}
}
