import 'server-only';
import type {OwnedDraftResource} from '../contracts/owned-cms-draft';
import type {OwnedPublicationRepository,OwnedPublicSnapshot} from '../contracts/owned-cms-publication';
import {CmsPublicationServiceError} from '../application/owned-cms-publication-service';
import {CmsSessionError} from '../application/cms-session-resolver';
import {legacyCmsEditVersion} from './legacy-cms-edit-version';
import {legacyContentRecordFromDatabaseRow,legacyContentProjectionDigest} from './postgres-legacy-content-catalog';
import type {LegacyCmsPublicationDraft,LegacyCmsPublicationRepository,LegacyCmsPublicationTransaction} from '../application/legacy-cms-publication-service';

type SqlResult<Row extends Record<string,unknown>=Record<string,unknown>>={rows:Row[];rowCount:number|null};
type SqlClient={query<Row extends Record<string,unknown>=Record<string,unknown>>(sql:string,values?:readonly unknown[]):Promise<SqlResult<Row>>;release():void};
type SqlPool={connect():Promise<SqlClient>};
export class LegacyCmsPublicationRepositoryError extends Error{
 readonly code='PUBLICATION_STORAGE_FAILURE';
 constructor(){super('Legacy CMS publication storage is unavailable');this.name='LegacyCmsPublicationRepositoryError';}
}
const PUBLICATIONS='weact_cms.cms_owned_publications';
const DRAFT_SELECT=`SELECT d.id::text AS id,d.source,d.status,d.resource,d.version,d.author_id,d.title,d.body,
 d.legacy_source_id::text AS legacy_source_id,d.legacy_source_post_id,d.legacy_source_url,d.legacy_projection_sha256,
 c.projection_sha256 AS catalog_projection_sha256,c.publication_status AS catalog_status,
 c.source_post_id AS catalog_source_post_id,c.source_url AS catalog_source_url,c.slug AS catalog_slug,c.kind AS catalog_kind,c.category AS catalog_category,
 c.source_status AS catalog_source_status,c.published_at_source AS catalog_published_at_source,c.modified_at_source AS catalog_modified_at_source,
 c.title AS catalog_title,c.summary AS catalog_summary,c.body_html AS catalog_body_html,c.media_references AS catalog_media_references,
 to_char(d.created_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS"Z"') AS created_at,
 to_char(d.updated_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS"Z"') AS updated_at
 FROM weact_cms.cms_owned_drafts d JOIN weact_cms.cms_legacy_content_catalog c ON c.content_id=d.legacy_source_id
 WHERE d.id=$1::uuid AND d.source='legacy' AND d.status='draft' AND d.resource=$2
 AND d.legacy_source_id=d.id AND c.category=CASE d.resource WHEN 'stories.rescue' THEN 'rescue' WHEN 'stories.animal_updates' THEN 'animal_updates'
  WHEN 'stories.press' THEN 'press' WHEN 'stories.notice' THEN 'notice' WHEN 'stories.report' THEN 'report' END
 AND c.publication_status='published' AND (c.published_at IS NULL OR c.published_at<=statement_timestamp())
 AND d.legacy_projection_sha256=c.projection_sha256
 AND c.published_at IS NOT DISTINCT FROM c.published_at_source::timestamptz
 AND c.modified_at IS NOT DISTINCT FROM c.modified_at_source::timestamptz
 FOR UPDATE OF d,c`;
