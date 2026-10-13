import {OWNED_DRAFT_RESOURCES,type DraftAuthorityPort,type OwnedDraftOperation,type OwnedDraftResource} from '../contracts/owned-cms-draft';

export type OwnedDraftSessionPort={resolve():Promise<{actorId:string;identityVersion:string}>};
export type OwnedDraftResourceAccessPort={resolve(actorId:string,resource:string):Promise<unknown>};
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const VERSION=/^sha256:[a-f0-9]{64}$/;
const ACTOR=/^[^\u0000-\u001f\u007f]{1,128}$/u;
const operations:Record<OwnedDraftOperation,'fullRead'|'create'|'edit'|'delete'>={read:'fullRead',delete:'delete',create:'create',update:'edit'};

/** Re-resolves the current session and exact resource grant for each draft operation. */
export class OwnedCmsDraftAuthority implements DraftAuthorityPort{
 constructor(private readonly ports:{sessions:OwnedDraftSessionPort;access:OwnedDraftResourceAccessPort}){}
 async authorize(operation:OwnedDraftOperation,resource:OwnedDraftResource,id:string|null){
  if(!OWNED_DRAFT_RESOURCES.includes(resource)||!Object.hasOwn(operations,operation)||
   (operation==='create'?id!==null:typeof id!=='string'||!UUID.test(id)))return null;
  const proof=await this.ports.sessions.resolve();
  if(!proof||typeof proof.actorId!=='string'||!ACTOR.test(proof.actorId)||Buffer.byteLength(proof.actorId)>512||!VERSION.test(proof.identityVersion))return null;
  const grant=await this.ports.access.resolve(proof.actorId,resource);
  if(!grant||typeof grant!=='object'||Array.isArray(grant)||Object.getPrototypeOf(grant)!==Object.prototype)return null;
  const row=grant as Record<string,unknown>;
  if(row.actorId!==proof.actorId||row.resource!==resource||
   !['view','fullRead','create','edit','delete','publish'].every(key=>typeof row[key]==='boolean'))return null;
  // These are independent permission bits. Roles and general view access never imply writes.
  // Authors with create/edit may re-open their own drafts even without private fullRead.
  if(row.view!==true)return null;
  if(operation==='read'){
   if(row.fullRead!==true&&row.edit!==true&&row.create!==true)return null;
  }else if(row[operations[operation]]!==true)return null;
  return {actorId:proof.actorId,version:proof.identityVersion};
 }
}
