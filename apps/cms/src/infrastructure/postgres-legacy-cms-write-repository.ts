import 'server-only';
import {createHash} from 'node:crypto';
import type {EditorDocument} from '../contracts/cms';
import type {OwnedCmsAccessReader,OwnedCmsAccessGrant,OwnedCmsAccessResource} from './postgres-owned-cms-access-repository';
import {legacyContentProjectionDigest,legacyContentRecordFromDatabaseRow,type LegacyContentCategory,type LegacyContentRecord} from './postgres-legacy-content-catalog';
import {legacyCmsEditVersion} from './legacy-cms-edit-version';
import {prepareForEditor} from '../server/content-compatibility';
import {CmsSourceError} from '../server/cms-source-error';

type SqlResult={rows:Record<string,unknown>[];rowCount:number|null};
type SqlClient={query(sql:string,values?:readonly unknown[]):Promise<SqlResult>;release():void};
type SqlPool={connect():Promise<SqlClient>};
type StoryResource=Extract<OwnedCmsAccessResource,`stories.${string}`>;
type SaveInput={summary?:string;id:string;resource:StoryResource;version:string;title:string;html:string;category:LegacyContentCategory;intent:'save';mutationId:string};
const UUID=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const RESOURCE_CATEGORIES:Record<string,LegacyContentCategory>={'stories.rescue':'rescue','stories.animal_updates':'animal_updates','stories.press':'press','stories.notice':'notice','stories.report':'report'};
const COLUMNS=`content_id::text AS content_id,source_post_id,source_url,slug,kind,category,source_status,publication_status,
 published_at_source,modified_at_source,title,summary,body_html,media_references,projection_sha256,
 (published_at IS NOT DISTINCT FROM published_at_source::timestamptz AND modified_at IS NOT DISTINCT FROM modified_at_source::timestamptz) AS source_dates_consistent`;
const DRAFT_COLUMNS=`id::text AS id,source,status,resource,version,author_id,title,body,legacy_summary,
 legacy_source_id::text AS legacy_source_id,legacy_source_post_id,legacy_source_url,legacy_media_references,legacy_projection_sha256,
 to_char(created_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS"Z"') AS created_at,
 to_char(updated_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS"Z"') AS updated_at`;
