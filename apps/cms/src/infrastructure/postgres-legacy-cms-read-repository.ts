import 'server-only';
import type {CmsFilters,CmsResource,ContentPage,ContentSummary,CmsStatus,StoryCategory,EditorDocument} from '../contracts/cms';
import type {OwnedCmsAccessReader,OwnedCmsAccessResource,OwnedCmsAccessGrant} from './postgres-owned-cms-access-repository';
import {legacyContentProjectionDigest,legacyContentRecordFromDatabaseRow,type LegacyContentCategory,type LegacyContentRecord} from './postgres-legacy-content-catalog';
import {CmsSourceError} from '../server/cms-source-error';
import {prepareForEditor} from '../server/content-compatibility';
import {legacyCmsEditVersion} from './legacy-cms-edit-version';

type SqlResult={rows:Record<string,unknown>[];rowCount:number|null};
type SqlPool={query(sql:string,values?:readonly unknown[]):Promise<SqlResult>};
type LegacyResource=Extract<OwnedCmsAccessResource,`stories.${string}`>;
const RESOURCE_MAP:ReadonlyArray<{id:LegacyResource;category:LegacyContentCategory;label:string;placement:string}>= [
 {id:'stories.rescue',category:'rescue',label:'구조 소식',placement:'활동 소식'},
 {id:'stories.animal_updates',category:'animal_updates',label:'구조 동물 소식',placement:'활동 소식'},
 {id:'stories.press',category:'press',label:'언론 보도',placement:'활동 소식'},
 {id:'stories.notice',category:'notice',label:'공지사항',placement:'활동 소식'},
 {id:'stories.report',category:'report',label:'활동 보고',placement:'활동 소식'},
];
const UUID=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const STATUSES:readonly CmsStatus[]=['publish','draft','private','pending','future','trash','archived','hidden'];
const DB_STATUS:Record<CmsStatus,string>={publish:'published',draft:'draft',private:'private',pending:'pending',future:'future',trash:'archived',archived:'archived',hidden:'hidden'};
const STATUS_FROM_DB:Record<string,CmsStatus>={published:'publish',draft:'draft',private:'private',pending:'pending',future:'future',archived:'archived',hidden:'hidden'};
const PUBLIC_ORIGIN='https://weact-new.devfor.link';
function stableJson(value:unknown):string{
 if(Array.isArray(value))return '['+value.map(stableJson).join(',')+']';
 if(value&&typeof value==='object'&&Object.getPrototypeOf(value)===Object.prototype)return '{'+Object.keys(value).sort().map(key=>JSON.stringify(key)+':'+stableJson((value as Record<string,unknown>)[key])).join(',')+'}';
 return JSON.stringify(value);
}
function fail(code:'SOURCE_UNAVAILABLE'|'FORBIDDEN'|'NOT_FOUND'|'INVALID_REQUEST',status:number):never{throw new CmsSourceError(code,status);}
function category(value:string):LegacyContentCategory{
 const item=RESOURCE_MAP.find(row=>row.id===value);if(!item)fail('FORBIDDEN',403);return item.category;
}
function resource(value:string,grant:OwnedCmsAccessGrant):CmsResource{
 const item=RESOURCE_MAP.find(row=>row.id===value);if(!item||grant.view!==true)fail('FORBIDDEN',403);
 return {id:item.id,label:item.label,group:'소식과 활동',type:'stories',placement:item.placement,
  publicUrl:PUBLIC_ORIGIN+'/?view=stories&tab='+item.category,
  operations:{view:true,create:false,edit:grant.edit===true,delete:false},bulkPublication:false};
}
function grantResource(value:string):LegacyResource{
 if(!RESOURCE_MAP.some(row=>row.id===value))fail('FORBIDDEN',403);return value as LegacyResource;
}
function safeGrant(value:OwnedCmsAccessGrant|null,actorId:string,resourceId:LegacyResource):OwnedCmsAccessGrant{
 if(!value||typeof value!=='object'||Array.isArray(value)||Object.getPrototypeOf(value)!==Object.prototype)fail('FORBIDDEN',403);
 const keys=['actorId','resource','view','fullRead','create','edit','delete','publish'],descriptors=Object.getOwnPropertyDescriptors(value);
 if(Reflect.ownKeys(value).length!==keys.length||keys.some(key=>!descriptors[key]||!descriptors[key]!.enumerable||!Object.hasOwn(descriptors[key]!,'value'))||
  value.actorId!==actorId||value.resource!==resourceId||!keys.slice(2).every(key=>typeof descriptors[key]!.value==='boolean'))fail('FORBIDDEN',403);
 // Capture by value: a mutable port receipt must not rewrite the initial witness.
 return {actorId,resource:resourceId,view:value.view,fullRead:value.fullRead,create:value.create,edit:value.edit,delete:value.delete,publish:value.publish};
}
function timestamp(value:string|null):string|null{
 if(value===null)return null;const ms=Date.parse(value);if(!Number.isFinite(ms))fail('SOURCE_UNAVAILABLE',503);return new Date(ms).toISOString().replace(/\.000Z$/,'Z');
}
function count(value:unknown):number{
 const number=typeof value==='number'?value:typeof value==='string'&&/^(0|[1-9][0-9]*)$/.test(value)?Number(value):NaN;
 if(!Number.isSafeInteger(number)||number<0)fail('SOURCE_UNAVAILABLE',503);return number;
}
function fullRecord(row:Record<string,unknown>,expectedCategory:LegacyContentCategory):LegacyContentRecord{
 const record=legacyContentRecordFromDatabaseRow(row);
 if(record.category!==expectedCategory||row.source_dates_consistent!==true||row.projection_sha256!==legacyContentProjectionDigest(record))fail('SOURCE_UNAVAILABLE',503);
 return record;
}
function summary(record:LegacyContentRecord,version:string,resourceId:LegacyResource,canEdit=false):ContentSummary{
 const status=STATUS_FROM_DB[record.publicationStatus];if(!status)fail('SOURCE_UNAVAILABLE',503);
 return {id:'legacy:'+record.publicId,source:'domain',sourceId:record.sourcePostId,publicId:record.publicId,resource:resourceId,
  title:record.title,status,category:record.category as StoryCategory,author:null,createdAt:null,modifiedAt:timestamp(record.modifiedAt),
  publishedAt:timestamp(record.publishedAt),publicUrl:status==='publish'?PUBLIC_ORIGIN+'/?content='+record.publicId:null,version,
  operations:{view:true,create:false,edit:canEdit,delete:false},legacySourceUrl:record.sourceUrl,legacySourceStatus:record.sourceStatus};
}
function pageInput(input:CmsFilters&{resource:string;page:number;perPage:number}):{resource:LegacyResource;category:LegacyContentCategory;page:number;perPage:number;q:string;status:CmsFilters['status'];sort:CmsFilters['sort']} {
 if(!input||typeof input!=='object')fail('INVALID_REQUEST',400);
 const resourceId=grantResource(input.resource),search=input.q;
 if(!Number.isSafeInteger(input.page)||input.page<1||input.page>100000||!Number.isSafeInteger(input.perPage)||input.perPage<1||input.perPage>50
  ||typeof search!=='string'||Buffer.byteLength(search)>400||!['all',...STATUSES].includes(input.status)||!['modified_desc','modified_asc','published_desc','title_asc','title_desc'].includes(input.sort))fail('INVALID_REQUEST',400);
 return {resource:resourceId,category:category(resourceId),page:input.page,perPage:input.perPage,q:search,status:input.status,sort:input.sort};
}
function sortSql(sort:CmsFilters['sort']):string{
 switch(sort){case 'modified_asc':return 'COALESCE(d.updated_at,c.modified_at) ASC, c.content_id ASC';case 'published_desc':return 'c.published_at DESC NULLS LAST, c.content_id ASC';case 'title_asc':return 'COALESCE(d.title,c.title) COLLATE "C" ASC, c.content_id ASC';case 'title_desc':return 'COALESCE(d.title,c.title) COLLATE "C" DESC, c.content_id ASC';default:return 'COALESCE(d.updated_at,c.modified_at) DESC, c.content_id ASC';}
}
function statusWhere(status:CmsFilters['status'],fullRead:boolean):{sql:string;values:string[]} {
 if(status==='all')return fullRead?{sql:"publication_status <> 'published' OR published_at IS NULL OR published_at<=statement_timestamp()",values:[]}:{sql:"publication_status='published' AND (published_at IS NULL OR published_at<=statement_timestamp())",values:[]};
 if(status!=='publish'&&!fullRead)fail('FORBIDDEN',403);
 const mapped=DB_STATUS[status];if(!mapped)fail('INVALID_REQUEST',400);
 return mapped==='published'?{sql:"publication_status=$2 AND (published_at IS NULL OR published_at<=statement_timestamp())",values:[mapped]}:{sql:'publication_status=$2',values:[mapped]};
}
function dateConsistent(alias=''):string{
 const prefix=alias?alias+'.':'';return `(${prefix}published_at IS NOT DISTINCT FROM ${prefix}published_at_source::timestamptz AND ${prefix}modified_at IS NOT DISTINCT FROM ${prefix}modified_at_source::timestamptz) AS source_dates_consistent`;
}
function selection(alias=''):string{
 const p=alias?alias+'.':'';return `${p}content_id::text AS content_id,${p}source_post_id,${p}source_url,${p}slug,${p}kind,${p}category,${p}source_status,${p}publication_status,${p}published_at_source,${p}modified_at_source,${p}projection_sha256,${dateConsistent(alias)},${p}title,${p}summary,${p}body_html,${p}media_references`;
}

