import {ownedPublicationPhotos} from '../server/owned-publication-photos';
import {CmsPublicationServiceError} from '@/application/owned-cms-publication-service';
import {CmsSessionError} from '@/application/cms-session-resolver';
import 'server-only';
import type {OwnedCmsDraft,OwnedDraftResource} from '../contracts/owned-cms-draft';
import type {OwnedPublicationRepository,OwnedPublicationTransaction,OwnedPublicSnapshot} from '../contracts/owned-cms-publication';

export type OwnedPublicationSqlResult<Row extends Record<string,unknown>=Record<string,unknown>>={rows:Row[];rowCount:number|null};
export interface OwnedPublicationSqlClient{
 query<Row extends Record<string,unknown>=Record<string,unknown>>(sql:string,values?:readonly unknown[]):Promise<OwnedPublicationSqlResult<Row>>;
 release():void;
}
export interface OwnedPublicationSqlPool{connect():Promise<OwnedPublicationSqlClient>}
export class OwnedPublicationRepositoryError extends Error{
 constructor(public readonly code:'PUBLICATION_STORAGE_FAILURE'){
  super('Owned publication storage operation failed');this.name='OwnedPublicationRepositoryError';
 }
}
const DRAFT='weact_cms.cms_owned_drafts',PUBLICATIONS='weact_cms.cms_owned_publications';
const DRAFT_COLUMNS=`id,source,status,resource,version,author_id,title,body,
 to_char(created_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS"Z"') AS created_at,
 to_char(updated_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS"Z"') AS updated_at`;
function fail():never{throw new OwnedPublicationRepositoryError('PUBLICATION_STORAGE_FAILURE');}
function object(value:unknown):Record<string,unknown>{if(!value||typeof value!=='object'||Array.isArray(value))return fail();return value as Record<string,unknown>;}
function text(value:unknown):string{if(typeof value!=='string')return fail();return value;}
function version(value:unknown):number{
 const n=typeof value==='number'?value:typeof value==='string'&&/^[1-9][0-9]*$/.test(value)?Number(value):NaN;
 if(!Number.isSafeInteger(n)||n<1)return fail();return n;
}
function timestamp(value:unknown):string{
 if(value instanceof Date&&Number.isFinite(value.getTime()))return value.toISOString().replace(/\.\d{3}Z$/,'Z');
 if(typeof value==='string'&&/^(?!0000)\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(value)&&Number.isFinite(Date.parse(value))&&new Date(value).toISOString().replace('.000Z','Z')===value)return value;
 return fail();
}
function draft(value:unknown):OwnedCmsDraft{
 const row=object(value),resource=text(row.resource);
 if(row.source!=='next'||row.status!=='draft'||!['stories.rescue','stories.animal_updates','stories.press','stories.notice','stories.report'].includes(resource))return fail();
 return {id:text(row.id),source:'next',status:'draft',resource:resource as OwnedDraftResource,version:version(row.version),authorId:text(row.author_id),title:text(row.title),body:text(row.body),createdAt:timestamp(row.created_at),updatedAt:timestamp(row.updated_at)};
}
function jsonDocument(value:unknown):OwnedPublicSnapshot['document']{
 let result=value;if(typeof result==='string'){try{result=JSON.parse(result) as unknown;}catch{return fail();}}
 const row=object(result);if(row.type!=='doc'||!Array.isArray(row.content))return fail();return result as OwnedPublicSnapshot['document'];
}
function publicSnapshot(value:unknown):OwnedPublicSnapshot{
 const row=object(value),resource=text(row.resource),status=text(row.status),omittedMedia=versionZero(row.omitted_media),omittedLinks=versionZero(row.omitted_links);
 if(!['stories.rescue','stories.animal_updates','stories.press','stories.notice','stories.report'].includes(resource)||!['published','revoked'].includes(status)||
  typeof row.version!=='string'||!/^sha256:[a-f0-9]{64}$/.test(row.version)||typeof row.title!=='string'||typeof row.summary!=='string')return fail();
 return {contentId:text(row.content_id),resource:resource as OwnedDraftResource,version:row.version,title:row.title,summary:row.summary,document:jsonDocument(row.document),omittedMedia,omittedLinks,
  publishedAt:row.published_at===null?nullTimestamp(row.published_at):timestamp(row.published_at),modifiedAt:timestamp(row.modified_at),status:status as OwnedPublicSnapshot['status']} as OwnedPublicSnapshot;
}
function versionZero(value:unknown):number{
 const n=typeof value==='number'?value:typeof value==='string'&&/^(?:0|[1-9][0-9]*)$/.test(value)?Number(value):NaN;
 if(!Number.isSafeInteger(n)||n<0||n>10000)return fail();return n;
}
function nullTimestamp(value:null):null{return value;}
function oneOrZero<Row extends Record<string,unknown>>(rows:Row[]):Row|null{if(rows.length>1)return fail();return rows[0]??null;}

