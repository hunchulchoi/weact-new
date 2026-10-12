import {cmsNativeGridParams,cmsNativeGridQuery,type CmsNativeGridQuery} from '@/lib/cms-native-grid-query';
import 'server-only';
import {OWNED_DRAFT_RESOURCES,type OwnedCmsDraftList,type OwnedCmsDraftListItem,type OwnedDraftResource} from '../contracts/owned-cms-draft';
import type {SessionSqlClient} from './postgres-session-repository';

const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
export class OwnedDraftListStorageError extends Error{
 constructor(){super('Owned draft list is unavailable');this.name='OwnedDraftListStorageError';}
}
function unavailable():never{throw new OwnedDraftListStorageError();}
function versionOf(value:unknown):number{
 const number=typeof value==='number'?value:typeof value==='string'&&/^[1-9][0-9]*$/.test(value)?Number(value):NaN;
 if(!Number.isSafeInteger(number)||number<1)unavailable();return number;
}
function item(value:unknown):OwnedCmsDraftListItem{
 if(!value||typeof value!=='object'||Array.isArray(value)||Object.getPrototypeOf(value)!==Object.prototype||Reflect.ownKeys(value).length!==6) return unavailable();
 const row=value as Record<string,unknown>,resource=row.resource,version=versionOf(row.version);
 if(typeof row.id!=='string'||!UUID.test(row.id)||typeof resource!=='string'||!OWNED_DRAFT_RESOURCES.includes(resource as OwnedDraftResource)||
  typeof row.title!=='string'||!row.title.isWellFormed()||!row.title.trim()||[...row.title].length>300||Buffer.byteLength(row.title,'utf8')>1200||
  typeof row.updated_at!=='string'||!/^(?!0000)\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(row.updated_at)||!Number.isFinite(Date.parse(row.updated_at))||new Date(row.updated_at).toISOString().replace('.000Z','Z')!==row.updated_at||
  !['draft','published','revoked','scheduled'].includes(row.status as string))return unavailable();
 return {id:row.id,resource:resource as OwnedDraftResource,version,title:row.title,updatedAt:row.updated_at,status:row.status as OwnedCmsDraftListItem['status']};
}
function actor(value:unknown):string{
 if(typeof value!=='string'||!value||!value.isWellFormed()||[...value].length>128||Buffer.byteLength(value,'utf8')>512||/[\u0000-\u001f\u007f]/.test(value))return unavailable();return value;
}