/** Current explicit grants guard read-only projections of the imported legacy catalog. */
export class PostgresLegacyCmsReadRepository {
 constructor(private readonly pool:SqlPool,private readonly access:OwnedCmsAccessReader){}
 private async allowed(actorId:string,resourceId:LegacyResource):Promise<OwnedCmsAccessGrant>{
  let value:OwnedCmsAccessGrant|null;try{value=await this.access.resolve(actorId,resourceId);}catch{fail('SOURCE_UNAVAILABLE',503);}
  const grant=safeGrant(value,actorId,resourceId);if(!grant.view)fail('FORBIDDEN',403);return grant;
 }
 private async current(actorId:string,resourceId:LegacyResource,initial:OwnedCmsAccessGrant):Promise<void>{
  const fresh=await this.allowed(actorId,resourceId);
  if(stableJson(fresh)!==stableJson(initial))fail('FORBIDDEN',403);
 }
 async workspace(actorId:string){
  if(typeof actorId!=='string'||!actorId)fail('FORBIDDEN',403);
  const read=async()=>Promise.all(RESOURCE_MAP.map(async item=>{
   let value:OwnedCmsAccessGrant|null;try{value=await this.access.resolve(actorId,item.id);}catch{fail('SOURCE_UNAVAILABLE',503);}
   if(!value||value.actorId!==actorId||value.resource!==item.id)return null;
   const grant=safeGrant(value,actorId,item.id);return grant.view?grant:null;
  }));
  const grants=await read(),resources=grants.flatMap((grant,index)=>grant?[resource(RESOURCE_MAP[index]!.id,grant)]:[]);
  if(resources.length===0)fail('FORBIDDEN',403);
  if(stableJson(await read())!==stableJson(grants))fail('FORBIDDEN',403);
  return {actor:{id:actorId,label:actorId},resources,writesEnabled:false};
 }
 async items(actorId:string,input:CmsFilters&{resource:string;page:number;perPage:number}):Promise<ContentPage>{
  const query=pageInput(input),grant=await this.allowed(actorId,query.resource),state=statusWhere(query.status,grant.fullRead),offset=(query.page-1)*query.perPage;
  const where=`c.category=$1 AND (${state.sql.replaceAll('publication_status','c.publication_status').replaceAll('published_at','c.published_at')}) AND ($${state.values.length+2}='' OR COALESCE(d.title,c.title) ILIKE '%' || $${state.values.length+2} || '%' OR c.summary ILIKE '%' || $${state.values.length+2} || '%')`;
  const countValues=[query.category,...state.values,query.q];let totalRows:Record<string,unknown>[];
  const joins=`FROM weact_cms.cms_legacy_content_catalog c LEFT JOIN weact_cms.cms_owned_drafts d ON d.id=c.content_id AND d.source='legacy'`;
  try{totalRows=(await this.pool.query(`SELECT count(*)::text AS total ${joins} WHERE ${where}`,countValues)).rows;}catch{fail('SOURCE_UNAVAILABLE',503);}
  if(totalRows.length!==1)fail('SOURCE_UNAVAILABLE',503);const total=count(totalRows[0]!.total);
  let rows:Record<string,unknown>[];const values=[...countValues,query.perPage,offset],sizeParam=values.length-1,offsetParam=values.length;
  try{rows=(await this.pool.query(`SELECT ${selection('c')},d.source AS edit_source,d.version AS edit_version,d.title AS edit_title,d.body AS edit_body,d.author_id AS edit_author_id,
      d.legacy_source_id::text AS edit_source_id,d.legacy_source_post_id,d.legacy_source_url,d.legacy_media_references,d.legacy_projection_sha256,
      to_char(d.updated_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS"Z"') AS edit_updated_at ${joins} WHERE ${where} ORDER BY ${sortSql(query.sort)} LIMIT $${sizeParam} OFFSET $${offsetParam}`,values)).rows;}catch{fail('SOURCE_UNAVAILABLE',503);}
  if(rows.length>query.perPage||rows.length!==Math.min(query.perPage,Math.max(0,total-offset)))fail('SOURCE_UNAVAILABLE',503);
  const items=rows.map(row=>{
   const value=fullRecord(row,query.category),hasDraft=row.edit_source!==null&&row.edit_source!==undefined;
   if(hasDraft&&(row.edit_source!=='legacy'||row.edit_source_id!==value.publicId||row.legacy_source_url!==value.sourceUrl
    ||(row.legacy_source_post_id===null?null:Number(row.legacy_source_post_id))!==value.sourcePostId
    ||stableJson(row.legacy_media_references)!==stableJson(value.mediaReferences)||row.legacy_projection_sha256!==legacyContentProjectionDigest(value)))fail('SOURCE_UNAVAILABLE',503);
   if(!hasDraft)return summary(value,String(row.projection_sha256),query.resource,grant.edit===true);
   const generation=count(row.edit_version),title=String(row.edit_title),body=String(row.edit_body),result=summary(value,legacyCmsEditVersion(value,generation,title,body),query.resource,grant.edit===true);
   return {...result,title,modifiedAt:timestamp(typeof row.edit_updated_at==='string'?row.edit_updated_at:value.modifiedAt)};
  });
  await this.current(actorId,query.resource,grant);
  return {items,total,page:query.page,perPage:query.perPage,hasMore:offset+items.length<total};
 }
 async detail(actorId:string,resourceValue:string,id:string):Promise<EditorDocument>{
  const resourceId=grantResource(resourceValue),recordCategory=category(resourceId),grant=await this.allowed(actorId,resourceId);
  if(typeof id!=='string'||!id.startsWith('legacy:')||!UUID.test(id.slice(7)))fail('INVALID_REQUEST',400);
  const publicId=id.slice(7),restricted=`publication_status='published' AND (published_at IS NULL OR published_at<=statement_timestamp())`;
  let rows:Record<string,unknown>[];
  try{rows=(await this.pool.query(`SELECT ${selection('c')},d.source AS edit_source,d.version AS edit_version,d.title AS edit_title,d.body AS edit_body,
      d.author_id AS edit_author_id,d.legacy_source_id::text AS edit_source_id,d.legacy_source_post_id,d.legacy_source_url,
      d.legacy_media_references,d.legacy_projection_sha256,p.status AS publication_override_status,
      to_char(d.updated_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS"Z"') AS edit_updated_at
    FROM weact_cms.cms_legacy_content_catalog c
    LEFT JOIN weact_cms.cms_owned_drafts d ON d.id=c.content_id AND d.source='legacy'
    LEFT JOIN weact_cms.cms_owned_publications p ON p.content_id=c.content_id
    WHERE c.content_id=$1::uuid AND c.category=$2 AND ${grant.fullRead?'TRUE':restricted}`,[publicId,recordCategory])).rows;}catch{fail('SOURCE_UNAVAILABLE',503);}
  if(rows.length===0)fail('NOT_FOUND',404);if(rows.length!==1)fail('SOURCE_UNAVAILABLE',503);
  const value=fullRecord(rows[0]!,recordCategory);if(value.publicId!==publicId)fail('SOURCE_UNAVAILABLE',503);
  const row=rows[0]!,hasDraft=row.edit_source!==null&&row.edit_source!==undefined;
  if(row.publication_override_status!==null&&row.publication_override_status!==undefined&&!['published','revoked'].includes(String(row.publication_override_status)))fail('SOURCE_UNAVAILABLE',503);
  if(hasDraft&&(row.edit_source!=='legacy'||row.edit_source_id!==publicId||row.legacy_source_url!==value.sourceUrl
    ||(row.legacy_source_post_id===null?null:Number(row.legacy_source_post_id))!==value.sourcePostId
    ||stableJson(row.legacy_media_references)!==stableJson(value.mediaReferences)||row.legacy_projection_sha256!==legacyContentProjectionDigest(value)))fail('SOURCE_UNAVAILABLE',503);
  const title=hasDraft?row.edit_title as string:value.title,html=hasDraft?row.edit_body as string:value.bodyHtml;
  const generation=hasDraft?count(row.edit_version):0,version=legacyCmsEditVersion(value,generation,title,html);
  let prepared:{html:string;compatibility:{editable:boolean;warnings:string[]}};
  try{prepared=prepareForEditor(html,{resource:resourceId,id});}catch{fail('SOURCE_UNAVAILABLE',503);}
  const summaryValue=summary(value,version,resourceId,grant.edit===true&&prepared.compatibility.editable);
  const hasPublicationOverride=row.publication_override_status!==null&&row.publication_override_status!==undefined;
  await this.current(actorId,resourceId,grant);
  return {...summaryValue,title:hasDraft?title:summaryValue.title,modifiedAt:hasDraft&&typeof row.edit_updated_at==='string'?row.edit_updated_at:summaryValue.modifiedAt,
    html:prepared.html,compatibility:prepared.compatibility,editingScope:'save-only',legacyDraftSaved:hasDraft,legacySourceUrl:value.sourceUrl,legacyMediaReferences:value.mediaReferences,
    lifecycle:{publish:grant.edit===true&&grant.publish===true&&!hasPublicationOverride,unpublish:false}};
 }
}