function fail():never{throw new LegacyCmsPublicationRepositoryError();}
function one<Row extends Record<string,unknown>>(rows:Row[]):Row|null{if(rows.length>1)return fail();return rows[0]??null;}
function timestamp(value:unknown):string{
 if(value instanceof Date&&Number.isFinite(value.getTime()))return value.toISOString().replace(/\.\d{3}Z$/,'Z');
 if(typeof value==='string'&&/^(?!0000)\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(value)&&Number.isFinite(Date.parse(value))&&new Date(value).toISOString().replace('.000Z','Z')===value)return value;
 return fail();
}
function draft(row:Record<string,unknown>):LegacyCmsPublicationDraft{
 const version=typeof row.version==='number'?row.version:typeof row.version==='string'&&/^[1-9][0-9]*$/.test(row.version)?Number(row.version):NaN;
 const sourcePostId=row.legacy_source_post_id===null?null:typeof row.legacy_source_post_id==='number'?row.legacy_source_post_id:typeof row.legacy_source_post_id==='string'&&/^[1-9][0-9]*$/.test(row.legacy_source_post_id)?Number(row.legacy_source_post_id):NaN;
 if(row.source!=='legacy'||row.status!=='draft'||!['stories.rescue','stories.animal_updates','stories.press','stories.notice','stories.report'].includes(String(row.resource))||
  typeof row.id!=='string'||typeof row.author_id!=='string'||typeof row.title!=='string'||typeof row.body!=='string'||!Number.isSafeInteger(version)||version<1||
  (sourcePostId!==null&&(!Number.isSafeInteger(sourcePostId)||sourcePostId<1))||typeof row.legacy_source_id!=='string'||row.legacy_source_id!==row.id||
  typeof row.legacy_source_url!=='string'||typeof row.legacy_projection_sha256!=='string'||typeof row.catalog_projection_sha256!=='string'||
  row.legacy_projection_sha256!==row.catalog_projection_sha256||row.catalog_status!=='published')return fail();
 const createdAt=timestamp(row.created_at),updatedAt=timestamp(row.updated_at);if(updatedAt<createdAt)return fail();
 const catalogSourcePostId=row.catalog_source_post_id===null?null:typeof row.catalog_source_post_id==='number'?row.catalog_source_post_id:typeof row.catalog_source_post_id==='string'&&/^[1-9][0-9]*$/.test(row.catalog_source_post_id)?Number(row.catalog_source_post_id):NaN;
 if(sourcePostId!==catalogSourcePostId||typeof row.catalog_source_url!=='string'||row.legacy_source_url!==row.catalog_source_url)return fail();
 const record=legacyContentRecordFromDatabaseRow({content_id:row.id,source_post_id:row.catalog_source_post_id,source_url:row.catalog_source_url,slug:row.catalog_slug,kind:row.catalog_kind,
  category:row.catalog_category,source_status:row.catalog_source_status,publication_status:row.catalog_status,published_at_source:row.catalog_published_at_source,
  modified_at_source:row.catalog_modified_at_source,title:row.catalog_title,summary:row.catalog_summary,body_html:row.catalog_body_html,media_references:row.catalog_media_references});
 if(record.publicId!==row.id||record.sourcePostId!==catalogSourcePostId||record.sourceUrl!==row.legacy_source_url||record.publicationStatus!=='published'||
  legacyContentProjectionDigest(record)!==row.catalog_projection_sha256||row.legacy_projection_sha256!==row.catalog_projection_sha256)return fail();
 const currentVersion=legacyCmsEditVersion(record,version,String(row.title),String(row.body));
 return {id:row.id,source:'legacy',status:'draft',resource:row.resource as OwnedDraftResource,version,authorId:row.author_id,title:row.title,body:row.body,
  createdAt,updatedAt,legacySourceId:row.legacy_source_id,legacySourcePostId:sourcePostId,legacySourceUrl:row.legacy_source_url,
  legacyProjectionSha256:row.legacy_projection_sha256,catalogProjectionSha256:row.catalog_projection_sha256,catalogStatus:'published',catalogSourcePostId,catalogSourceUrl:row.catalog_source_url,currentVersion};
}
function jsonDocument(value:unknown):OwnedPublicSnapshot['document']{
 let parsed=value;if(typeof parsed==='string'){try{parsed=JSON.parse(parsed) as unknown;}catch{return fail();}}
 if(!parsed||typeof parsed!=='object'||Array.isArray(parsed)||(parsed as Record<string,unknown>).type!=='doc'||!Array.isArray((parsed as Record<string,unknown>).content))return fail();
 return parsed as OwnedPublicSnapshot['document'];
}
function snapshot(row:Record<string,unknown>):OwnedPublicSnapshot{
 if(typeof row.content_id!=='string'||!['stories.rescue','stories.animal_updates','stories.press','stories.notice','stories.report'].includes(String(row.resource))||
  typeof row.version!=='string'||!/^sha256:[a-f0-9]{64}$/.test(row.version)||typeof row.title!=='string'||typeof row.summary!=='string'||
  !Number.isSafeInteger(row.omitted_media)||(row.omitted_media as number)<0||!Number.isSafeInteger(row.omitted_links)||(row.omitted_links as number)<0||
  !['published','revoked'].includes(String(row.status)))return fail();
 return {contentId:row.content_id,resource:row.resource as OwnedDraftResource,version:row.version,title:row.title,summary:row.summary,document:jsonDocument(row.document),
  omittedMedia:row.omitted_media as number,omittedLinks:row.omitted_links as number,publishedAt:row.published_at===null?null:timestamp(row.published_at),modifiedAt:timestamp(row.modified_at),status:row.status as OwnedPublicSnapshot['status']};
}

