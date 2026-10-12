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
 publicId:string;sourcePostId:number|null;sourceUrl:string;canonicalUrl:string;slug:string;kind:'story'|'notice'|'report';category:LegacyContentCategory;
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
function nativeContentPublicId(sourceUrl:string):string{
 const namespace=Buffer.from('6ba7b8119dad11d180b400c04fd430c8','hex');
 const digest=createHash('sha1').update(Buffer.concat([namespace,Buffer.from(sourceUrl,'utf8')])).digest().subarray(0,16);
 digest[6]=(digest[6]!&0x0f)|0x50;digest[8]=(digest[8]!&0x3f)|0x80;
 const hex=digest.toString('hex');return `${hex.slice(0,8)}-${hex.slice(8,12)}-${hex.slice(12,16)}-${hex.slice(16,20)}-${hex.slice(20)}`;
}
function pendingMediaReferences(value:unknown):boolean{
 if(!Array.isArray(value))return false;
 return value.every(item=>{
  if(!object(item)||Reflect.ownKeys(item).length!==3||item.rights_status!=='pending')return false;
  if(Object.keys(item).some(key=>!['source_url','alt_text','rights_status'].includes(key)))return false;
  let sourceUrl:string;try{sourceUrl=text(item.source_url,2048);text(item.alt_text,2000,true);}catch{return false;}
  let url:URL;try{url=new URL(sourceUrl);}catch{return false;}
  return url.protocol==='https:'&&url.hostname==='weactkorea.org'&&!url.username&&!url.password&&!url.port&&!url.search&&!url.hash&&/^\/base\/component\/board\/board_(?:16|18|19|7|8)\/u_image\/[1-9][0-9]*\/[^/%?#\\\s]+$/.test(url.pathname);
 });
}
function record(value:unknown):LegacyContentRecord{
 if(!object(value))return invalid();
 const allowed=['publicId','sourcePostId','sourceUrl','slug','kind','category','sourceStatus','publicationStatus','publishedAt','modifiedAt','title','summary','bodyHtml','mediaReferences'];
 if(Reflect.ownKeys(value).length!==allowed.length||Reflect.ownKeys(value).some(key=>typeof key!=='string'||!allowed.includes(key)))return invalid();
 const publicId=text(value.publicId,36);if(!uuid.test(publicId))return invalid();
 const sourcePostId=value.sourcePostId;if(sourcePostId!==null&&(typeof sourcePostId!=='number'||!Number.isSafeInteger(sourcePostId)||sourcePostId<1))return invalid();
 const source=sourceIdentity(value.sourceUrl);
 if(value.category!==source.category||!['story','notice','report'].includes(value.kind as string)||typeof value.sourceStatus!=='string'||!Object.hasOwn(statusMap,value.sourceStatus)||statusMap[value.sourceStatus]!==value.publicationStatus)return invalid();
 const category=source.category,kind=value.kind as LegacyContentRecord['kind'];
 if(kind!==(['notice','report'].includes(category)?category:'story'))return invalid();
 const publishedAtSource=date(value.publishedAt,true),modifiedAt=text(date(value.modifiedAt)!,40);
 if(sourcePostId===null&&(publicId!==nativeContentPublicId(source.url)||value.sourceStatus!=='draft'||value.publicationStatus!=='draft'))return invalid();
 let publishedAt:string|null=null;
 if(publishedAtSource!==null){const ms=Date.parse(publishedAtSource);if(!Number.isFinite(ms))return invalid();publishedAt=new Date(ms).toISOString();}
 const media=safeJson(value.mediaReferences);
 if(!Array.isArray(media)||new TextEncoder().encode(JSON.stringify(media)).length>1024*1024)return invalid();
 if(sourcePostId===null&&!pendingMediaReferences(media))return invalid();
 const result:LegacyContentRecord={publicId,sourcePostId,sourceUrl:source.url,canonicalUrl:'/?content='+publicId,slug:text(value.slug,200),kind,category,sourceStatus:value.sourceStatus,publicationStatus:value.publicationStatus as LegacyContentStatus,publishedAt,publishedAtSource,modifiedAt,title:text(value.title,1200,true),summary:text(value.summary,65536,true),bodyHtml:text(value.bodyHtml,4*1024*1024,true),mediaReferences:media};
 return result;
}
export function parseLegacyContentBatch(value:unknown):LegacyBatch{
 if(!object(value)||Reflect.ownKeys(value).length!==2||value.version!==1||!Array.isArray(value.records)||value.records.length<1||value.records.length>10000)return invalid();
 const records=value.records.map(record),ids=new Set<string>(),postIds=new Set<number>(),urls=new Set<string>();
 for(const item of records){if(ids.has(item.publicId)||(item.sourcePostId!==null&&postIds.has(item.sourcePostId))||urls.has(item.sourceUrl))return invalid();ids.add(item.publicId);if(item.sourcePostId!==null)postIds.add(item.sourcePostId);urls.add(item.sourceUrl);}
 return {version:1,records};
}
function canonical(value:unknown):string{
 if(Array.isArray(value))return '['+value.map(canonical).join(',')+']';
 if(object(value))return '{'+Object.keys(value).sort().map(key=>JSON.stringify(key)+':'+canonical(value[key])).join(',')+'}';
 return JSON.stringify(value);
}
function digest(value:unknown):string{return 'sha256:'+createHash('sha256').update(canonical(value)).digest('hex');}
export function legacyContentProjectionDigest(value:LegacyContentRecord):string{return digest(value);}
const PUBLIC_MEDIA_VARIANTS=['card_320','card_640','detail_960','detail_1600'] as const;
const PUBLIC_MEDIA_SUFFIX:Record<PublicMediaVariant,'320'|'640'|'960'|'1600'>={card_320:'320',card_640:'640',detail_960:'960',detail_1600:'1600'};
export type PublicMediaVariant=typeof PUBLIC_MEDIA_VARIANTS[number];
export type PublicMediaGrant={reference:Record<string,unknown>;sourceReference:string;documentVersion:string;owner:number;attachment:number;uuid:string;version:number;rightsStatus:'pending'|'authorized'|'self_created'|'rejected';rightsEvidence:string|null;publicationStatus:'published'|'hidden'|'archived';alt:string;variants:Record<PublicMediaVariant,{key:string;sha256:string;bytes:number;width:number;height:number}>};
export function parseLegacyPublicMediaGrant(value:unknown,documentVersion:string):PublicMediaGrant|null{
 if(!object(value))return null;
 const identityFields=['source_owner_id','source_attachment_id','source_asset_uuid','asset_version'];
 if(!identityFields.some(key=>Object.hasOwn(value,key)))return null;
 const owner=value.source_owner_id,attachment=value.source_attachment_id,assetUuid=value.source_asset_uuid,version=value.asset_version;
 if(typeof owner!=='number'||!Number.isSafeInteger(owner)||owner<1||typeof attachment!=='number'||!Number.isSafeInteger(attachment)||attachment<1||typeof assetUuid!=='string'||!uuid.test(assetUuid)||typeof version!=='number'||!Number.isSafeInteger(version)||version<1)return invalid();
 const rightsStatus=value.rights_status??'pending',publicationStatus=value.publication_status??'hidden';
 if(!['pending','authorized','self_created','rejected'].includes(rightsStatus as string)||!['published','hidden','archived'].includes(publicationStatus as string))return invalid();
 if(publicationStatus==='published'&&!['authorized','self_created'].includes(rightsStatus as string))return invalid();
 const rightsEvidence=value.rights_evidence??null;
 if(['authorized','self_created'].includes(rightsStatus as string)){if(typeof rightsEvidence!=='string')return invalid();text(rightsEvidence,4000);}
 else if(rightsEvidence!==null&&typeof rightsEvidence!=='string')return invalid();
 const alt=text(value.alt_text??'',2000,true),originalKey=value.original_key;
 const validKey=(input:unknown):input is string=>typeof input==='string'&&input.startsWith('weact-new/')&&input.length<=1024&&!/[\\\u0000-\u0020\u007f?#%]/.test(input)&&input.split('/').every(part=>part!==''&&part!=='.'&&part!=='..');
 if(!validKey(originalKey))return invalid();
 if(!object(value.variants)||!object(value.variant_metadata))return invalid();
 const variants={} as Record<PublicMediaVariant,{key:string;sha256:string;bytes:number;width:number;height:number}>;
 for(const name of PUBLIC_MEDIA_VARIANTS){
  const key=value.variants[name],metadata=value.variant_metadata[name],maximum=Number(name.split('_')[1]);
  if(!validKey(key)||!object(metadata)||typeof metadata.sha256!=='string'||!/^[a-f0-9]{64}$/.test(metadata.sha256)||typeof metadata.byte_size!=='number'||!Number.isSafeInteger(metadata.byte_size)||metadata.byte_size<12||metadata.byte_size>20*1024*1024||typeof metadata.width!=='number'||!Number.isSafeInteger(metadata.width)||metadata.width<1||metadata.width>maximum||typeof metadata.height!=='number'||!Number.isSafeInteger(metadata.height)||metadata.height<1||metadata.height>40000||metadata.width*metadata.height>40000000)return invalid();
  variants[name]={key,sha256:metadata.sha256,bytes:metadata.byte_size,width:metadata.width,height:metadata.height};
 }
 if(Object.keys(value.variants).length!==PUBLIC_MEDIA_VARIANTS.length||Object.keys(value.variant_metadata).length!==PUBLIC_MEDIA_VARIANTS.length)return invalid();
 const sourceReference=JSON.stringify(value);if(Buffer.byteLength(sourceReference)>16384)return invalid();
 return {reference:value,sourceReference,documentVersion,owner,attachment,uuid:assetUuid,version,rightsStatus:rightsStatus as PublicMediaGrant['rightsStatus'],rightsEvidence:typeof rightsEvidence==='string'?rightsEvidence:null,publicationStatus:publicationStatus as PublicMediaGrant['publicationStatus'],alt,variants};
}
export function legacyPublicMediaRowMatches(row:Record<string,unknown>,grant:PublicMediaGrant):boolean{
 let sourceReference=row.source_reference;
 if(typeof sourceReference==='string'){try{sourceReference=JSON.parse(sourceReference) as unknown;}catch{return false;}}
 if(canonical(sourceReference)!==canonical(grant.reference)||row.document_version!==grant.documentVersion||Number(row.source_owner_id)!==grant.owner||Number(row.source_attachment_id)!==grant.attachment||row.source_asset_uuid!==grant.uuid||Number(row.asset_version)!==grant.version||row.rights_status!==grant.rightsStatus||row.rights_evidence!==grant.rightsEvidence||row.publication_status!==grant.publicationStatus||row.alt_text!==grant.alt)return false;
 for(const name of PUBLIC_MEDIA_VARIANTS){const suffix=PUBLIC_MEDIA_SUFFIX[name],expected=grant.variants[name];if(row[`object_key_${suffix}`]!==expected.key||row[`sha256_${suffix}`]!==expected.sha256||Number(row[`byte_size_${suffix}`])!==expected.bytes||Number(row[`width_${suffix}`])!==expected.width||Number(row[`height_${suffix}`])!==expected.height)return false;}
 return true;
}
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
    if(result.rows.length===1){if(result.rows[0]!.projection_sha256!==projectionHash)return invalid();inserted++;}
    else{
     if(result.rows.length!==0)return invalid();
     const existing=await client.query<{content_id:string;source_post_id:number|string|null;source_url:string;projection_sha256:string}>(`SELECT content_id::text AS content_id,source_post_id,source_url,projection_sha256
       FROM weact_cms.cms_legacy_content_catalog WHERE content_id=$1::uuid OR source_post_id=$2 OR source_url=$3`,[item.publicId,item.sourcePostId,item.sourceUrl]);
     const existingPostId=existing.rows.length===1&&existing.rows[0]!.source_post_id!==null?Number(existing.rows[0]!.source_post_id):null;
     if(existing.rows.length!==1||existing.rows[0]!.content_id!==item.publicId||existingPostId!==item.sourcePostId||existing.rows[0]!.source_url!==item.sourceUrl||existing.rows[0]!.projection_sha256!==projectionHash)return invalid();
     replayed++;
    }
    await this.importPublicMedia(client,item,projectionHash);
   }
   await client.query('COMMIT');return {inserted,replayed};
  }catch{try{await client.query('ROLLBACK');}catch{}throw unavailable();}finally{client.release();}
 }
 private async importPublicMedia(client:LegacySqlClient,item:LegacyContentRecord,documentVersion:string):Promise<void>{
  for(let ordinal=0;ordinal<item.mediaReferences.length;ordinal++){
   const grant=parseLegacyPublicMediaGrant(item.mediaReferences[ordinal],documentVersion);if(!grant)continue;
   const values:unknown[]=[item.publicId,ordinal,grant.sourceReference,grant.documentVersion,grant.owner,grant.attachment,grant.uuid,grant.version];
   for(const name of PUBLIC_MEDIA_VARIANTS){const variant=grant.variants[name];values.push(variant.key,variant.sha256,variant.bytes,variant.width,variant.height);}
   values.push(grant.alt,grant.rightsStatus,grant.rightsEvidence,grant.publicationStatus);
   const columns=['object_key_320','sha256_320','byte_size_320','width_320','height_320','object_key_640','sha256_640','byte_size_640','width_640','height_640','object_key_960','sha256_960','byte_size_960','width_960','height_960','object_key_1600','sha256_1600','byte_size_1600','width_1600','height_1600'];
   const insert=await client.query(`INSERT INTO weact_cms.cms_legacy_public_content_media
     (content_id,reference_ordinal,source_reference,document_version,source_owner_id,source_attachment_id,source_asset_uuid,asset_version,${columns.slice(0,5).join(',')},${columns.slice(5,10).join(',')},${columns.slice(10,15).join(',')},${columns.slice(15).join(',')},alt_text,rights_status,rights_evidence,publication_status)
     VALUES ($1::uuid,$2,$3::jsonb,$4,$5,$6,$7::uuid,$8,${Array.from({length:20},(_,i)=>`$${i+9}`).join(',')},$29,$30,$31,$32)
     ON CONFLICT DO NOTHING RETURNING content_id`,values);
   if(insert.rows.length===1)continue;if(insert.rows.length!==0)return invalid();
   const selected=await client.query(`SELECT source_reference,document_version,source_owner_id,source_attachment_id,source_asset_uuid::text AS source_asset_uuid,asset_version,
      object_key_320,sha256_320,byte_size_320,width_320,height_320,object_key_640,sha256_640,byte_size_640,width_640,height_640,
      object_key_960,sha256_960,byte_size_960,width_960,height_960,object_key_1600,sha256_1600,byte_size_1600,width_1600,height_1600,
      alt_text,rights_status,rights_evidence,publication_status
     FROM weact_cms.cms_legacy_public_content_media WHERE content_id=$1::uuid AND reference_ordinal=$2`,[item.publicId,ordinal]);
   if(selected.rows.length!==1||!legacyPublicMediaRowMatches(selected.rows[0]!,grant))return invalid();
  }
 }
 private async readDetail(id:string):Promise<{record:LegacyContentRecord;version:string}|null>{
  if(typeof id!=='string'||!uuid.test(id))throw new PublicContentSourceError('INVALID_REQUEST',400);
  let rows:Record<string,unknown>[];
  try{const result=await this.pool.query(`SELECT content_id::text AS content_id,source_post_id,source_url,slug,kind,category,source_status,publication_status,published_at_source,modified_at_source,projection_sha256,
    (published_at IS NOT DISTINCT FROM published_at_source::timestamptz AND modified_at IS NOT DISTINCT FROM modified_at_source::timestamptz) AS source_dates_consistent,
    title,summary,body_html,media_references FROM weact_cms.cms_legacy_content_catalog
    WHERE content_id=$1::uuid AND publication_status='published' AND (published_at IS NULL OR published_at<=statement_timestamp())
      AND NOT EXISTS (SELECT 1 FROM weact_cms.cms_owned_publications owned WHERE owned.content_id=$1::uuid)
      AND NOT EXISTS (SELECT 1 FROM weact_cms.cms_owned_drafts draft WHERE draft.id=$1::uuid AND draft.source='next')`,[id]);rows=result.rows;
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
  // The bounded renderer removes source media and unsafe links before this
  // boundary. Keep the readable article available while carrying omission
  // counts; public image access remains a separate rights checked manifest.
  const candidate={publicId:value.publicId,version,kind:value.kind,category:value.category,title:value.title,summary:value.summary,document:body.document,omittedMedia:body.omittedMedia,omittedLinks:body.omittedLinks,publishedAt:publicDate(value.publishedAt),modifiedAt:publicDate(value.modifiedAt),publication:'published'};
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
   const result=await this.pool.query(`WITH public_items AS (
    SELECT c.content_id::text AS content_id,c.source_post_id,c.source_url,c.slug,c.kind,c.category,c.source_status,c.publication_status,c.published_at_source,c.modified_at_source,c.projection_sha256,
     (c.published_at IS NOT DISTINCT FROM c.published_at_source::timestamptz AND c.modified_at IS NOT DISTINCT FROM c.modified_at_source::timestamptz) AS source_dates_consistent,
     c.title,c.summary,c.body_html,c.media_references,'legacy'::text AS source_type,c.published_at,c.modified_at
    FROM weact_cms.cms_legacy_content_catalog c
    WHERE c.category=$1 AND c.publication_status='published' AND (c.published_at IS NULL OR c.published_at<=statement_timestamp())
      AND NOT EXISTS (SELECT 1 FROM weact_cms.cms_owned_publications owned WHERE owned.content_id=c.content_id)
      AND NOT EXISTS (SELECT 1 FROM weact_cms.cms_owned_drafts draft WHERE draft.id=c.content_id AND draft.source='next')
    UNION ALL
    SELECT p.content_id::text AS content_id,NULL::bigint AS source_post_id,NULL::text AS source_url,NULL::text AS slug,
     CASE WHEN p.resource IN ('stories.notice','stories.report') THEN replace(p.resource,'stories.','') ELSE 'story' END AS kind,
     replace(p.resource,'stories.','') AS category,'publish'::text AS source_status,'published'::text AS publication_status,
     p.published_at::text AS published_at_source,p.modified_at::text AS modified_at_source,p.version AS projection_sha256,TRUE AS source_dates_consistent,
     p.title,p.summary,NULL::text AS body_html,'[]'::jsonb AS media_references,'owned'::text AS source_type,p.published_at,p.modified_at
    FROM weact_cms.cms_owned_publications p
    WHERE p.resource='stories.'||$1 AND p.status='published' AND (p.published_at IS NULL OR p.published_at<=statement_timestamp())
   )
   SELECT * FROM public_items ORDER BY published_at DESC NULLS LAST,modified_at DESC,content_id ASC LIMIT 25 OFFSET $2`,[query.category,offset]);
   rows=result.rows;
  }catch(error){if(error instanceof PublicContentSourceError)throw error;throw unavailable();}
  if(rows.length>25)return invalid();
  const selected=rows.slice(0,24).map(row=>{
   const owned=row.source_type==='owned';
   if(owned){
    if(typeof row.content_id!=='string'||!uuid.test(row.content_id)||row.category!==query.category||row.publication_status!=='published'||row.source_dates_consistent!==true||!/^sha256:[a-f0-9]{64}$/.test(String(row.projection_sha256))||!['story','notice','report'].includes(String(row.kind))||typeof row.title!=='string'||typeof row.summary!=='string')return invalid();
    return {publicId:row.content_id,version:row.projection_sha256,kind:row.kind,category:row.category,title:row.title,summary:teaser(row.summary),publishedAt:publicDate(row.published_at_source as string|null),modifiedAt:publicDate(row.modified_at_source as string|null),publication:'published'};
   }
   const value=dbRecord(row);
   if(row.source_type!=='legacy'||value.category!==query.category||value.publicationStatus!=='published'||row.source_dates_consistent!==true||row.projection_sha256!==this.projectionDigest(value))return invalid();
   const item={publicId:value.publicId,version:row.projection_sha256,kind:value.kind,category:value.category,title:value.title,summary:teaser(value.summary),publishedAt:publicDate(value.publishedAt),modifiedAt:publicDate(value.modifiedAt),publication:'published'};
   return item;
  });
  try{return publicStoriesValue({category:query.category,layout:configuredLayout,page:query.page,perPage:24,hasMore:rows.length>24,items:selected},query);}catch{throw unavailable();}
 }
}