/** Lists only bounded draft metadata for one exact Next-session actor; body/revision columns are never selected. */
export class PostgresOwnedDraftListReader{
 constructor(private readonly client:SessionSqlClient){}
 async listOwned(actorId:string,limit:number,query?:CmsNativeGridQuery):Promise<OwnedCmsDraftList>{
  try{
   const owner=actor(actorId);if(!Number.isSafeInteger(limit)||limit<1||limit>50)return unavailable();
   const parsed=query?cmsNativeGridQuery(cmsNativeGridParams(query)):null;
   if(parsed&&parsed.resource!=='story_drafts')return unavailable();
   const statusSql="CASE WHEN p.content_id IS NULL THEN 'draft' WHEN p.status = 'revoked' THEN 'revoked' WHEN p.published_at > statement_timestamp() THEN 'scheduled' ELSE 'published' END";
   const order=parsed?({title_asc:'d.title ASC,d.id DESC',title_desc:'d.title DESC,d.id DESC',updated_asc:'d.updated_at ASC,d.id DESC',updated_desc:'d.updated_at DESC,d.id DESC'} as Record<string,string>)[parsed.sort]:'d.updated_at DESC, d.id DESC';
   if(!order)return unavailable();
   const extra=parsed?` AND ($3 = '' OR d.title ILIKE $4 ESCAPE E'\\\\') AND ($5 = 'all' OR (${statusSql}) = $5)`:'';
   const values:unknown[]=[owner,limit+1];if(parsed)values.push(parsed.q,'%'+parsed.q.replace(/[\\%_]/g,'\\$&')+'%',parsed.status);
   const result=await this.client.query(`SELECT d.id,d.resource,d.version::float8 AS version,d.title,
    to_char(d.updated_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS"Z"') AS updated_at,
    CASE WHEN p.content_id IS NULL THEN 'draft'
      WHEN p.status = 'revoked' THEN 'revoked'
      WHEN p.published_at > statement_timestamp() THEN 'scheduled'
      ELSE 'published' END AS status
    FROM weact_cms.cms_owned_drafts d
    LEFT JOIN weact_cms.cms_owned_publications p ON p.content_id = d.id AND p.status = 'published'
      AND (p.published_at IS NULL OR p.published_at <= statement_timestamp())
    WHERE d.author_id = $1 COLLATE "C" AND d.source = 'next' AND d.status = 'draft'
    ${extra} ORDER BY ${order} LIMIT $2`,values);
   if(!Array.isArray(result.rows)||result.rows.length>limit+1||(result.rowCount!==null&&result.rowCount!==result.rows.length))return unavailable();
   const rows=result.rows.map(item),hasMore=rows.length>limit;
   return {items:rows.slice(0,limit),hasMore};
  }catch{unavailable();}
 }
 async listGrid(actorId:string,query:CmsNativeGridQuery){
  try{
   const owner=actor(actorId),parsed=cmsNativeGridQuery(cmsNativeGridParams(query));if(parsed.resource!=='story_drafts')return unavailable();
   const perPage=parsed.perPage??20,page=parsed.page??1,offset=(page-1)*perPage;
   const order=({title_asc:'title ASC,id DESC',title_desc:'title DESC,id DESC',updated_asc:'sort_updated_at ASC,id DESC',updated_desc:'sort_updated_at DESC,id DESC'} as Record<string,string>)[parsed.sort];if(!order)return unavailable();
   const result=await this.client.query(`WITH owned AS MATERIALIZED (
     SELECT d.id,d.resource,d.version,d.title,d.updated_at AS sort_updated_at,
       to_char(d.updated_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS"Z"') AS updated_at,
       CASE WHEN p.content_id IS NULL THEN 'draft' WHEN p.status='revoked' THEN 'revoked'
         WHEN p.published_at>statement_timestamp() THEN 'scheduled' ELSE 'published' END AS status
     FROM weact_cms.cms_owned_drafts d
     LEFT JOIN weact_cms.cms_owned_publications p ON p.content_id=d.id
     WHERE d.author_id=$1 COLLATE "C" AND d.source='next' AND d.status='draft'
   ), filtered AS MATERIALIZED (
     SELECT * FROM owned WHERE ($3='' OR title ILIKE $4 ESCAPE E'\\\\') AND ($5='all' OR status=$5)
   ), page_rows AS (
     SELECT * FROM filtered ORDER BY ${order} LIMIT $2 OFFSET $6
   ) SELECT (SELECT count(*)::int FROM filtered) AS total,
     COALESCE((SELECT jsonb_agg(jsonb_build_object('id',id,'resource',resource,'version',version,'title',title,'updated_at',updated_at,'status',status) ORDER BY ${order}) FROM page_rows),'[]'::jsonb) AS items`,[owner,perPage,parsed.q,'%'+parsed.q.replace(/[\\%_]/g,'\\$&')+'%',parsed.status,offset]);
   if(result.rows.length!==1)return unavailable();const row=result.rows[0]!,total=Number(row.total);
   if(!Number.isSafeInteger(total)||total<0||!Array.isArray(row.items)||row.items.length!==Math.min(perPage,Math.max(0,total-offset)))return unavailable();
   const items=row.items.map(item);return {items,total,page,perPage,hasMore:offset+items.length<total};
  }catch{return unavailable();}
 }

}
