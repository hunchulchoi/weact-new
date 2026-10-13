import 'server-only';
import {createHash} from 'node:crypto';
import {OWNED_DRAFT_RESOURCES,type OwnedCmsDraft,type OwnedDraftResource} from '../contracts/owned-cms-draft';
import type {OwnedPublicationAuthority,OwnedPublicationAuthorityPort,OwnedPublicationRepository,OwnedPublicationRequest,OwnedPublicSnapshot} from '../contracts/owned-cms-publication';
import type {OwnedDraftPreviewRenderer} from '../contracts/owned-cms-draft-preview';
import type {PublicRichBlock,PublicRichDocument,PublicRichInline} from '../contracts/public-rich-body';
import {publicRichBodyValue} from '../lib/public-rich-body';
import {CmsSessionError} from './cms-session-resolver';

export class CmsPublicationServiceError extends Error{
 constructor(public readonly code:'INVALID_REQUEST'|'AUTH_REQUIRED'|'FORBIDDEN'|'CONFLICT'|'SOURCE_UNAVAILABLE'){
  super('CMS publication operation failed');this.name='CmsPublicationServiceError';
 }
 get status(){return {INVALID_REQUEST:400,AUTH_REQUIRED:401,FORBIDDEN:403,CONFLICT:409,SOURCE_UNAVAILABLE:503}[this.code];}
}
function fail(code:ConstructorParameters<typeof CmsPublicationServiceError>[0]):never{throw new CmsPublicationServiceError(code);}
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const DIGEST=/^sha256:[a-f0-9]{64}$/;
function request(value:unknown):OwnedPublicationRequest{
 try{
  if(!value||typeof value!=='object'||Array.isArray(value)||Object.getPrototypeOf(value)!==Object.prototype)fail('INVALID_REQUEST');
  const row=value as Record<string,unknown>;
  if(Reflect.ownKeys(row).length!==3||!['resource','id','version'].every(key=>Object.hasOwn(row,key))||
   !OWNED_DRAFT_RESOURCES.includes(row.resource as OwnedDraftResource)||typeof row.id!=='string'||!UUID.test(row.id)||
   !Number.isSafeInteger(row.version)||(row.version as number)<1)fail('INVALID_REQUEST');
  return {resource:row.resource as OwnedDraftResource,id:row.id,version:row.version as number};
 }catch{fail('INVALID_REQUEST');}
}
function authority(value:unknown):OwnedPublicationAuthority{
 if(!value)fail('FORBIDDEN');
 const row=value as Record<string,unknown>;
 if(!row||typeof row!=='object'||Array.isArray(row)||Object.getPrototypeOf(row)!==Object.prototype||Reflect.ownKeys(row).length!==2||
  typeof row.actorId!=='string'||!row.actorId||row.actorId.length>128||/[\u0000-\u001f\u007f]/.test(row.actorId)||
  typeof row.identityVersion!=='string'||!DIGEST.test(row.identityVersion))fail('SOURCE_UNAVAILABLE');
 return {actorId:row.actorId,identityVersion:row.identityVersion};
}
const same=(a:unknown,b:unknown)=>JSON.stringify(a)===JSON.stringify(b);
function date(value:unknown):string{
 if(typeof value!=='string'||!/^(?!0000)\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(value)||!Number.isFinite(Date.parse(value))||new Date(value).toISOString().replace('.000Z','Z')!==value)fail('SOURCE_UNAVAILABLE');return value;
}
function draft(value:unknown,input:OwnedPublicationRequest,principal:OwnedPublicationAuthority):OwnedCmsDraft{
 if(value===null)fail('CONFLICT');
 const row=value as Record<string,unknown>;
 if(!row||typeof row!=='object'||Array.isArray(row)||Object.getPrototypeOf(row)!==Object.prototype||
  !['id','source','status','resource','version','authorId','title','body','createdAt','updatedAt'].every(key=>Object.hasOwn(row,key))||
  row.id!==input.id||row.source!=='next'||row.status!=='draft'||row.resource!==input.resource||row.authorId!==principal.actorId)fail('FORBIDDEN');
 if(row.version!==input.version)fail('CONFLICT');
 if(!Number.isSafeInteger(row.version)||(row.version as number)<1||typeof row.title!=='string'||!row.title.isWellFormed()||!row.title.trim()||
  typeof row.body!=='string'||!row.body.isWellFormed()||Buffer.byteLength(row.body,'utf8')>2*1024*1024)fail('SOURCE_UNAVAILABLE');
 const createdAt=date(row.createdAt),updatedAt=date(row.updatedAt);if(updatedAt<createdAt)fail('SOURCE_UNAVAILABLE');
 return {id:input.id,source:'next',status:'draft',resource:input.resource,version:row.version as number,authorId:principal.actorId,title:row.title,body:row.body,createdAt,updatedAt};
}
function inlineText(value:PublicRichInline):string{return value.type==='text'?value.text:value.type==='hardBreak'?' ':'';}
function blockText(block:PublicRichBlock):string{
 if(block.type==='paragraph'||block.type==='heading')return block.content.map(inlineText).join('');
 if(block.type==='blockquote')return block.content.map(blockText).join(' ');
 if(block.type==='bulletList'||block.type==='orderedList')return block.content.map(item=>item.content.map(blockText).join(' ')).join(' ');
 if(block.type==='table')return block.content.map(row=>row.content.map(cell=>cell.content.map(blockText).join(' ')).join(' ')).join(' ');
 return '';
}
function canonical(value:unknown):unknown{
 if(Array.isArray(value))return value.map(canonical);
 if(value&&typeof value==='object')return Object.fromEntries(Object.keys(value).sort().map(key=>[key,canonical((value as Record<string,unknown>)[key])]));
 return value;
}
function snapshotVersion(value:Omit<OwnedPublicSnapshot,'version'|'status'>):string{
 return 'sha256:'+createHash('sha256').update(JSON.stringify(canonical(value))).digest('hex');
}
function summary(document:PublicRichDocument):string{
 const text=document.content.map(blockText).join(' ').replace(/\s+/gu,' ').trim();return [...text].slice(0,300).join('');
}
function rendered(value:unknown):{document:PublicRichDocument;omittedMedia:number;omittedLinks:number}{
 if(!value||typeof value!=='object'||Array.isArray(value)||Object.getPrototypeOf(value)!==Object.prototype)fail('SOURCE_UNAVAILABLE');
 const row=value as Record<string,unknown>;
 if(!row.document||typeof row.document!=='object'||!Array.isArray((row.document as Record<string,unknown>).content)||
  (row.document as Record<string,unknown>).type!=='doc'||!Number.isSafeInteger(row.omittedMedia)||(row.omittedMedia as number)<0||(row.omittedMedia as number)>10000||
  !Number.isSafeInteger(row.omittedLinks)||(row.omittedLinks as number)<0||(row.omittedLinks as number)>10000)fail('SOURCE_UNAVAILABLE');
 const clean=publicRichBodyValue(row.document);
 if(clean.omittedMedia!==0||clean.omittedLinks!==0||JSON.stringify(canonical(clean.document))!==JSON.stringify(canonical(row.document)))fail('SOURCE_UNAVAILABLE');
 return {document:clean.document,omittedMedia:row.omittedMedia as number,omittedLinks:row.omittedLinks as number};
}
function fixedToken(value:unknown):string{
 if(typeof value!=='string'||!/^[a-f0-9]{64}$/.test(value))fail('AUTH_REQUIRED');return value;
}

