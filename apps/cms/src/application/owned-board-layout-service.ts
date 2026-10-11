import type {BoardLayoutSaveInput,BoardLayoutsPage} from '../contracts/board-layouts';
import {BOARD_LAYOUT_RESOURCES,boardLayoutSaveInput} from '../contracts/board-layouts';
import type {OwnedSessionProof} from '../contracts/owned-cms-session';
import type {OwnedCmsAccessGrant} from '../infrastructure/postgres-owned-cms-access-repository';
import type {BoardLayoutSnapshot,PostgresBoardLayoutRepository} from '../infrastructure/postgres-board-layout-repository';
import {CmsSessionError} from './cms-session-resolver';
export class BoardLayoutServiceError extends Error{constructor(public readonly code:'INVALID_REQUEST'|'AUTH_REQUIRED'|'FORBIDDEN'|'CONFLICT'|'SOURCE_UNAVAILABLE'){super('CMS board layout operation failed');this.name='BoardLayoutServiceError';}get status(){return {INVALID_REQUEST:400,AUTH_REQUIRED:401,FORBIDDEN:403,CONFLICT:409,SOURCE_UNAVAILABLE:503}[this.code];}}
type Sessions={resolve(token:string):Promise<OwnedSessionProof>};type Access={resolve(actorId:string,resource:string):Promise<OwnedCmsAccessGrant|null>};type Repository=Pick<PostgresBoardLayoutRepository,'list'|'save'>;
const fail=(code:ConstructorParameters<typeof BoardLayoutServiceError>[0]):never=>{throw new BoardLayoutServiceError(code)};
const labels=['구조 소식','구조 동물 소식','언론 보도','공지사항','활동 보고'];
function page(actorId:string,editable:boolean,snapshot:BoardLayoutSnapshot):BoardLayoutsPage{if(snapshot.tabs.length!==5||snapshot.tabs.some((tab,index)=>tab.resource!==BOARD_LAYOUT_RESOURCES[index]))return fail('SOURCE_UNAVAILABLE');return {actor:{id:actorId,label:'CMS 담당자'},version:snapshot.version,writesEnabled:editable,tabs:snapshot.tabs.map((tab,index)=>({resource:tab.resource,label:labels[index]!,layout:tab.layout,canEdit:editable}))};}
export class OwnedBoardLayoutService{
 constructor(private readonly ports:{sessions:Sessions;access:Access;repository:Repository}){}
 private async authority(token:string,write:boolean){const proof=await this.ports.sessions.resolve(token).catch(error=>{if(error instanceof CmsSessionError)throw error;return fail('SOURCE_UNAVAILABLE');});const resolved=await this.ports.access.resolve(proof.actorId,'board_layouts').catch(()=>fail('SOURCE_UNAVAILABLE'));if(!resolved)throw new BoardLayoutServiceError('FORBIDDEN');const grant:OwnedCmsAccessGrant=resolved;if(grant.actorId!==proof.actorId||grant.resource!=='board_layouts'||grant.view!==true||write&&grant.edit!==true)throw new BoardLayoutServiceError('FORBIDDEN');return {proof,grant};}
 async list(token:string):Promise<BoardLayoutsPage>{const {proof,grant}=await this.authority(token,false);const result=await this.ports.repository.list().catch(()=>fail('SOURCE_UNAVAILABLE'));return page(proof.actorId,grant.edit===true,result);}
 async save(token:string,value:unknown):Promise<BoardLayoutsPage>{let input:BoardLayoutSaveInput;try{input=boardLayoutSaveInput(value);}catch{return fail('INVALID_REQUEST');}const {proof,grant}=await this.authority(token,true);let saved;try{saved=await this.ports.repository.save(proof.actorId,input);}catch(error){if(error&&typeof error==='object'&&(error as {code?:unknown}).code==='CONFLICT')return fail('CONFLICT');return fail('SOURCE_UNAVAILABLE');}const result=page(proof.actorId,grant.edit===true,saved);if(result.version===input.version||result.tabs.find(tab=>tab.resource===input.resource)?.layout!==input.layout)return fail('SOURCE_UNAVAILABLE');return result;}
}
