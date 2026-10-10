import 'server-only';
import {MAX_CLIENT_ACCOUNTS,type ClientAccountPage,type ClientAccountDelegation,type ClientAccountProtection} from '@/contracts/client-accounts';
function exact(value:unknown,keys:string[]):Record<string,unknown>{
 if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).length!==keys.length||keys.some(key=>!Object.hasOwn(value,key)))throw new Error('Invalid account projection');
 return value as Record<string,unknown>;
}
function id(value:unknown):number{if(!Number.isSafeInteger(value)||(value as number)<1)throw new Error('Invalid account identity');return value as number;}
function label(value:unknown):string{if(typeof value!=='string'||value.length>500||!value.isWellFormed()||Array.from(value).length>250||new TextEncoder().encode(value).byteLength>1000||/[\u0000-\u001f\u007f]/.test(value))throw new Error('Invalid account label');return value;}
function delegation(value:unknown):ClientAccountDelegation{const row=exact(value,['create','delete']);if(typeof row.create!=='boolean'||typeof row.delete!=='boolean')throw new Error('Invalid account delegation');return {create:row.create,delete:row.delete};}
/** No role, email, credentials, raw metadata, or caller-provided authority enter this DTO. */
export function clientAccountsValue(value:unknown,actorId:number):ClientAccountPage{
 const row=exact(value,['actor','version','canEdit','delegation','clients']),actor=exact(row.actor,['id','label']);
 if(id(actor.id)!==id(actorId)||row.canEdit!==false||typeof row.version!=='string'||!/^sha256:[a-f0-9]{64}$/.test(row.version)||!Array.isArray(row.clients)||row.clients.length>MAX_CLIENT_ACCOUNTS)throw new Error('Invalid account snapshot');
 let previous=0;
 const clients=row.clients.map(value=>{
  const client=exact(value,['id','label','disabled','delegation','protectedReasons']),clientId=id(client.id);
  if(clientId<=previous||typeof client.disabled!=='boolean'||!Array.isArray(client.protectedReasons)||client.protectedReasons.length>2||new Set(client.protectedReasons).size!==client.protectedReasons.length||client.protectedReasons.some(reason=>!['self','last_account_manager'].includes(reason)))throw new Error('Invalid account row');
  previous=clientId;return {id:clientId,label:label(client.label),disabled:client.disabled,delegation:delegation(client.delegation),protectedReasons:client.protectedReasons as ClientAccountProtection[]};
 });
 const managers=clients.filter(client=>!client.disabled&&(client.delegation.create||client.delegation.delete));
 for(const client of clients){const expected:ClientAccountProtection[]=[];if(client.id===actorId)expected.push('self');if(managers.length===1&&managers[0]===client)expected.push('last_account_manager');if(JSON.stringify(expected)!==JSON.stringify(client.protectedReasons))throw new Error('Invalid protection projection');}
 const actorDelegation=delegation(row.delegation),actorClient=clients.find(client=>client.id===actorId);
 if(actorClient&&(actorClient.disabled||JSON.stringify(actorClient.delegation)!==JSON.stringify(actorDelegation)))throw new Error('Invalid actor delegation');
 return {actor:{id:actorId,label:label(actor.label)},version:row.version,canEdit:false,delegation:actorDelegation,clients};
}
