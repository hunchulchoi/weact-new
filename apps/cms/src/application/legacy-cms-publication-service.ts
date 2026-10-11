import 'server-only';
import {createHash} from 'node:crypto';
import type {OwnedDraftResource} from '../contracts/owned-cms-draft';
import type {OwnedPublicationAuthority,OwnedPublicSnapshot} from '../contracts/owned-cms-publication';
import type {PublicRichBlock,PublicRichDocument,PublicRichInline} from '../contracts/public-rich-body';
import type {OwnedDraftPreviewRenderer} from '../contracts/owned-cms-draft-preview';
import {publicRichBodyValue} from '../lib/public-rich-body';
import {CmsPublicationServiceError} from './owned-cms-publication-service';
import {CmsSessionError} from './cms-session-resolver';

export type LegacyCmsPublicationDraft={id:string;source:'legacy';status:'draft';resource:OwnedDraftResource;version:number;authorId:string;title:string;body:string;
 createdAt:string;updatedAt:string;legacySourceId:string;legacySourcePostId:number|null;legacySourceUrl:string;legacyProjectionSha256:string;catalogProjectionSha256:string;catalogStatus:'published';catalogSourcePostId:number|null;catalogSourceUrl:string;currentVersion:string};
export type LegacyCmsPublicationRequest={resource:OwnedDraftResource;id:string;version:string};
export type LegacyCmsPublicationAuthority=OwnedPublicationAuthority&{edit:boolean;publish:boolean};
export interface LegacyCmsPublicationTransaction{
 lockLegacyDraft(id:string,resource:OwnedDraftResource):Promise<LegacyCmsPublicationDraft|null>;
 readPublication(id:string):Promise<OwnedPublicSnapshot|null>;
 transactionTime():Promise<string>;
 insertPublication(snapshot:OwnedPublicSnapshot):Promise<boolean>;
}
export interface LegacyCmsPublicationRepository{transaction<T>(callback:(tx:LegacyCmsPublicationTransaction)=>Promise<T>):Promise<T>}
export interface LegacyCmsPublicationAuthorityPort{
 /** Re-resolves a live Next session and explicit resource edit + publish grants. */
 authorize(token:string,resource:OwnedDraftResource,id:string):Promise<LegacyCmsPublicationAuthority|null>;
}

const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const HASH=/^sha256:[a-f0-9]{64}$/;
const RESOURCES:readonly OwnedDraftResource[]=['stories.rescue','stories.animal_updates','stories.press','stories.notice','stories.report'];
function fail(code:ConstructorParameters<typeof CmsPublicationServiceError>[0]):never{throw new CmsPublicationServiceError(code);}
function request(value:unknown):LegacyCmsPublicationRequest{
 if(!value||typeof value!=='object'||Array.isArray(value)||Object.getPrototypeOf(value)!==Object.prototype)fail('INVALID_REQUEST');
 const row=value as Record<string,unknown>;
 if(Reflect.ownKeys(row).length!==3||!['resource','id','version'].every(key=>Object.hasOwn(row,key))||!RESOURCES.includes(row.resource as OwnedDraftResource)||
  typeof row.id!=='string'||!UUID.test(row.id)||typeof row.version!=='string'||!HASH.test(row.version))fail('INVALID_REQUEST');
 return {resource:row.resource as OwnedDraftResource,id:row.id,version:row.version};
}
function authority(value:unknown):LegacyCmsPublicationAuthority{
 if(!value||typeof value!=='object'||Array.isArray(value)||Object.getPrototypeOf(value)!==Object.prototype)fail('FORBIDDEN');
 const row=value as Record<string,unknown>;
 if(Reflect.ownKeys(row).length!==4||typeof row.actorId!=='string'||!row.actorId||row.actorId.length>128||/[\u0000-\u001f\u007f]/.test(row.actorId)||
  typeof row.identityVersion!=='string'||!HASH.test(row.identityVersion)||row.edit!==true||row.publish!==true)fail('FORBIDDEN');
 return {actorId:row.actorId,identityVersion:row.identityVersion,edit:true,publish:true};
}
function fixedToken(value:unknown):string{if(typeof value!=='string'||!/^[a-f0-9]{64}$/.test(value))fail('AUTH_REQUIRED');return value;}
function date(value:unknown):string{
 if(typeof value!=='string'||!/^(?!0000)\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(value)||!Number.isFinite(Date.parse(value))||new Date(value).toISOString().replace('.000Z','Z')!==value)fail('SOURCE_UNAVAILABLE');return value;
}
function canonical(value:unknown):unknown{
 if(Array.isArray(value))return value.map(canonical);
 if(value&&typeof value==='object')return Object.fromEntries(Object.keys(value).sort().map(key=>[key,canonical((value as Record<string,unknown>)[key])]));
 return value;
}
function summary(document:PublicRichDocument):string{
 const text=document.content.map(block=>blockText(block)).join(' ').replace(/\s+/gu,' ').trim();return [...text].slice(0,300).join('');
}
function inlineText(value:PublicRichInline):string{return value.type==='text'?value.text:value.type==='hardBreak'?' ':'';}
function blockText(block:PublicRichBlock):string{
 if(block.type==='paragraph'||block.type==='heading')return block.content.map(inlineText).join('');
 if(block.type==='blockquote')return block.content.map(blockText).join(' ');
 if(block.type==='bulletList'||block.type==='orderedList')return block.content.map(item=>item.content.map(blockText).join(' ')).join(' ');
 if(block.type==='table')return block.content.map(row=>row.content.map(cell=>cell.content.map(blockText).join(' ')).join(' ')).join(' ');
 return '';
}
function documentValue(value:unknown):{document:PublicRichDocument;omittedMedia:number;omittedLinks:number}{
 if(!value||typeof value!=='object'||Array.isArray(value)||Object.getPrototypeOf(value)!==Object.prototype)fail('SOURCE_UNAVAILABLE');
 const row=value as Record<string,unknown>;
 if(!row.document||typeof row.document!=='object'||Array.isArray(row.document)||!Array.isArray((row.document as Record<string,unknown>).content)||
  (row.document as Record<string,unknown>).type!=='doc'||!Number.isSafeInteger(row.omittedMedia)||(row.omittedMedia as number)<0||
  !Number.isSafeInteger(row.omittedLinks)||(row.omittedLinks as number)<0)fail('SOURCE_UNAVAILABLE');
 const clean=publicRichBodyValue(row.document);
 // This checkpoint cannot yet prove rights for edited legacy media. Do not silently publish a partial article.
 if(clean.omittedMedia!==0||clean.omittedLinks!==0||row.omittedMedia!==0||row.omittedLinks!==0||JSON.stringify(canonical(clean.document))!==JSON.stringify(canonical(row.document)))fail('SOURCE_UNAVAILABLE');
 return {document:clean.document,omittedMedia:0,omittedLinks:0};
}
function snapshotVersion(value:Omit<OwnedPublicSnapshot,'version'|'status'>):string{
 return 'sha256:'+createHash('sha256').update(JSON.stringify(canonical(value))).digest('hex');
}
function draft(value:unknown,input:LegacyCmsPublicationRequest):LegacyCmsPublicationDraft{
 if(value===null)fail('CONFLICT');
 if(!value||typeof value!=='object'||Array.isArray(value)||Object.getPrototypeOf(value)!==Object.prototype)fail('SOURCE_UNAVAILABLE');
 const row=value as Record<string,unknown>;
 if(row.id!==input.id||row.source!=='legacy'||row.status!=='draft'||row.resource!==input.resource||row.legacySourceId!==input.id)fail('SOURCE_UNAVAILABLE');
 if(!Number.isSafeInteger(row.version)||(row.version as number)<1||typeof row.authorId!=='string'||!row.authorId||typeof row.title!=='string'||!row.title.isWellFormed()||!row.title.trim()||
  Buffer.byteLength(row.title,'utf8')>1200||typeof row.body!=='string'||!row.body.isWellFormed()||Buffer.byteLength(row.body,'utf8')>2*1024*1024||
  (row.legacySourcePostId!==null&&(!Number.isSafeInteger(row.legacySourcePostId)||(row.legacySourcePostId as number)<1))||
  row.catalogSourcePostId!==row.legacySourcePostId||row.catalogSourceUrl!==row.legacySourceUrl||typeof row.currentVersion!=='string'||!HASH.test(row.currentVersion)||
  typeof row.legacySourceUrl!=='string'||row.legacySourceUrl.length>2048||typeof row.legacyProjectionSha256!=='string'||!HASH.test(row.legacyProjectionSha256)||
  row.catalogProjectionSha256!==row.legacyProjectionSha256||row.catalogStatus!=='published')fail('SOURCE_UNAVAILABLE');
 const createdAt=date(row.createdAt),updatedAt=date(row.updatedAt);if(updatedAt<createdAt)fail('SOURCE_UNAVAILABLE');
 return row as unknown as LegacyCmsPublicationDraft;
}
const same=(a:unknown,b:unknown)=>JSON.stringify(a)===JSON.stringify(b);

