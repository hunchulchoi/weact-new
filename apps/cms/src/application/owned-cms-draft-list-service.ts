import 'server-only';
import type {OwnedCmsDraftList,OwnedCmsDraftListItem,OwnedCmsDraftListReader,OwnedDraftResource} from '../contracts/owned-cms-draft';
import type {OwnedSessionProof} from '../contracts/owned-cms-session';
import {CmsDraftServiceError} from './cms-draft-service';
import {CmsSessionError} from './cms-session-resolver';

function fail(code:ConstructorParameters<typeof CmsDraftServiceError>[0]):never{throw new CmsDraftServiceError(code);}
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
function token(value:unknown):string{if(typeof value!=='string'||!/^[a-f0-9]{64}$/.test(value))fail('AUTH_REQUIRED');return value;}
function pageSize(value:unknown):number{if(!Number.isSafeInteger(value)||(value as number)<1||(value as number)>50)fail('INVALID_REQUEST');return value as number;}
function proof(value:unknown):OwnedSessionProof{
 if(!value||typeof value!=='object'||Array.isArray(value)||Object.getPrototypeOf(value)!==Object.prototype)fail('SOURCE_UNAVAILABLE');
 const row=value as Record<string,unknown>;
 if(typeof row.actorId!=='string'||!row.actorId||row.actorId.length>128||typeof row.sessionId!=='string'||!UUID.test(row.sessionId)||
  !Number.isSafeInteger(row.expiresAt)||(row.expiresAt as number)<=Date.now()||typeof row.identityVersion!=='string'||!/^sha256:[a-f0-9]{64}$/.test(row.identityVersion))fail('SOURCE_UNAVAILABLE');
 return {actorId:row.actorId,sessionId:row.sessionId,expiresAt:row.expiresAt as number,identityVersion:row.identityVersion};
}
function same(a:unknown,b:unknown):boolean{return JSON.stringify(a)===JSON.stringify(b);}
function versionOf(value:unknown):number{
 const number=typeof value==='number'?value:typeof value==='string'&&/^[1-9][0-9]*$/.test(value)?Number(value):NaN;
 if(!Number.isSafeInteger(number)||number<1)fail('SOURCE_UNAVAILABLE');return number;
}
function item(value:unknown):OwnedCmsDraftListItem{
 if(!value||typeof value!=='object'||Array.isArray(value)||Object.getPrototypeOf(value)!==Object.prototype||Reflect.ownKeys(value).length!==6)fail('SOURCE_UNAVAILABLE');
 const row=value as Record<string,unknown>,version=versionOf(row.version);
 if(typeof row.id!=='string'||!UUID.test(row.id)||typeof row.resource!=='string'||!['stories.rescue','stories.animal_updates','stories.press','stories.notice','stories.report'].includes(row.resource)||
  typeof row.title!=='string'||!row.title.isWellFormed()||!row.title.trim()||[...row.title].length>300||Buffer.byteLength(row.title)>1200||
  typeof row.updatedAt!=='string'||!/^(?!0000)\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(row.updatedAt)||!Number.isFinite(Date.parse(row.updatedAt))||new Date(row.updatedAt).toISOString().replace('.000Z','Z')!==row.updatedAt||
  !['draft','published','revoked','scheduled'].includes(row.status as string))fail('SOURCE_UNAVAILABLE');
 return {id:row.id,resource:row.resource as OwnedDraftResource,version,title:row.title,updatedAt:row.updatedAt,status:row.status as OwnedCmsDraftListItem['status']};
}
function list(value:unknown,limit:number):OwnedCmsDraftList{
 if(!value||typeof value!=='object'||Array.isArray(value)||Object.getPrototypeOf(value)!==Object.prototype||Reflect.ownKeys(value).length!==2)fail('SOURCE_UNAVAILABLE');
 const row=value as Record<string,unknown>;
 if(!Array.isArray(row.items)||row.items.length>limit||typeof row.hasMore!=='boolean')fail('SOURCE_UNAVAILABLE');
 const items=row.items.map(item),ids=new Set(items.map(value=>value.id));if(ids.size!==items.length)fail('SOURCE_UNAVAILABLE');
 return {items,hasMore:row.hasMore};
}

/** Current-session, exact-actor metadata list; never reads or returns bodies or revisions. */
export class OwnedCmsDraftListService{
 constructor(private readonly ports:{sessions:{resolve(opaqueToken:unknown):Promise<OwnedSessionProof>};drafts:OwnedCmsDraftListReader}){}
 async list(opaqueSession:unknown,requestedLimit:unknown=50):Promise<OwnedCmsDraftList>{
  const credential=token(opaqueSession),limit=pageSize(requestedLimit);
  try{
   const initial=proof(await this.ports.sessions.resolve(credential));
   const result=list(await this.ports.drafts.listOwned(initial.actorId,limit),limit);
   const current=proof(await this.ports.sessions.resolve(credential));if(!same(initial,current))fail('FORBIDDEN');
   return structuredClone(result);
  }catch(error){if(error instanceof CmsDraftServiceError||error instanceof CmsSessionError)throw error;fail('SOURCE_UNAVAILABLE');}
 }
}