/** Atomic repository for first-publish / status-only revoke. It never upserts or overwrites snapshot content. */
export class PostgresOwnedPublicationRepository implements OwnedPublicationRepository{
 constructor(private readonly pool:OwnedPublicationSqlPool){}
 async transaction<T>(callback:(transaction:OwnedPublicationTransaction)=>Promise<T>):Promise<T>{
  let client:OwnedPublicationSqlClient;
  try{client=await this.pool.connect();}catch{return fail();}
  let began=false,commitAttempted=false;
  try{
   await client.query('BEGIN ISOLATION LEVEL READ COMMITTED');began=true;let active=true;
   const query=async<Row extends Record<string,unknown>=Record<string,unknown>>(sql:string,values:readonly unknown[]=[]):Promise<OwnedPublicationSqlResult<Row>>=>{
    if(!active)return fail();return client.query<Row>(sql,values);
   };
   let lockedDraft:OwnedCmsDraft|null=null;
   const tx:OwnedPublicationTransaction={
    async lockDraft(id){
     const result=await query(`SELECT ${DRAFT_COLUMNS} FROM ${DRAFT} WHERE id = $1::uuid AND source = 'next' AND status = 'draft' AND deleted_at IS NULL FOR UPDATE`,[id]);
     const row=oneOrZero(result.rows);lockedDraft=row===null?null:draft(row);return lockedDraft;
    },
    async readPublication(id){
     const result=await query(`SELECT content_id,resource,version,title,summary,document,omitted_media,omitted_links,
      published_at,modified_at,status FROM ${PUBLICATIONS} WHERE content_id = $1::uuid FOR UPDATE`,[id]);
     const row=oneOrZero(result.rows);return row===null?null:publicSnapshot(row);
    },
    async readMetadata(id){const result=await query(`SELECT summary,to_char(publish_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS"Z"') AS publish_at FROM weact_cms.cms_owned_draft_metadata WHERE draft_id=$1`,[id]);const row=oneOrZero(result.rows);return row?{summary:text(row.summary),publishAt:row.publish_at===null?null:timestamp(row.publish_at)}:null;},
    async transactionTime(){
     const result=await query<{now:string}>(`SELECT to_char(transaction_timestamp() AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS"Z"') AS now`);
     const row=oneOrZero(result.rows);if(!row)return fail();return timestamp(row.now);
    },
    async insertPublication(snapshot){
     if(!lockedDraft||lockedDraft.id!==snapshot.contentId)return fail();
     const photos=await ownedPublicationPhotos(lockedDraft.body);
     for(const photo of photos){const grant=await query(`SELECT a.asset_id FROM weact_cms.cms_owned_media_assets a JOIN weact_cms.cms_owned_media_rights r USING(asset_id) WHERE a.asset_id=$1 AND a.draft_id=$2 AND a.owner_actor_id=$3 AND r.actor_id=$3 AND a.processing_status='ready'`,[photo.assetId,lockedDraft.id,lockedDraft.authorId]);if(grant.rows.length!==1)throw new CmsPublicationServiceError('CONFLICT');}
     const result=await query(`INSERT INTO ${PUBLICATIONS} (content_id,resource,version,title,summary,document,omitted_media,omitted_links,published_at,modified_at,status)
      VALUES ($1::uuid,$2,$3,$4,$5,$6::jsonb,$7,$8,$9::timestamptz,$10::timestamptz,'published')
      ON CONFLICT (content_id) DO NOTHING RETURNING content_id`,[snapshot.contentId,snapshot.resource,snapshot.version,snapshot.title,snapshot.summary,
       JSON.stringify(snapshot.document),snapshot.omittedMedia,snapshot.omittedLinks,snapshot.publishedAt,snapshot.modifiedAt]);
     if(result.rowCount!==1||result.rows.length!==1)return false;
     for(const photo of photos)await query(`INSERT INTO weact_cms.cms_owned_publication_media(content_id,ordinal,asset_id,before_block,alt,caption) VALUES($1,$2,$3,$4,$5,$6)`,[snapshot.contentId,photo.ordinal,photo.assetId,photo.before,photo.alt,photo.caption]);
     return true;
    },
    async revokePublication(id,expectedVersion){
     const result=await query(`UPDATE ${PUBLICATIONS} SET status = 'revoked'
      WHERE content_id = $1::uuid AND version = $2 AND status = 'published' RETURNING content_id`,[id,expectedVersion]);
     return result.rowCount===1&&result.rows.length===1;
    },
   };
   try{const result=await callback(tx);active=false;commitAttempted=true;await client.query('COMMIT');return result;}
   catch(error){active=false;if(began&&!commitAttempted){try{await client.query('ROLLBACK');}catch{/* Keep the original failure. */}}throw error;}
  }catch(error){if(error instanceof CmsPublicationServiceError||error instanceof CmsSessionError)throw error;return fail();}
  finally{try{client.release();}catch{/* Release cannot replace transaction outcome. */}}
 }
}