/** First publication of a saved imported article. The catalog remains provenance; only a safe public snapshot is added. */
export class LegacyCmsPublicationService{
 constructor(private readonly ports:{repository:LegacyCmsPublicationRepository;authority:LegacyCmsPublicationAuthorityPort;renderer:OwnedDraftPreviewRenderer}){}
 private async principal(token:string,input:LegacyCmsPublicationRequest):Promise<LegacyCmsPublicationAuthority>{
  try{return authority(await this.ports.authority.authorize(token,input.resource,input.id));}
  catch(error){if(error instanceof CmsPublicationServiceError||error instanceof CmsSessionError){if(error instanceof CmsSessionError&&error.code==='AUTH_REQUIRED')fail('AUTH_REQUIRED');throw error;}fail('SOURCE_UNAVAILABLE');}
 }
 async publish(opaqueSession:unknown,value:unknown):Promise<{contentId:string;version:string;status:'published'}>{
  const token=fixedToken(opaqueSession),input=request(value),initial=await this.principal(token,input);
  const recheck=async()=>{const current=await this.principal(token,input);if(!same(current,initial))fail('FORBIDDEN');};
  try{return await this.ports.repository.transaction(async tx=>{
   const current=draft(await tx.lockLegacyDraft(input.id,input.resource),input);
   if(current.currentVersion!==input.version)fail('CONFLICT');
   await recheck();
   if(await tx.readPublication(input.id)!==null)fail('CONFLICT');
   const body=documentValue(await this.ports.renderer.render(current.body));
   const timestamp=date(await tx.transactionTime());
   const base={contentId:current.id,resource:current.resource,title:current.title.trim(),summary:summary(body.document),document:body.document,
    omittedMedia:body.omittedMedia,omittedLinks:body.omittedLinks,publishedAt:timestamp,modifiedAt:timestamp};
   const receipt:OwnedPublicSnapshot={...base,version:snapshotVersion(base),status:'published'};
   if(!await tx.insertPublication(receipt))fail('CONFLICT');
   await recheck();
   return {contentId:current.id,version:receipt.version,status:'published'};
  });}catch(error){if(error instanceof CmsPublicationServiceError||error instanceof CmsSessionError){if(error instanceof CmsSessionError&&error.code==='AUTH_REQUIRED')fail('AUTH_REQUIRED');throw error;}fail('SOURCE_UNAVAILABLE');}
 }
}
