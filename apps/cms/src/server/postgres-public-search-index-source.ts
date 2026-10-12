import 'server-only';
import sanitizeHtml from 'sanitize-html';
import type {CurrentPublicSearchDocumentReader} from './public-search-index-outbox';
import type {PublicSearchIndexDocument} from './opensearch-public-index-writer';

type Row=Record<string,unknown>;
export interface PublicSearchIndexSqlPool{query(sql:string,values?:readonly unknown[]):Promise<{rows:Row[];rowCount:number|null}>;}
const MAX_PAGE=10,MAX_DOCUMENT_BYTES=768*1024,MAX_SNAPSHOT_DOCUMENTS=10_000,MAX_SNAPSHOT_BYTES=64*1024*1024;
const encoder=new TextEncoder();
function unavailable():never{throw new Error('Public PostgreSQL search source unavailable');}
function sourceText(value:unknown):string{
 let node=value;if(typeof node==='string'){try{node=JSON.parse(node) as unknown;}catch{return unavailable();}}
 let size=0;const parts:string[]=[];const visit=(current:unknown,depth:number):void=>{
  if(depth>32||!current||typeof current!=='object'||Array.isArray(current))return;const row=current as Row;
  if(row.type==='text'){if(typeof row.text!=='string')return unavailable();size+=encoder.encode(row.text).byteLength;if(size>MAX_DOCUMENT_BYTES)return unavailable();parts.push(row.text);return;}
  if(row.content!==undefined){if(!Array.isArray(row.content)||row.content.length>5000)return unavailable();for(const child of row.content)visit(child,depth+1);}
 };
 visit(node,0);return parts.join(' ').replace(/\s+/gu,' ').trim();
}
function htmlText(value:unknown):string{
 if(typeof value!=='string'||encoder.encode(value).byteLength>4*1024*1024)return unavailable();const text=sanitizeHtml(value,{allowedTags:[],allowedAttributes:{},disallowedTagsMode:'discard'}).replace(/\s+/gu,' ').trim();if(encoder.encode(text).byteLength>MAX_DOCUMENT_BYTES)return unavailable();return text;
}
function mapped(value:unknown):PublicSearchIndexDocument{
 if(!value||typeof value!=='object'||Array.isArray(value))return unavailable();const row=value as Row;
 if(typeof row.content_id!=='string'||!/^([a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12})$/.test(row.content_id)||
  typeof row.resource!=='string'||!['stories.rescue','stories.animal_updates','stories.press','stories.notice','stories.report'].includes(row.resource)||
  row.publication_status!=='published'||typeof row.title!=='string'||typeof row.summary!=='string'||!['legacy','next'].includes(String(row.source_type)))return unavailable();
 const bodyText=row.source_type==='legacy'?htmlText(row.body_html):sourceText(row.document),document={id:row.content_id,resource:row.resource,title:row.title,summary:row.summary,bodyText,
  publishedAt:row.published_at===null?null:row.published_at instanceof Date?row.published_at.toISOString().replace(/\.\d{3}Z$/,'Z'):typeof row.published_at==='string'?row.published_at:unavailable()};
 if(encoder.encode(JSON.stringify(document)).byteLength>MAX_DOCUMENT_BYTES)return unavailable();return document;
}
const UNION=`SELECT content_id,resource,title,summary,document,body_html,source_type,publication_status,published_at FROM (
 SELECT content_id,resource,title,summary,document,NULL::text AS body_html,'next'::text AS source_type,status AS publication_status,published_at
 FROM weact_cms.cms_owned_publications WHERE status='published' AND (published_at IS NULL OR published_at<=statement_timestamp())
 UNION ALL
 SELECT c.content_id,'stories.'||c.category AS resource,c.title,c.summary,NULL::jsonb AS document,c.body_html,'legacy'::text AS source_type,c.publication_status,c.published_at
 FROM weact_cms.cms_legacy_content_catalog c
 WHERE c.publication_status='published' AND (c.published_at IS NULL OR c.published_at<=statement_timestamp())
  AND NOT EXISTS (SELECT 1 FROM weact_cms.cms_owned_publications owned WHERE owned.content_id=c.content_id)
  AND NOT EXISTS (SELECT 1 FROM weact_cms.cms_owned_drafts draft WHERE draft.id=c.content_id AND draft.source='next')
) AS public_search_sources`;

/** Current, public PostgreSQL catalog only. The outbox consumer re-reads authority before each write. */
export class PostgresPublicSearchIndexSource implements CurrentPublicSearchDocumentReader{
 constructor(private readonly pool:PublicSearchIndexSqlPool){}
 async current(contentId:string):Promise<PublicSearchIndexDocument|null>{
  if(!/^([a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12})$/.test(contentId))return unavailable();
  let rows:Row[];try{rows=(await this.pool.query(`${UNION} WHERE content_id=$1::uuid`,[contentId])).rows;}catch{return unavailable();}
  if(rows.length===0)return null;if(rows.length!==1)return unavailable();const doc=mapped(rows[0]);if(doc.id!==contentId)return unavailable();return doc;
 }
 async page(afterId:string|null,limit=MAX_PAGE):Promise<PublicSearchIndexDocument[]>{
  if(afterId!==null&&!/^([a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12})$/.test(afterId)||!Number.isSafeInteger(limit)||limit<1||limit>MAX_PAGE)return unavailable();
  let rows:Row[];try{rows=(await this.pool.query(`${UNION} WHERE ($1::uuid IS NULL OR content_id>$1::uuid) ORDER BY content_id LIMIT $2`,[afterId,limit])).rows;}catch{return unavailable();}
  if(rows.length>limit)return unavailable();const docs=rows.map(mapped);for(let i=1;i<docs.length;i++)if(docs[i-1]!.id>=docs[i]!.id)return unavailable();return docs;
 }
 async snapshot():Promise<PublicSearchIndexDocument[]>{
  const docs:PublicSearchIndexDocument[]=[];let cursor:string|null=null,totalBytes=0;
  for(let pageNumber=0;pageNumber<=MAX_SNAPSHOT_DOCUMENTS/MAX_PAGE;pageNumber++){
   const batch=await this.page(cursor,MAX_PAGE);if(batch.length===0)return docs;
   for(const item of batch){if(cursor!==null&&item.id<=cursor)return unavailable();totalBytes+=encoder.encode(JSON.stringify(item)).byteLength;if(totalBytes>MAX_SNAPSHOT_BYTES||docs.length>=MAX_SNAPSHOT_DOCUMENTS)return unavailable();docs.push(item);}
   cursor=batch.at(-1)!.id;
  }
  return unavailable();
 }
}
