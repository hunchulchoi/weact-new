import 'server-only';
import {createHash} from 'node:crypto';
import {PublicContentSourceError} from '../server/public-content-error';
import type {PublicRichContentReceipt} from '../contracts/public-rich-content';
import {OwnedDraftHtmlPreviewRenderer} from './owned-draft-html-preview-renderer';
import {publicRichContentValue} from '../server/public-rich-content-value';
import {publicStoriesQuery,publicStoriesValue} from '../server/public-stories-value';
import type {PublicStoriesPage,PublicStoriesQuery} from '../contracts/public-stories';

export type LegacyContentCategory='rescue'|'animal_updates'|'press'|'notice'|'report';
export type LegacyContentStatus='published'|'draft'|'private'|'pending'|'future'|'archived'|'hidden';
export type LegacyContentRecord={
 publicId:string;sourcePostId:number;sourceUrl:string;canonicalUrl:string;slug:string;kind:'story'|'notice'|'report';category:LegacyContentCategory;
 sourceStatus:string;publicationStatus:LegacyContentStatus;publishedAt:string|null;publishedAtSource:string|null;modifiedAt:string;title:string;summary:string;bodyHtml:string;mediaReferences:unknown[];
};
type LegacyBatch={version:1;records:LegacyContentRecord[]};
type QueryResult<Row extends Record<string,unknown>=Record<string,unknown>>={rows:Row[];rowCount:number|null};
type LegacySqlClient={query<Row extends Record<string,unknown>=Record<string,unknown>>(sql:string,values?:readonly unknown[]):Promise<QueryResult<Row>>;release():void};
type LegacySqlPool={query<Row extends Record<string,unknown>=Record<string,unknown>>(sql:string,values?:readonly unknown[]):Promise<QueryResult<Row>>;connect():Promise<LegacySqlClient>};
const unavailable=()=>new PublicContentSourceError('SOURCE_UNAVAILABLE',503);
const categories:Record<string,{board:string;category:LegacyContentCategory}>={
 '/base/board/act_read.php':{board:'16',category:'rescue'},
 '/base/board/thehome_read.php':{board:'18',category:'animal_updates'},
 '/base/board/press_read.php':{board:'19',category:'press'},
 '/base/board/news_read.php':{board:'7',category:'notice'},
 '/default/board/donateHistory_read.php':{board:'8',category:'report'},
};
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const statusMap:Record<string,LegacyContentStatus>={publish:'published',published:'published',draft:'draft',private:'private',pending:'pending',future:'future',trash:'archived',archived:'archived',hidden:'hidden'};
const datePattern=/^(?!0000)\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,6})?(?:Z|[+-](?:0\d|1\d|2[0-3]):[0-5]\d)$/;
function invalid():never{throw unavailable();}
function object(value:unknown):value is Record<string,unknown>{return !!value&&typeof value==='object'&&!Array.isArray(value)&&Object.getPrototypeOf(value)===Object.prototype;}
function text(value:unknown,max:number,allowEmpty=false):string{if(typeof value!=='string'||!value.isWellFormed()||new TextEncoder().encode(value).length>max||/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(value)||(!allowEmpty&&value.trim()===''))return invalid();return value;}
function date(value:unknown,nullable=false):string|null{
 if(nullable&&value===null)return null;
 if(typeof value!=='string'||!datePattern.test(value)||!Number.isFinite(Date.parse(value)))return invalid();
 const parts=/^(\d{4})-(\d\d)-(\d\d)T(\d\d):(\d\d):(\d\d)/.exec(value);
 if(!parts)return invalid();
 const [,year,month,day,hour,minute,second]=parts.map(Number);
 const maximumDay=new Date(Date.UTC(year!,month!,0)).getUTCDate();
 if(month!<1||month!>12||day!<1||day!>maximumDay||hour!>23||minute!>59||second!>59)return invalid();
 return value;
}
function safeJson(value:unknown,depth=0):unknown{
 if(depth>24)return invalid();
 if(value===null||typeof value==='boolean')return value;
 if(typeof value==='number')return Number.isFinite(value)&&!Object.is(value,-0)?value:invalid();
 if(typeof value==='string')return text(value,1024*1024,true);
 if(Array.isArray(value)){if(value.length>2000)return invalid();return value.map(item=>safeJson(item,depth+1));}
 if(!object(value)||Reflect.ownKeys(value).length>2000)return invalid();
 const result:Record<string,unknown>={};
 for(const [key,descriptor] of Object.entries(Object.getOwnPropertyDescriptors(value))){if(!descriptor.enumerable||!Object.hasOwn(descriptor,'value')||['__proto__','constructor','prototype'].includes(key))return invalid();result[key]=safeJson(descriptor.value,depth+1);}
 return result;
}
function sourceIdentity(value:unknown):{url:string;category:LegacyContentCategory}{
 const raw=text(value,2048);let url:URL;try{url=new URL(raw);}catch{return invalid();}
 if(url.protocol!=='https:'||url.hostname!=='weactkorea.org'||url.username||url.password||url.port||url.hash||url.searchParams.size!==3||url.searchParams.get('com_board_basic')!=='read_form')return invalid();
 const matched=categories[url.pathname];if(!matched)return invalid();
 const idx=url.searchParams.get('com_board_idx'),board=url.searchParams.get('com_board_id');
 if(!idx||!/^[1-9][0-9]*$/.test(idx)||board!==matched.board)return invalid();
 const canonical=`https://weactkorea.org${url.pathname}?com_board_basic=read_form&com_board_idx=${idx}&com_board_id=${board}`;
 if(raw!==canonical)return invalid();
 return {url:raw,category:matched.category};
}
function record(value:unknown):LegacyContentRecord{
 if(!object(value))return invalid();
 const allowed=['publicId','sourcePostId','sourceUrl','slug','kind','category','sourceStatus','publicationStatus','publishedAt','modifiedAt','title','summary','bodyHtml','mediaReferences'];
 if(Reflect.ownKeys(value).length!==allowed.length||Reflect.ownKeys(value).some(key=>typeof key!=='string'||!allowed.includes(key)))return invalid();
 const publicId=text(value.publicId,36);if(!uuid.test(publicId))return invalid();
 const sourcePostId=value.sourcePostId;if(typeof sourcePostId!=='number'||!Number.isSafeInteger(sourcePostId)||sourcePostId<1)return invalid();
 const source=sourceIdentity(value.sourceUrl);
 if(value.category!==source.category||!['story','notice','report'].includes(value.kind as string)||typeof value.sourceStatus!=='string'||!Object.hasOwn(statusMap,value.sourceStatus)||statusMap[value.sourceStatus]!==value.publicationStatus)return invalid();
 const category=source.category,kind=value.kind as LegacyContentRecord['kind'];
 if(kind!==(['notice','report'].includes(category)?category:'story'))return invalid();
 const publishedAtSource=date(value.publishedAt,true),modifiedAt=text(date(value.modifiedAt)!,40);
 let publishedAt:string|null=null;
 if(publishedAtSource!==null){const ms=Date.parse(publishedAtSource);if(!Number.isFinite(ms))return invalid();publishedAt=new Date(ms).toISOString();}
 const media=safeJson(value.mediaReferences);
 if(!Array.isArray(media)||new TextEncoder().encode(JSON.stringify(media)).length>1024*1024)return invalid();
 const result:LegacyContentRecord={publicId,sourcePostId,sourceUrl:source.url,canonicalUrl:'/?content='+publicId,slug:text(value.slug,200),kind,category,sourceStatus:value.sourceStatus,publicationStatus:value.publicationStatus as LegacyContentStatus,publishedAt,publishedAtSource,modifiedAt,title:text(value.title,1200,true),summary:text(value.summary,65536,true),bodyHtml:text(value.bodyHtml,4*1024*1024,true),mediaReferences:media};
 return result;
}
export function parseLegacyContentBatch(value:unknown):LegacyBatch{
 if(!object(value)||Reflect.ownKeys(value).length!==2||value.version!==1||!Array.isArray(value.records)||value.records.length<1||value.records.length>10000)return invalid();
 const records=value.records.map(record),ids=new Set<string>(),postIds=new Set<number>(),urls=new Set<string>();
 for(const item of records){if(ids.has(item.publicId)||postIds.has(item.sourcePostId)||urls.has(item.sourceUrl))return invalid();ids.add(item.publicId);postIds.add(item.sourcePostId);urls.add(item.sourceUrl);}
 return {version:1,records};
}
function canonical(value:unknown):string{
 if(Array.isArray(value))return '['+value.map(canonical).join(',')+']';
 if(object(value))return '{'+Object.keys(value).sort().map(key=>JSON.stringify(key)+':'+canonical(value[key])).join(',')+'}';
 return JSON.stringify(value);
}
function digest(value:unknown):string{return 'sha256:'+createHash('sha256').update(canonical(value)).digest('hex');}
export function legacyContentProjectionDigest(value:LegacyContentRecord):string{return digest(value);}
function publicDate(value:string|null):string|null{return value===null?null:new Date(value).toISOString().slice(0,19)+'Z';}
function teaser(value:string):string{
 let output='',bytes=0,count=0;
 for(const scalar of value){const size=new TextEncoder().encode(scalar).byteLength;if(count===300||bytes+size>1200)break;output+=scalar;bytes+=size;count++;}
 return output;
}
function dbRecord(row:Record<string,unknown>):LegacyContentRecord{
 let media=row.media_references;if(typeof media==='string'){try{media=JSON.parse(media) as unknown;}catch{return invalid();}}
 const sourcePostId=typeof row.source_post_id==='string'&&/^[1-9][0-9]*$/.test(row.source_post_id)?Number(row.source_post_id):row.source_post_id;
 return record({publicId:row.content_id,sourcePostId,sourceUrl:row.source_url,slug:row.slug,kind:row.kind,category:row.category,sourceStatus:row.source_status,publicationStatus:row.publication_status,publishedAt:row.published_at_source,modifiedAt:row.modified_at_source,title:row.title,summary:row.summary,bodyHtml:row.body_html,mediaReferences:media});
}
export function legacyContentRecordFromDatabaseRow(row:Record<string,unknown>):LegacyContentRecord{return dbRecord(row);}