/** Atomic insert-only publication for saved legacy UUID drafts. */
export class PostgresLegacyCmsPublicationRepository implements LegacyCmsPublicationRepository{
 constructor(private readonly pool:SqlPool){}
 async transaction<T>(callback:(tx:LegacyCmsPublicationTransaction)=>Promise<T>):Promise<T>{
  let client:SqlClient;try{client=await this.pool.connect();}catch{return fail();}
  let began=false,committed=false,active=true;
  try{
   await client.query('BEGIN ISOLATION LEVEL READ COMMITTED');began=true;
   const query=<Row extends Record<string,unknown>=Record<string,unknown>>(sql:string,values:readonly unknown[]=[]):Promise<SqlResult<Row>>=>{if(!active)return fail();return client.query<Row>(sql,values);};
   const tx:LegacyCmsPublicationTransaction={
    async lockLegacyDraft(id,resource){const result=await query(DRAFT_SELECT,[id,resource]);const row=one(result.rows);return row===null?null:draft(row);},
    async readPublication(id){const result=await query(`SELECT content_id::text AS content_id,resource,version,title,summary,document,omitted_media,omitted_links,published_at,modified_at,status FROM ${PUBLICATIONS} WHERE content_id=$1::uuid FOR UPDATE`,[id]);const row=one(result.rows);return row===null?null:snapshot(row);},
    async transactionTime(){const result=await query<{now:string}>(`SELECT to_char(transaction_timestamp() AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS"Z"') AS now`);const row=one(result.rows);return row?timestamp(row.now):fail();},
    async insertPublication(value){const result=await query(`INSERT INTO ${PUBLICATIONS} (content_id,resource,version,title,summary,document,omitted_media,omitted_links,published_at,modified_at,status)
      VALUES ($1::uuid,$2,$3,$4,$5,$6::jsonb,$7,$8,$9::timestamptz,$10::timestamptz,'published') ON CONFLICT (content_id) DO NOTHING RETURNING content_id`,
      [value.contentId,value.resource,value.version,value.title,value.summary,JSON.stringify(value.document),value.omittedMedia,value.omittedLinks,value.publishedAt,value.modifiedAt]);
     return result.rowCount===1&&result.rows.length===1;},
   };
   const value=await callback(tx);active=false;committed=true;await client.query('COMMIT');return value;
  }catch(error){active=false;if(began&&!committed){try{await client.query('ROLLBACK');}catch{/* Keep the original operation failure. */}}
   if(error instanceof CmsPublicationServiceError||error instanceof CmsSessionError)throw error;
   return fail();}
  finally{try{client.release();}catch{/* Preserve the transaction result. */}}
 }
}
