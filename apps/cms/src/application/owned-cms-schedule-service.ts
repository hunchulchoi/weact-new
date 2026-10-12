import type {SchedulePage,ScheduleRecord,ScheduleSaveInput} from '../contracts/schedules';
import type {OwnedSessionProof} from '../contracts/owned-cms-session';
import type {OwnedCmsAccessGrant} from '../infrastructure/postgres-owned-cms-access-repository';
import {CmsSessionError} from './cms-session-resolver';
import {scheduleInputValue} from '../server/schedule-input';
import {scheduleRecordValue} from '../server/schedule-value';

export class CmsScheduleServiceError extends Error{
 constructor(public readonly code:'INVALID_REQUEST'|'AUTH_REQUIRED'|'FORBIDDEN'|'CONFLICT'|'SOURCE_UNAVAILABLE'){super('CMS schedule operation failed');this.name='CmsScheduleServiceError';}
 get status(){return {INVALID_REQUEST:400,AUTH_REQUIRED:401,FORBIDDEN:403,CONFLICT:409,SOURCE_UNAVAILABLE:503}[this.code];}
}
export interface OwnedScheduleRepository{list():Promise<unknown[]>;save(actorId:string,input:ScheduleSaveInput,updatedAt:string):Promise<unknown>}
type SessionPort={resolve(token:string):Promise<OwnedSessionProof>};
type AccessPort={resolve(actorId:string,resource:string):Promise<OwnedCmsAccessGrant|null>};
const fail=(code:ConstructorParameters<typeof CmsScheduleServiceError>[0]):never=>{throw new CmsScheduleServiceError(code)};
const date=(epoch:number)=>new Date(Math.floor(epoch/1000)*1000).toISOString().replace('.000Z','Z');

/** Schedule reads and writes require a current Next session and explicit schedules grant. */
export class OwnedCmsScheduleService{
 constructor(private readonly ports:{sessions:SessionPort;access:AccessPort;repository:OwnedScheduleRepository;now?:()=>number}){}
 private async authority(token:string,permission:'view'|'create'|'edit'){
  const proof=await this.ports.sessions.resolve(token).catch(error=>{if(error instanceof CmsSessionError)throw error;return fail('SOURCE_UNAVAILABLE');});
  const grant=await this.ports.access.resolve(proof.actorId,'schedules').catch(()=>fail('SOURCE_UNAVAILABLE'));
  if(!grant||grant.actorId!==proof.actorId||grant.resource!=='schedules')return fail('FORBIDDEN');
  if(grant.view!==true||permission!=='view'&&grant[permission]!==true)fail('FORBIDDEN');
  return {proof,grant};
 }
 async list(token:string):Promise<SchedulePage>{
  const {grant}=await this.authority(token,'view');const raw=await this.ports.repository.list().catch(()=>fail('SOURCE_UNAVAILABLE'));
  if(!Array.isArray(raw)||raw.length>100)fail('SOURCE_UNAVAILABLE');
  try{const items=raw.map(scheduleRecordValue);if(new Set(items.map(row=>row.id)).size!==items.length)fail('SOURCE_UNAVAILABLE');return {items,operations:{view:true,create:grant.create===true,edit:grant.edit===true,stop:grant.edit===true},asOf:date(this.ports.now?.()??Date.now())};}catch{return fail('SOURCE_UNAVAILABLE');}
 }
 async save(token:string,value:unknown):Promise<ScheduleRecord>{
  const input=(()=>{try{return scheduleInputValue(value);}catch{return fail('INVALID_REQUEST');}})();
  const {proof}=await this.authority(token,input.id===null?'create':'edit');
  const now=date(this.ports.now?.()??Date.now());const raw=await this.ports.repository.save(proof.actorId,input,now).catch(error=>{if(error instanceof CmsScheduleServiceError)throw error;if(error&&typeof error==='object'&&(error as {code?:unknown}).code==='CONFLICT')return fail('CONFLICT');return fail('SOURCE_UNAVAILABLE');});
  try{const saved=scheduleRecordValue(raw);if(saved.id!==(input.id??input.mutationId)||saved.version!==(input.version===null?1:input.version+1)||(['title','description','startsAt','endsAt','location','detailsUrl','publication'] as const).some(key=>saved[key]!==input[key]))fail('SOURCE_UNAVAILABLE');return saved;}catch(error){if(error instanceof CmsScheduleServiceError)throw error;return fail('SOURCE_UNAVAILABLE');}
 }
}