/** Insert-only importer for a separately exported, reviewed WP snapshot. No WP client is used. */
export class PostgresLegacyContentCatalog{
 constructor(private readonly pool:LegacySqlPool,private readonly projectionDigest:(value:unknown)=>string=digest){}
 async import(input:unknown):Promise<{inserted:number;replayed:number}>{
  const batch=parseLegacyContentBatch(input),client=await this.pool.connect();let inserted=0,replayed=0;
  try{
   await client.query('BEGIN');
   for(const item of batch.records){
    const projectionHash=this.projectionDigest(item);
    const result=await client.query<{content_id:string;projection_sha256:string}>(`INSERT INTO weact_cms.cms_legacy_content_catalog
     (content_id,source_post_id,source_url,slug,kind,category,source_status,publication_status,published_at,published_at_source,modified_at,modified_at_source,title,summary,body_html,media_references,projection_sha256)
     VALUES ($1::uuid,$2,$3,$4,$5,$6,$7,$8,$9::timestamptz,$10,$11::timestamptz,$12,$13,$14,$15,$16::jsonb,$17)
     ON CONFLICT DO NOTHING RETURNING content_id,projection_sha256`,[item.publicId,item.sourcePostId,item.sourceUrl,item.slug,item.kind,item.category,item.sourceStatus,item.publicationStatus,item.publishedAt,item.publishedAtSource,item.modifiedAt,new Date(item.modifiedAt).toISOString(),item.title,item.summary,item.bodyHtml,JSON.stringify(item.mediaReferences),projectionHash]);
    if(result.rows.length===1){if(result.rows[0]!.projection_sha256!==projectionHash)return invalid();inserted++;continue;}
    if(result.rows.length!==0)return invalid();
    const existing=await client.query<{content_id:string;source_post_id:number;source_url:string;projection_sha256:string}>(`SELECT content_id::text AS content_id,source_post_id,source_url,projection_sha256
      FROM weact_cms.cms_legacy_content_catalog WHERE content_id=$1::uuid OR source_post_id=$2 OR source_url=$3`,[item.publicId,item.sourcePostId,item.sourceUrl]);
    if(existing.rows.length!==1||existing.rows[0]!.content_id!==item.publicId||Number(existing.rows[0]!.source_post_id)!==item.sourcePostId||existing.rows[0]!.source_url!==item.sourceUrl||existing.rows[0]!.projection_sha256!==projectionHash)return invalid();
    replayed++;
   }
   await client.query('COMMIT');return {inserted,replayed};
  }catch{try{await client.query('ROLLBACK');}catch{}throw unavailable();}finally{client.release();}
 }
 private async readDetail(id:string):Promise<{record:LegacyContentRecord;version:string}|null>{
  if(typeof id!=='string'||!uuid.test(id))throw new PublicContentSourceError('INVALID_REQUEST',400);
  let rows:Record<string,unknown>[];
  try{const result=await this.pool.query(`SELECT content_id::text AS content_id,source_post_id,source_url,slug,kind,category,source_status,publication_status,published_at_source,modified_at_source,projection_sha256,
    (published_at IS NOT DISTINCT FROM published_at_source::timestamptz AND modified_at IS NOT DISTINCT FROM modified_at_source::timestamptz) AS source_dates_consistent,
    title,summary,body_html,media_references FROM weact_cms.cms_legacy_content_catalog
    WHERE content_id=$1::uuid AND publication_status='published' AND (published_at IS NULL OR published_at<=statement_timestamp())
      AND NOT EXISTS (SELECT 1 FROM weact_cms.cms_owned_publications owned WHERE owned.content_id=$1::uuid)
      AND NOT EXISTS (SELECT 1 FROM weact_cms.cms_owned_drafts draft WHERE draft.id=$1::uuid)`,[id]);rows=result.rows;
  }catch{throw unavailable();}
  if(rows.length===0)return null;if(rows.length!==1)return invalid();
  const value=dbRecord(rows[0]!);if(value.publicId!==id||value.publicationStatus!=='published'||rows[0]!.source_dates_consistent!==true||rows[0]!.projection_sha256!==this.projectionDigest(value))return invalid();
  return {record:value,version:rows[0]!.projection_sha256 as string};
 }
 async detail(id:string):Promise<LegacyContentRecord|null>{
  return (await this.readDetail(id))?.record??null;
 }
 /** Legacy HTML is converted through the bounded structured projection.
  * Catalog media references never become display URLs here; the article page
  * asks the separate PostgreSQL media reader for a current rights grant.
  * Embedded media or links inside legacy HTML still fail closed.
  */
 async publicArticle(id:string,renderer=new OwnedDraftHtmlPreviewRenderer()):Promise<PublicRichContentReceipt|null>{
  const loaded=await this.readDetail(id);if(!loaded)return null;
  const {record:value,version}=loaded;
  let body;
  try{body=await renderer.render(value.bodyHtml);}catch{throw unavailable();}
  if(body.omittedMedia!==0||body.omittedLinks!==0)throw unavailable();
  const candidate={publicId:value.publicId,version,kind:value.kind,category:value.category,title:value.title,summary:value.summary,document:body.document,omittedMedia:0,omittedLinks:0,publishedAt:publicDate(value.publishedAt),modifiedAt:publicDate(value.modifiedAt),publication:'published'};
  try{return publicRichContentValue(candidate,id);}catch{throw unavailable();}
 }
 async list(input:PublicStoriesQuery):Promise<PublicStoriesPage>{
  let query:PublicStoriesQuery;
  try{query=publicStoriesQuery(input);}catch{throw new PublicContentSourceError('INVALID_REQUEST',400);}
  const offset=(query.page-1)*24;
  let rows:Record<string,unknown>[],configuredLayout:unknown;
  try{
   const setting=await this.pool.query(`SELECT layout FROM weact_cms.cms_owned_board_layouts WHERE resource=$1`,['stories.'+query.category]);
   if(setting.rowCount!==1||setting.rows.length!==1||!['gallery','board','feed'].includes(setting.rows[0]!.layout as string))throw unavailable();
   configuredLayout=setting.rows[0]!.layout;
   const result=await this.pool.query(`SELECT content_id::text AS content_id,source_post_id,source_url,slug,kind,category,source_status,publication_status,published_at_source,modified_at_source,projection_sha256,
    (published_at IS NOT DISTINCT FROM published_at_source::timestamptz AND modified_at IS NOT DISTINCT FROM modified_at_source::timestamptz) AS source_dates_consistent,
    title,summary,body_html,media_references FROM weact_cms.cms_legacy_content_catalog
    WHERE category=$1 AND publication_status='published' AND (published_at IS NULL OR published_at<=statement_timestamp())
    ORDER BY published_at DESC NULLS LAST, modified_at DESC, content_id ASC LIMIT 25 OFFSET $2`,[query.category,offset]);
   rows=result.rows;
  }catch(error){if(error instanceof PublicContentSourceError)throw error;throw unavailable();}
  if(rows.length>25)return invalid();
  const selected=rows.slice(0,24).map(row=>{
   const value=dbRecord(row);
   if(value.category!==query.category||value.publicationStatus!=='published'||row.source_dates_consistent!==true||row.projection_sha256!==this.projectionDigest(value))return invalid();
   const item={publicId:value.publicId,version:row.projection_sha256,kind:value.kind,category:value.category,title:value.title,summary:teaser(value.summary),publishedAt:publicDate(value.publishedAt),modifiedAt:publicDate(value.modifiedAt),publication:'published'};
   return item;
  });
  try{return publicStoriesValue({category:query.category,layout:configuredLayout,page:query.page,perPage:24,hasMore:rows.length>24,items:selected},query);}catch{throw unavailable();}
 }
}