function fail(code:'INVALID_REQUEST'|'FORBIDDEN'|'NOT_FOUND'|'CONFLICT'|'SOURCE_UNAVAILABLE'|'UNSUPPORTED_CONTENT',status:number):never{throw new CmsSourceError(code,status);}
function object(value:unknown):value is Record<string,unknown>{return !!value&&typeof value==='object'&&!Array.isArray(value)&&Object.getPrototypeOf(value)===Object.prototype;}
function parseInput(value:unknown):SaveInput{
 if(!object(value)||![8,9].includes(Reflect.ownKeys(value).length)||Reflect.ownKeys(value).some(k=>typeof k!=='string'||!['id','resource','version','title','html','category','intent','mutationId','summary'].includes(k))||!['id','resource','version','title','html','category','intent','mutationId'].every(key=>Object.hasOwn(value,key)))return fail('INVALID_REQUEST',400);
 const row=value as Record<string,unknown>,id=row.id,resource=row.resource,category=row.category,title=row.title,html=row.html,mutationId=row.mutationId;
 if(typeof id!=='string'||!id.startsWith('legacy:')||!UUID.test(id.slice(7))||typeof resource!=='string'||!Object.hasOwn(RESOURCE_CATEGORIES,resource)
  ||RESOURCE_CATEGORIES[resource]!==category||typeof row.version!=='string'||!/^sha256:[a-f0-9]{64}$/.test(row.version)
  ||typeof mutationId!=='string'||!UUID.test(mutationId)||row.intent!=='save'||typeof title!=='string'||!title.isWellFormed()||!title.trim()||[...title].length>300||Buffer.byteLength(title)>1200
  ||typeof html!=='string'||!html.isWellFormed()||Buffer.byteLength(html)>2*1024*1024)return fail('INVALID_REQUEST',400);
 if(Object.hasOwn(value,'summary')&&(typeof value.summary!=='string'||!value.summary.isWellFormed()||Buffer.byteLength(value.summary)>65536||/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(value.summary)))return fail('INVALID_REQUEST',400);
 return {...(Object.hasOwn(value,'summary')?{summary:value.summary as string}:{}),id,resource:resource as StoryResource,version:row.version,title,html,category:category as LegacyContentCategory,intent:'save',mutationId};
}
function time(value:string):string{if(!Number.isFinite(Date.parse(value)))return fail('SOURCE_UNAVAILABLE',503);return new Date(value).toISOString().replace(/\.\d{3}Z$/,'Z');}
function grantValue(value:unknown,actorId:string,resource:StoryResource):OwnedCmsAccessGrant{
 if(!object(value)||value.actorId!==actorId||value.resource!==resource||value.view!==true||value.edit!==true)return fail('FORBIDDEN',403);
 return value as unknown as OwnedCmsAccessGrant;
}
function recordFromRows(rows:Record<string,unknown>[],id:string,category:LegacyContentCategory):LegacyContentRecord{
 if(rows.length===0)return fail('NOT_FOUND',404);if(rows.length!==1)return fail('SOURCE_UNAVAILABLE',503);
 const value=legacyContentRecordFromDatabaseRow(rows[0]!);
 if(value.publicId!==id||value.category!==category||!['published','draft'].includes(value.publicationStatus)||rows[0]!.source_dates_consistent!==true||rows[0]!.projection_sha256!==legacyContentProjectionDigest(value))return fail('SOURCE_UNAVAILABLE',503);
 return value;
}
function currentVersion(record:LegacyContentRecord,draft:Record<string,unknown>|null):string{
 if(draft===null)return legacyCmsEditVersion(record,0);
 if(draft.source!=='legacy'||draft.status!=='draft'||draft.legacy_source_id!==record.publicId||draft.legacy_source_url!==record.sourceUrl
  ||(draft.legacy_source_post_id===null?null:Number(draft.legacy_source_post_id))!==record.sourcePostId||JSON.stringify(draft.legacy_media_references)!==JSON.stringify(record.mediaReferences)
  ||draft.legacy_projection_sha256!==legacyContentProjectionDigest(record)||typeof draft.title!=='string'||typeof draft.body!=='string')return fail('SOURCE_UNAVAILABLE',503);
 const version=typeof draft.version==='number'?draft.version:typeof draft.version==='string'&&/^[1-9][0-9]*$/.test(draft.version)?Number(draft.version):NaN;
 if(!Number.isSafeInteger(version)||version<1||version>Number.MAX_SAFE_INTEGER)return fail('SOURCE_UNAVAILABLE',503);
 return legacyCmsEditVersion(record,version,draft.title,draft.body,typeof draft.legacy_summary==='string'?draft.legacy_summary:null);
}
function snapshot(id:string,record:LegacyContentRecord,version:number,title:string,body:string,actorId:string,createdAt:string,updatedAt:string,summary?:string|null){return {
 id,source:'legacy',status:'draft',resource:'stories.'+record.category,version,authorId:actorId,title,body,createdAt,updatedAt,
 legacySourceId:record.publicId,legacySourcePostId:record.sourcePostId,legacySourceUrl:record.sourceUrl,legacyMediaReferences:record.mediaReferences,
 legacyProjectionSha256:legacyContentProjectionDigest(record),...(typeof summary==='string'?{legacySummary:summary}:{}),
};}
function canonical(value:unknown):string{
 if(Array.isArray(value))return '['+value.map(canonical).join(',')+']';
 if(object(value))return '{'+Object.keys(value).sort().map(key=>JSON.stringify(key)+':'+canonical(value[key])).join(',')+'}';
 return JSON.stringify(value);
}
function hash(value:unknown):string{return 'sha256:'+createHash('sha256').update(canonical(value)).digest('hex');}
function editorDocument(record:LegacyContentRecord,resource:StoryResource,title:string,html:string,version:string,updatedAt:string,compatibility:{editable:boolean;warnings:string[]},summary?:string|null):EditorDocument{
 const status=record.publicationStatus==='published'?'publish':'draft';
 return {id:'legacy:'+record.publicId,source:'domain',sourceId:record.sourcePostId,publicId:record.publicId,resource,title,
  status,category:record.category,author:null,createdAt:null,modifiedAt:updatedAt,publishedAt:record.publishedAt,
  publicUrl:status==='publish'?'https://weact-new.devfor.link/?content='+record.publicId:null,version,
  operations:{view:true,create:false,edit:true,delete:false},summary:summary??record.summary,html,compatibility,editingScope:'save-only',legacySourceUrl:record.sourceUrl,legacyMediaReferences:record.mediaReferences};
}

/** Saves only legacy article drafts into the shared owned-draft schema. Public
 * catalog/source URL/media references stay immutable until an explicit publish
 * flow can preserve their complete current grants.
 */