/**
 * First-publish and revoke for newly authored UUID content only. This checkpoint
 * intentionally uses a narrow owner-only policy because the imported CMS
 * capability/policy contract has no verified publish grant mapping yet.
 */
export class OwnedCmsPublicationService{
 constructor(private readonly ports:{repository:OwnedPublicationRepository;authority:OwnedPublicationAuthorityPort;renderer:OwnedDraftPreviewRenderer}){}
 private async principal(token:string,operation:'publish'|'revoke',input:OwnedPublicationRequest):Promise<OwnedPublicationAuthority>{
  try{return authority(await this.ports.authority.authorize(token,operation,input.resource,input.id));}
  catch(error){if(error instanceof CmsPublicationServiceError||error instanceof CmsSessionError){if(error instanceof CmsSessionError&&error.code==='AUTH_REQUIRED')fail('AUTH_REQUIRED');throw error;}fail('SOURCE_UNAVAILABLE');}
 }
 private async current(token:string,operation:'publish'|'revoke',input:OwnedPublicationRequest,initial:OwnedPublicationAuthority):Promise<void>{
  const current=await this.principal(token,operation,input);if(!same(current,initial))fail('FORBIDDEN');
 }
 async publish(opaqueSession:unknown,value:unknown):Promise<{contentId:string;version:string;status:'published'}>{
  const token=fixedToken(opaqueSession),input=request(value),initial=await this.principal(token,'publish',input);
  try{return await this.ports.repository.transaction(async tx=>{
   const current=draft(await tx.lockDraft(input.id),input,initial);
   await this.current(token,'publish',input,initial);
   if(await tx.readPublication(input.id)!==null)fail('CONFLICT');
   const body=rendered(await this.ports.renderer.render(current.body));
   const timestamp=date(await tx.transactionTime());
   const metadata=await tx.readMetadata?.(current.id);
   const base={contentId:current.id,resource:current.resource,title:current.title.trim(),summary:metadata?.summary||summary(body.document),document:body.document,
    omittedMedia:body.omittedMedia,omittedLinks:body.omittedLinks,publishedAt:metadata?.publishAt??timestamp,modifiedAt:timestamp};
   const receipt:OwnedPublicSnapshot={...base,version:snapshotVersion(base),status:'published'};
   if(!await tx.insertPublication(receipt))fail('CONFLICT');
   await this.current(token,'publish',input,initial);
   return {contentId:current.id,version:receipt.version,status:'published'};
  });}catch(error){if(error instanceof CmsPublicationServiceError||error instanceof CmsSessionError){if(error instanceof CmsSessionError&&error.code==='AUTH_REQUIRED')fail('AUTH_REQUIRED');throw error;}fail('SOURCE_UNAVAILABLE');}
 }
 async revoke(opaqueSession:unknown,value:unknown):Promise<{contentId:string;status:'revoked'}>{
  const token=fixedToken(opaqueSession),input=request(value),initial=await this.principal(token,'revoke',input);
  try{return await this.ports.repository.transaction(async tx=>{
   const current=draft(await tx.lockDraft(input.id),input,initial);
   await this.current(token,'revoke',input,initial);
   const published=await tx.readPublication(input.id);
   if(!published||published.status!=='published')fail('CONFLICT');
   if(published.contentId!==input.id||published.resource!==input.resource||!DIGEST.test(published.version))fail('SOURCE_UNAVAILABLE');
   if(!await tx.revokePublication(input.id,published.version))fail('CONFLICT');
   await this.current(token,'revoke',input,initial);
   return {contentId:current.id,status:'revoked'};
  });}catch(error){if(error instanceof CmsPublicationServiceError||error instanceof CmsSessionError){if(error instanceof CmsSessionError&&error.code==='AUTH_REQUIRED')fail('AUTH_REQUIRED');throw error;}fail('SOURCE_UNAVAILABLE');}
 }
}
