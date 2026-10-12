import type {PopupPage,PopupRecord,PopupSaveInput} from '../contracts/popups';
import type {OwnedSessionProof} from '../contracts/owned-cms-session';
import type {OwnedCmsAccessGrant} from '../infrastructure/postgres-owned-cms-access-repository';
import {CmsSessionError} from './cms-session-resolver';
import {popupInputValue} from '../server/popup-input';
import {popupRecordValue} from '../server/popup-value';

export class CmsPopupServiceError extends Error{
 constructor(public readonly code:'INVALID_REQUEST'|'AUTH_REQUIRED'|'FORBIDDEN'|'CONFLICT'|'SOURCE_UNAVAILABLE') {super('CMS popup operation failed');this.name='CmsPopupServiceError';}
 get status(){return {INVALID_REQUEST:400,AUTH_REQUIRED:401,FORBIDDEN:403,CONFLICT:409,SOURCE_UNAVAILABLE:503}[this.code];}
}
export interface OwnedPopupRepository{list():Promise<unknown[]>;save(actorId:string,input:PopupSaveInput,updatedAt:string):Promise<unknown>}
type SessionPort={resolve(token:string):Promise<OwnedSessionProof>};
type AccessPort={resolve(actorId:string,resource:string):Promise<OwnedCmsAccessGrant|null>};
const fail=(code:ConstructorParameters<typeof CmsPopupServiceError>[0]):never=>{throw new CmsPopupServiceError(code)};
const date=(epoch:number)=>new Date(Math.floor(epoch/1000)*1000).toISOString().replace('.000Z','Z');

/** Next-owned popup service. Every request resolves a current native session and explicit popup grant. */
export class OwnedCmsPopupService{
 constructor(private readonly ports:{sessions:SessionPort;access:AccessPort;repository:OwnedPopupRepository;now?:()=>number}){}
 private async authority(token:string,permission:'view'|'create'|'edit'){
  const proof=await this.ports.sessions.resolve(token).catch(error=>{if(error instanceof CmsSessionError)throw error;return fail('SOURCE_UNAVAILABLE');});
  const grant=await this.ports.access.resolve(proof.actorId,'popups').catch(()=>fail('SOURCE_UNAVAILABLE'));
  if(!grant||grant.actorId!==proof.actorId||grant.resource!=='popups')return fail('FORBIDDEN');
  if(grant.view!==true||permission!=='view'&&grant[permission]!==true)fail('FORBIDDEN');
  return {proof,grant};
 }
 async list(token:string):Promise<PopupPage>{
  const {grant}=await this.authority(token,'view');const raw=await this.ports.repository.list().catch(()=>fail('SOURCE_UNAVAILABLE'));
  if(!Array.isArray(raw)||raw.length>20)fail('SOURCE_UNAVAILABLE');
  try{
   const items=raw.map(popupRecordValue);if(new Set(items.map(row=>row.id)).size!==items.length)fail('SOURCE_UNAVAILABLE');
   const asOf=date(this.ports.now?.()??Date.now());
   return {items,operations:{view:true,create:grant.create===true,edit:grant.edit===true,stop:grant.edit===true},asOf};
  }catch{return fail('SOURCE_UNAVAILABLE');}
 }
 async save(token:string,value:unknown):Promise<PopupRecord>{
  const input=(()=>{try{return popupInputValue(value);}catch{return fail('INVALID_REQUEST');}})();
  const {proof}=await this.authority(token,input.id===null?'create':'edit');
  const now=date(this.ports.now?.()??Date.now());const raw=await this.ports.repository.save(proof.actorId,input,now).catch(error=>{if(error instanceof CmsPopupServiceError)throw error;if(error&&typeof error==='object'&&(error as {code?:unknown}).code==='CONFLICT')return fail('CONFLICT');return fail('SOURCE_UNAVAILABLE');});
  try{
   const saved=popupRecordValue(raw);
   if(saved.id!==(input.id??input.mutationId)||saved.version!==(input.version===null?1:input.version+1)||
    (['title','message','startsAt','endsAt','buttonLabel','buttonUrl','publication'] as const).some(key=>saved[key]!==input[key]))fail('SOURCE_UNAVAILABLE');
   return saved;
  }catch(error){if(error instanceof CmsPopupServiceError)throw error;return fail('SOURCE_UNAVAILABLE');}
 }
}