export class PostgresLegacyCmsWriteRepository{
 constructor(private readonly pool:SqlPool,private readonly access:OwnedCmsAccessReader,private readonly now:()=>string=()=>new Date().toISOString().replace(/\.\d{3}Z$/,'Z')){}
 private async authorize(actorId:string,resource:StoryResource):Promise<OwnedCmsAccessGrant>{
  if(typeof actorId!=='string'||!actorId||Buffer.byteLength(actorId)>512)return fail('FORBIDDEN',403);
  try{return grantValue(await this.access.resolve(actorId,resource),actorId,resource);}catch(error){if(error instanceof CmsSourceError)throw error;return fail('SOURCE_UNAVAILABLE',503);}
 }
 async save(actorId:string,raw:unknown):Promise<EditorDocument>{
  const input=parseInput(raw),id=input.id.slice(7),grant=await this.authorize(actorId,input.resource);
  let prepared:{html:string;compatibility:{editable:boolean;warnings:string[]}};
  try{prepared=prepareForEditor(input.html,{resource:input.resource,id:input.id});}catch{return fail('UNSUPPORTED_CONTENT',422);}
  if(!prepared.compatibility.editable)return fail('UNSUPPORTED_CONTENT',422);
  let client:SqlClient;
  try{client=await this.pool.connect();}catch{return fail('SOURCE_UNAVAILABLE',503);}
  let began=false,committed=false;
  try{
   await client.query('BEGIN ISOLATION LEVEL READ COMMITTED');began=true;
   await client.query("SET LOCAL statement_timeout = '2500ms'");
   await client.query("SELECT pg_advisory_xact_lock(hashtext('weact.cms.legacy.edit'),hashtext($1))",[id]);
   const catalogRows=(await client.query(`SELECT ${COLUMNS} FROM weact_cms.cms_legacy_content_catalog WHERE content_id=$1::uuid FOR UPDATE`,[id])).rows;
   const record=recordFromRows(catalogRows,id,input.category);
   if(record.publicationStatus==='draft'&&!grant.fullRead)return fail('NOT_FOUND',404);
   if(record.publicationStatus==='published'&&record.publishedAt!==null&&Date.parse(record.publishedAt)>Date.now())return fail('NOT_FOUND',404);
   const draftRows=(await client.query(`SELECT ${DRAFT_COLUMNS} FROM weact_cms.cms_owned_drafts WHERE id=$1::uuid FOR UPDATE`,[id])).rows;
   if(draftRows.length>1)return fail('SOURCE_UNAVAILABLE',503);
   const old=draftRows[0]??null;if(old&&old.source!=='legacy')return fail('CONFLICT',409);
   const requestHash=hash({actorId,id,resource:input.resource,version:input.version,title:input.title,html:prepared.html,mutationId:input.mutationId});
   const priorRows=(await client.query(`SELECT operation,resource,draft_id::text AS draft_id,before_version,after_version,request_hash,draft_digest
     FROM weact_cms.cms_owned_draft_mutation_receipts WHERE actor_id=$1 AND mutation_id=$2::uuid FOR UPDATE`,[actorId,input.mutationId])).rows;
   if(priorRows.length>1)return fail('SOURCE_UNAVAILABLE',503);
   if(priorRows.length===1){
    const prior=priorRows[0]!,generation=old?Number(old.version):0;
    const priorGeneration=typeof prior.after_version==='number'?prior.after_version:typeof prior.after_version==='string'&&/^[1-9][0-9]*$/.test(prior.after_version)?Number(prior.after_version):NaN;
    if(prior.request_hash!==requestHash||prior.draft_id!==id||prior.resource!==input.resource||prior.operation!==(prior.before_version===null?'create':'update')
     ||priorGeneration!==generation||old===null||old.source!=='legacy')return fail('CONFLICT',409);
    const replay=snapshot(id,record,generation,String(old.title),String(old.body),String(old.author_id),time(String(old.created_at)),time(String(old.updated_at)),typeof old.legacy_summary==='string'?old.legacy_summary:null);
    if(prior.draft_digest!==hash(replay))return fail('SOURCE_UNAVAILABLE',503);
    await client.query('COMMIT');committed=true;
    const currentGrant=await this.authorize(actorId,input.resource);
    if(currentGrant.actorId!==grant.actorId)return fail('FORBIDDEN',403);
    return editorDocument(record,input.resource,String(old.title),String(old.body),legacyCmsEditVersion(record,generation,String(old.title),String(old.body),typeof old.legacy_summary==='string'?old.legacy_summary:null),time(String(old.updated_at)),prepareForEditor(String(old.body),{resource:input.resource,id:input.id}).compatibility,typeof old.legacy_summary==='string'?old.legacy_summary:null);
   }
   const expected=currentVersion(record,old);
   if(input.version!==expected)return fail('CONFLICT',409);
   const version=old?Number(old.version)+1:1;
   if(!Number.isSafeInteger(version)||version>Number.MAX_SAFE_INTEGER)return fail('SOURCE_UNAVAILABLE',503);
   const updatedAt=time(this.now()),createdAt=old?time(String(old.created_at)):updatedAt;
   if(old&&updatedAt<time(String(old.updated_at)))return fail('SOURCE_UNAVAILABLE',503);
   const summary=input.summary??(typeof old?.legacy_summary==='string'?old.legacy_summary:null);
   const saved=snapshot(id,record,version,input.title,prepared.html,old?String(old.author_id):actorId,createdAt,updatedAt,summary);
   const mutation={actorId,mutationId:input.mutationId,operation:old?'update':'create',resource:input.resource,draftId:id,
    beforeVersion:old?Number(old.version):null,afterVersion:version,requestHash,draftDigest:hash(saved)};
   if(old){
    const changed=await client.query(`UPDATE weact_cms.cms_owned_drafts SET version=$2,title=$3,body=$4,updated_at=$5::timestamptz,
      legacy_source_id=$6::uuid,legacy_source_post_id=$7,legacy_source_url=$8,legacy_media_references=$9::jsonb,legacy_projection_sha256=$10,legacy_summary=$12
      WHERE id=$1::uuid AND source='legacy' AND status='draft' AND version=$11 RETURNING id`,[id,version,input.title,prepared.html,updatedAt,record.publicId,record.sourcePostId,record.sourceUrl,JSON.stringify(record.mediaReferences),legacyContentProjectionDigest(record),old.version,summary]);
    if(changed.rowCount!==1||changed.rows.length!==1)return fail('CONFLICT',409);
   }else{
    const inserted=await client.query(`INSERT INTO weact_cms.cms_owned_drafts
      (id,source,status,resource,version,author_id,title,body,created_at,updated_at,legacy_source_id,legacy_source_post_id,legacy_source_url,legacy_media_references,legacy_projection_sha256,legacy_summary)
      VALUES ($1::uuid,'legacy','draft',$2,1,$3,$4,$5,$6::timestamptz,$6::timestamptz,$1::uuid,$7,$8,$9::jsonb,$10,$11)
      ON CONFLICT (id) DO NOTHING RETURNING id`,[id,input.resource,actorId,input.title,prepared.html,updatedAt,record.sourcePostId,record.sourceUrl,JSON.stringify(record.mediaReferences),legacyContentProjectionDigest(record),summary]);
    if(inserted.rowCount!==1||inserted.rows.length!==1)return fail('CONFLICT',409);
   }
   const before=old?snapshot(id,record,Number(old.version),String(old.title),String(old.body),String(old.author_id),time(String(old.created_at)),time(String(old.updated_at)),typeof old.legacy_summary==='string'?old.legacy_summary:null):null;
   await client.query(`INSERT INTO weact_cms.cms_owned_draft_revisions (draft_id,version,mutation_id,actor_id,before_snapshot,after_snapshot)
    VALUES ($1::uuid,$2,$3::uuid,$4,$5::jsonb,$6::jsonb)`,[id,version,input.mutationId,actorId,before===null?null:JSON.stringify(before),JSON.stringify(saved)]);
   await client.query(`INSERT INTO weact_cms.cms_owned_draft_mutation_receipts
    (mutation_id,actor_id,operation,resource,draft_id,before_version,after_version,request_hash,draft_digest)
    VALUES ($1::uuid,$2,$3,$4,$5::uuid,$6,$7,$8,$9)`,[input.mutationId,actorId,mutation.operation,input.resource,id,mutation.beforeVersion,version,mutation.requestHash,mutation.draftDigest]);
   const verified=(await client.query(`SELECT ${DRAFT_COLUMNS} FROM weact_cms.cms_owned_drafts WHERE id=$1::uuid AND source='legacy'`,[id])).rows;
   if(verified.length!==1||verified[0]!.legacy_source_id!==record.publicId||verified[0]!.legacy_source_url!==record.sourceUrl
    ||verified[0]!.legacy_projection_sha256!==legacyContentProjectionDigest(record)||verified[0]!.title!==input.title||verified[0]!.body!==prepared.html||Number(verified[0]!.version)!==version||(verified[0]!.legacy_summary??null)!==summary)return fail('SOURCE_UNAVAILABLE',503);
   await client.query('COMMIT');committed=true;
   const currentGrant=await this.authorize(actorId,input.resource);
   if(currentGrant.actorId!==grant.actorId||currentGrant.resource!==grant.resource)return fail('FORBIDDEN',403);
   return editorDocument(record,input.resource,input.title,prepared.html,legacyCmsEditVersion(record,version,input.title,prepared.html,summary),updatedAt,prepared.compatibility,summary);
  }catch(error){
   if(began&&!committed){try{await client.query('ROLLBACK');}catch{/* Preserve the public failure. */}}
   if(error instanceof CmsSourceError)throw error;
   if(error&&typeof error==='object'&&'code'in error&&(error as {code?:unknown}).code==='23505')return fail('CONFLICT',409);
   return fail('SOURCE_UNAVAILABLE',503);
  }finally{client.release();}
 }
}
