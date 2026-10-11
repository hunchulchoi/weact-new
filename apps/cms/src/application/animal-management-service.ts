import type {DomainAnimalFilters,DomainAnimalPage,DomainAnimalDetail} from '../contracts/domain-animals';
import type {DomainAnimalHistory} from '../contracts/domain-animal-history';
import {animalNameMutationInput,type AnimalNameMutationInput} from '../contracts/domain-animal-mutation';
import {animalStateMutationInput,type AnimalStateMutationInput,canChangeAnimalState} from '../contracts/domain-animal-state';
import type {OwnedSessionProof} from '../contracts/owned-cms-session';
import type {OwnedCmsAccessGrant} from '../infrastructure/postgres-owned-cms-access-repository';
import type {PostgresAnimalManagementRepository} from '../infrastructure/postgres-animal-management-repository';
import {CmsSessionError} from './cms-session-resolver';
import {animalFilters,animalPageValue,animalDetailValue,animalHistoryValue,animalId,animalVersion} from '../server/animal-value';
import {animalStateResult,animalStateUnchanged} from '../lib/animal-state-result';

export class AnimalManagementServiceError extends Error {
 constructor(public readonly code:'INVALID_REQUEST'|'AUTH_REQUIRED'|'FORBIDDEN'|'NOT_FOUND'|'CONFLICT'|'UNSUPPORTED_CONTENT'|'SOURCE_UNAVAILABLE'){
  super('CMS animal operation failed');this.name='AnimalManagementServiceError';
 }
 get status(){return {INVALID_REQUEST:400,AUTH_REQUIRED:401,FORBIDDEN:403,NOT_FOUND:404,CONFLICT:409,UNSUPPORTED_CONTENT:422,SOURCE_UNAVAILABLE:503}[this.code];}
}
type SessionPort={resolve(token:string):Promise<OwnedSessionProof>};
type AccessPort={resolve(actorId:string,resource:string):Promise<OwnedCmsAccessGrant|null>};
type Repository=Pick<PostgresAnimalManagementRepository,'list'|'detail'|'history'|'saveName'|'saveState'>;
const fail=(code:ConstructorParameters<typeof AnimalManagementServiceError>[0]):never=>{throw new AnimalManagementServiceError(code)};
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
function summary(raw:Record<string,unknown>){return {id:raw.id,version:Number(raw.version),name:raw.name,species:raw.species,protection:raw.protection,adoption:raw.adoption,application:raw.application,publication:raw.publication,isPublic:raw.isPublic,publicTab:raw.publicTab,updatedAt:raw.updatedAt,canEdit:false};}
function detail(raw:Record<string,unknown>,canEdit:boolean):DomainAnimalDetail{
 const value=animalDetailValue({...raw,version:Number(raw.version),canEdit,canChangeState:{adoption:canEdit,application:canEdit}},String(raw.id));
 return value;
}
function parseName(value:unknown):AnimalNameMutationInput{try{return animalNameMutationInput(value);}catch{return fail('INVALID_REQUEST');}}
function parseState(value:unknown):AnimalStateMutationInput{try{return animalStateMutationInput(value);}catch{return fail('INVALID_REQUEST');}}

