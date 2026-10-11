import {clientPermissionsValue} from '@/contracts/client-permission-values';
import {CLIENT_PERMISSION_RESOURCES as IDS,clientPermissionIsPage,type ClientPermissionsPage} from '@/contracts/client-permissions';
import type {ClientPermissionChangeInput} from '@/contracts/client-permission-change';
import type {ClientPermissionMutationChange,ClientPermissionMutationResult} from '@/contracts/client-permission-mutation';
import {EditorRequestError} from './editor/request-error';
import {managementBrowserRequest as request} from './cms-management-browser-request';
const OPS=['view','create','edit','delete'] as const;
const unavailable=()=>new EditorRequestError('SOURCE_UNAVAILABLE');
export async function clientPermissionBrowserRead(signal:AbortSignal):Promise<ClientPermissionsPage>{
 const value=await request('/api/cms/client-permissions',undefined,signal);
 try{return clientPermissionsValue(value,(value as ClientPermissionsPage)?.actor?.id);}catch{throw unavailable();}
}
/** Bind the sanitized native audit receipt to the exact current reviewed policy. */
export async function clientPermissionBrowserChange(page:ClientPermissionsPage,input:ClientPermissionChangeInput,signal:AbortSignal):Promise<ClientPermissionMutationResult>{
 const before=clientPermissionsValue(page,page.actor.id),target=before.clients.find(c=>c.id===input.targetId);
 if(!target||target.disabled||target.id===before.actor.id||input.version!==before.version)throw new EditorRequestError('FORBIDDEN');
 const expected:ClientPermissionMutationChange[]=[];
 for(const row of target.resources)for(const operation of OPS){
  if(clientPermissionIsPage(row.id)&&(operation==='create'||operation==='delete'))continue;
  const value=input.resources[row.id]?.[operation];if(typeof value!=='boolean')throw new EditorRequestError('INVALID_REQUEST');
  if((row.operations[operation]==='allow')!==value)expected.push({resource:row.id,operation,before:row.operations[operation] as 'allow'|'deny'|'unset',after:value?'allow':'deny'});
 }
 for(const operation of ['create','delete'] as const){const value=input.accounts[operation];if(typeof value!=='boolean')throw new EditorRequestError('INVALID_REQUEST');if(target.accounts[operation]!==value)expected.push({resource:'accounts',operation,before:target.accounts[operation]?'allow':'deny',after:value?'allow':'deny'});}
 if(!expected.length)throw new EditorRequestError('INVALID_REQUEST');
 const r=await request('/api/cms/client-permissions/change',input,signal) as Record<string,unknown>;
 const keys=['actorId','targetId','version','mutationId','changes','replayed'];
 if(!r||typeof r!=='object'||Array.isArray(r)||Reflect.ownKeys(r).length!==6||!keys.every(k=>Object.hasOwn(r,k))||r.actorId!==before.actor.id||r.targetId!==target.id||r.mutationId!==input.mutationId||typeof r.version!=='string'||!/^sha256:[a-f0-9]{64}$/.test(r.version)||r.version===before.version||typeof r.replayed!=='boolean'||!Array.isArray(r.changes)||r.changes.length!==expected.length)throw unavailable();
 const changes=r.changes.map((raw,index)=>{
  const c=raw as Record<string,unknown>,e=expected[index],fields=['resource','operation','before','after'] as const;
  if(!c||typeof c!=='object'||Array.isArray(c)||Reflect.ownKeys(c).length!==4||fields.some(k=>!Object.hasOwn(c,k)||(k==='before'&&e.resource==='accounts'? !['allow','deny','unset'].includes(c[k] as string)||(c[k]==='allow')!==(e[k]==='allow'):c[k]!==e[k])))throw unavailable();
  return {...e,before:c.before as ClientPermissionMutationChange['before']};
 });
 return {actorId:before.actor.id,targetId:target.id,version:r.version,mutationId:input.mutationId,changes,replayed:r.replayed};
}
