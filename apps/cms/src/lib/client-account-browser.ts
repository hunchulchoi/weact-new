import {clientAccountsValue} from '@/contracts/client-account-values';
import type {ClientAccountPage} from '@/contracts/client-accounts';
import type {ClientAccountChangeInput} from '@/contracts/client-account-change';
import type {ClientAccountMutationResult} from '@/contracts/client-account-mutation';
import {EditorRequestError} from '@/lib/editor/request-error';
import {managementBrowserRequest as request} from './cms-management-browser-request';
function unavailable():never{throw new EditorRequestError('SOURCE_UNAVAILABLE');}

export async function clientAccountBrowserRead(signal:AbortSignal):Promise<ClientAccountPage>{
 const value=await request('/api/cms/client-accounts',undefined,signal);
 const actor=(value as {actor?:{id?:number}})?.actor?.id;
 try{return clientAccountsValue(value,actor!);}catch{return unavailable();}
}
export async function clientAccountBrowserChange(page:ClientAccountPage,input:ClientAccountChangeInput,signal:AbortSignal):Promise<ClientAccountMutationResult>{
 const before=clientAccountsValue(page,page.actor.id);
 if(input.version!==before.version)throw new EditorRequestError('CONFLICT');
 if(!before.delegation[input.operation])throw new EditorRequestError('FORBIDDEN');
 const target=input.operation==='delete'?before.clients.find(row=>row.id===input.targetId):undefined;
 if(input.operation==='delete'&&(!target||target.disabled||target.protectedReasons.length||target.id===before.actor.id))throw new EditorRequestError('FORBIDDEN');
 const v=await request('/api/cms/client-accounts/change',input,signal) as Record<string,unknown>;
 if(!v||typeof v!=='object'||Array.isArray(v)||Reflect.ownKeys(v).length!==6||!['actorId','operation','targetId','version','mutationId','replayed'].every(k=>Object.hasOwn(v,k))||v.actorId!==before.actor.id||v.operation!==input.operation||!Number.isSafeInteger(v.targetId)||(v.targetId as number)<1||v.targetId===before.actor.id||typeof v.version!=='string'||!/^sha256:[a-f0-9]{64}$/.test(v.version)||v.version===before.version||v.mutationId!==input.mutationId||typeof v.replayed!=='boolean'||(input.operation==='delete'?v.targetId!==input.targetId:before.clients.some(row=>row.id===v.targetId)))return unavailable();
 return {actorId:before.actor.id,operation:input.operation,targetId:v.targetId as number,version:v.version,mutationId:input.mutationId,replayed:v.replayed};
}