/** Session, explicit animals ACL and database optimistic versions guard all staff animal operations. */
export class AnimalManagementService {
 constructor(private readonly ports:{sessions:SessionPort;access:AccessPort;repository:Repository}){}
 private async authority(token:string,edit=false){
  const session=await this.ports.sessions.resolve(token).catch(error=>{if(error instanceof CmsSessionError)throw error;return fail('SOURCE_UNAVAILABLE');});
  const resolved=await this.ports.access.resolve(session.actorId,'animals').catch(()=>fail('SOURCE_UNAVAILABLE'));
  if(!resolved)throw new AnimalManagementServiceError('FORBIDDEN');const grant:OwnedCmsAccessGrant=resolved;
  if(grant.actorId!==session.actorId||grant.resource!=='animals'||grant.view!==true||edit&&grant.edit!==true)throw new AnimalManagementServiceError('FORBIDDEN');
  return {session,grant};
 }
 async list(token:string,input:unknown):Promise<DomainAnimalPage>{
  const {grant}=await this.authority(token);let filters:DomainAnimalFilters;
  try{filters=animalFilters(input);}catch{return fail('INVALID_REQUEST');}
  const result=await this.ports.repository.list(filters).catch(()=>fail('SOURCE_UNAVAILABLE'));
  if(!result||!Number.isSafeInteger(result.total)||result.total<0||result.total>1000000||!Array.isArray(result.items)||result.items.length>24)fail('SOURCE_UNAVAILABLE');
  try{
   const page=animalPageValue({items:result.items.map(summary),total:result.total,offset:filters.offset,limit:24,hasMore:filters.offset+24<result.total},filters.offset);
   return page;
  }catch{return fail('SOURCE_UNAVAILABLE');}
 }
 async detail(token:string,id:string):Promise<DomainAnimalDetail>{
  const {grant}=await this.authority(token);if(!animalId(id))return fail('INVALID_REQUEST');
  const raw=await this.ports.repository.detail(id).catch(()=>fail('SOURCE_UNAVAILABLE'));if(!raw)return fail('NOT_FOUND');
  try{return detail(raw,grant.edit===true);}catch{return fail('SOURCE_UNAVAILABLE');}
 }
 async history(token:string,id:string,versionValue:number):Promise<DomainAnimalHistory>{
  await this.authority(token);if(!animalId(id)||!animalVersion(versionValue))return fail('INVALID_REQUEST');
  const raw=await this.ports.repository.history(id,versionValue).catch(error=>{if((error as {code?:unknown})?.code==='CONFLICT')return fail('CONFLICT');return fail('SOURCE_UNAVAILABLE');});
  if(!raw)return fail('NOT_FOUND');try{return animalHistoryValue(raw,id,versionValue);}catch{return fail('SOURCE_UNAVAILABLE');}
 }
 async saveName(token:string,id:string,value:unknown):Promise<DomainAnimalDetail>{
  const {session}=await this.authority(token,true);if(!animalId(id))return fail('INVALID_REQUEST');const input=parseName(value);
  const raw=await this.ports.repository.saveName({actorId:session.actorId,id,version:input.version,name:input.name,mutationId:input.mutationId}).catch(error=>this.repositoryError(error));
  try{const saved=detail(raw,true);if(saved.version!==input.version+1||saved.name!==input.name)fail('SOURCE_UNAVAILABLE');return saved;}catch(error){if(error instanceof AnimalManagementServiceError)throw error;return fail('SOURCE_UNAVAILABLE');}
 }
 async saveState(token:string,id:string,value:unknown):Promise<DomainAnimalDetail>{
  const {session}=await this.authority(token,true);if(!animalId(id))return fail('INVALID_REQUEST');const input=parseState(value);
  if(input.axis!=='adoption'&&input.axis!=='application')return fail('FORBIDDEN');
  const currentRaw=await this.ports.repository.detail(id).catch(()=>fail('SOURCE_UNAVAILABLE'));if(!currentRaw)return fail('NOT_FOUND');
  let current:DomainAnimalDetail;try{current=detail(currentRaw,true);}catch{return fail('SOURCE_UNAVAILABLE');}
  if(!canChangeAnimalState(current.canChangeState,input.axis))return fail('FORBIDDEN');
  const replaying=current.version===input.version+1;if(current.version!==input.version&&!replaying)return fail('CONFLICT');
  const raw=await this.ports.repository.saveState({actorId:session.actorId,id,mutation:input}).catch(error=>this.repositoryError(error));
  try{
   const saved=detail(raw,true);if(replaying){if(!animalStateUnchanged(current,saved))return fail('CONFLICT');return saved;}
   return animalStateResult(saved,current,input);
  }catch(error){if(error instanceof AnimalManagementServiceError)throw error;if((error as {code?:unknown})?.code==='UNSUPPORTED_CONTENT')return fail('UNSUPPORTED_CONTENT');return fail('SOURCE_UNAVAILABLE');}
 }
 private repositoryError(error:unknown):never{
  const code=error&&typeof error==='object'?(error as {code?:unknown}).code:undefined;
  if(code==='CONFLICT'||code==='NOT_FOUND')return fail(code);
  return fail('SOURCE_UNAVAILABLE');
 }
}
