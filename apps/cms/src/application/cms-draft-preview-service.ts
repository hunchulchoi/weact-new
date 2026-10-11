import {OWNED_DRAFT_RESOURCES,type DraftAuthority,type DraftAuthorityPort,type OwnedCmsDraft} from '../contracts/owned-cms-draft';
import type {OwnedDraftPreviewInput,OwnedDraftPreviewReader,OwnedDraftPreviewRenderer,OwnedDraftPreview} from '../contracts/owned-cms-draft-preview';
import type {PublicRichBodyValue} from '../contracts/public-rich-body';
import {publicRichBodyValue} from '../lib/public-rich-body';
import {CmsDraftServiceError} from './cms-draft-service';
import {CmsSessionError} from './cms-session-resolver';

function fail(code:ConstructorParameters<typeof CmsDraftServiceError>[0]='SOURCE_UNAVAILABLE'):never{throw new CmsDraftServiceError(code);}
function object(value:unknown,keys:readonly string[]):Record<string,unknown>{
 if(!value||typeof value!=='object'||Object.getPrototypeOf(value)!==Object.prototype||Reflect.ownKeys(value).length!==keys.length)fail();
 const descriptors=Object.getOwnPropertyDescriptors(value);
 if(keys.some(key=>!Object.hasOwn(descriptors,key)||!Object.hasOwn(descriptors[key]!,'value')||!descriptors[key]!.enumerable))fail();return value as Record<string,unknown>;
}
function text(value:unknown,scalars:number,bytes:number,multiline=false):string{
 if(typeof value!=='string'||!value.isWellFormed()||[...value].length>scalars||new TextEncoder().encode(value).byteLength>bytes||(multiline?/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/:/[\u0000-\u001f\u007f]/).test(value))fail();return value;
}
function uuid(value:unknown):string{if(typeof value!=='string'||value.length!==36||!/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(value))fail();return value;}
function integer(value:unknown):number{if(!Number.isSafeInteger(value)||(value as number)<1)fail();return value as number;}
function date(value:unknown):string{
 if(typeof value!=='string'||value.length!==20||!/^(?!0000)\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(value)||!Number.isFinite(Date.parse(value))||new Date(value).toISOString().replace('.000Z','Z')!==value)fail();return value;
}
function resource(value:unknown):OwnedDraftPreviewInput['resource']{if(!OWNED_DRAFT_RESOURCES.includes(value as OwnedDraftPreviewInput['resource']))fail();return value as OwnedDraftPreviewInput['resource'];}
function request(value:unknown):OwnedDraftPreviewInput{
 try{const row=object(value,['resource','id','version']);return {resource:resource(row.resource),id:uuid(row.id),version:integer(row.version)};}catch{fail('INVALID_REQUEST');}
}
function frame(value:unknown):DraftAuthority{
 if(value===null)fail('FORBIDDEN');const row=object(value,['actorId','version']),actorId=text(row.actorId,128,512);
 if(!actorId||typeof row.version!=='string'||row.version.length!==71||!/^sha256:[a-f0-9]{64}$/.test(row.version))fail();return {actorId,version:row.version};
}
function draft(value:unknown):OwnedCmsDraft{
 const row=object(value,['id','source','status','resource','version','authorId','title','body','createdAt','updatedAt']);
 if(row.source!=='next'||row.status!=='draft')fail();const title=text(row.title,300,1200),authorId=text(row.authorId,128,512),createdAt=date(row.createdAt),updatedAt=date(row.updatedAt);
 if(!title.replace(/^ +| +$/g,'')||!authorId||updatedAt<createdAt)fail();
 return {id:uuid(row.id),source:'next',status:'draft',resource:resource(row.resource),version:integer(row.version),authorId,title,body:text(row.body,2097152,2097152,true),createdAt,updatedAt};
}
/** Only called after shared JSON validation has rejected accessors/cycles and
 * bounded depth/bytes, to compare harmless object key order independently. */
function canonical(value:unknown):unknown{
 if(Array.isArray(value))return value.map(canonical);
 if(value&&typeof value==='object')return Object.fromEntries(Object.keys(value).sort().map(key=>[key,canonical((value as Record<string,unknown>)[key])]));return value;
}
function rendering(value:unknown):PublicRichBodyValue{
 const row=object(value,['document','omittedMedia','omittedLinks']);
 for(const key of ['omittedMedia','omittedLinks'])if(!Number.isSafeInteger(row[key])||(row[key] as number)<0||(row[key] as number)>10000)fail();
 const clean=publicRichBodyValue(row.document);
 // The renderer must emit canonical display structure. Never silently strip
 // new HTML/media/source fields and call a malformed emitted receipt safe.
 if(clean.omittedMedia!==0||clean.omittedLinks!==0||JSON.stringify(canonical(clean.document))!==JSON.stringify(canonical(row.document)))fail();
 return Object.freeze({document:clean.document,omittedMedia:row.omittedMedia as number,omittedLinks:row.omittedLinks as number});
}
const same=(a:unknown,b:unknown)=>JSON.stringify(a)===JSON.stringify(b);

/** Owner-only preview of the stored current owned draft; no unsaved payload,
 * publication, persistence, WP source or HTTP route. Rendering is injected. */
export class OwnedCmsDraftPreviewService{
 constructor(private readonly ports:{drafts:OwnedDraftPreviewReader;authority:DraftAuthorityPort;renderer:OwnedDraftPreviewRenderer}){}
 private async authority(input:OwnedDraftPreviewInput,expected?:DraftAuthority):Promise<DraftAuthority>{
  const current=frame(await this.ports.authority.authorize('read',input.resource,input.id));if(expected&&!same(current,expected))fail('FORBIDDEN');return current;
 }
 private owned(value:unknown,input:OwnedDraftPreviewInput,authority:DraftAuthority):OwnedCmsDraft|null{
  if(value===null)return null;const current=draft(value);if(current.id!==input.id||current.resource!==input.resource)return null;
  if(current.authorId!==authority.actorId)fail('FORBIDDEN');if(current.version!==input.version)fail('CONFLICT');return current;
 }
 async preview(value:unknown):Promise<OwnedDraftPreview|null>{
  const input=request(value);
  try{
   const initial=await this.authority(input),lookup={resource:input.resource,id:input.id};
   const before=this.owned(await this.ports.drafts.read({...lookup}),input,initial);
   await this.authority(input,initial);if(before===null)return null;
   const body=rendering(await this.ports.renderer.render(before.body));
   const raw=await this.ports.drafts.read({...lookup});await this.authority(input,initial);
   const after=this.owned(raw,input,initial);if(after===null)return null;if(!same(before,after))fail('CONFLICT');
   return Object.freeze({id:input.id,resource:input.resource,version:input.version,title:after.title,body,publication:'draft',access:'owner-only',cacheControl:'private, no-store',robots:'noindex, nofollow'});
  }catch(error){if(error instanceof CmsDraftServiceError||error instanceof CmsSessionError)throw error;fail();}
 }
}
