import 'server-only';
import type {PublicRichContentReceipt} from '../contracts/public-rich-content';
import {publicRichContentId,publicRichContentValue} from '../server/public-rich-content-value';
import {PublicContentSourceError} from '../server/public-content-source';

export type OwnedPublicContentSqlResult<Row extends Record<string,unknown>=Record<string,unknown>>={rows:Row[];rowCount:number|null};
export interface OwnedPublicContentSqlPool{
 query<Row extends Record<string,unknown>=Record<string,unknown>>(sql:string,values?:readonly unknown[]):Promise<OwnedPublicContentSqlResult<Row>>;
}

const SOURCE_FAILURE=()=>new PublicContentSourceError('SOURCE_UNAVAILABLE',503);
const RESOURCE_CATEGORY:Record<string,PublicRichContentReceipt['category']>={
 'stories.rescue':'rescue','stories.animal_updates':'animal_updates','stories.press':'press','stories.notice':'notice','stories.report':'report',
};
function invalid():never{throw SOURCE_FAILURE();}
function integer(value:unknown):number{
 const parsed=typeof value==='number'?value:typeof value==='string'&&/^(?:0|[1-9][0-9]*)$/.test(value)?Number(value):NaN;
 if(!Number.isSafeInteger(parsed)||parsed<0||parsed>10000)return invalid();return parsed;
}
function timestamp(value:unknown):string|null{
 if(value===null)return null;
 if(typeof value==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(value)&&Number.isFinite(Date.parse(value))&&new Date(value).toISOString().replace('.000Z','Z')===value)return value;
 if(value instanceof Date&&Number.isFinite(value.getTime()))return value.toISOString().replace(/\.\d{3}Z$/,'Z');
 return invalid();
}
function documentValue(value:unknown):unknown{
 if(typeof value!=='string')return value;
 try{return JSON.parse(value) as unknown;}catch{return invalid();}
}

/** Read-only native source for new Next-owned UUID publications. It never resolves legacy IDs. */
export class PostgresOwnedPublicContentReader{
 constructor(private readonly pool:OwnedPublicContentSqlPool){}
 async detail(id:string):Promise<PublicRichContentReceipt|null>{
  if(!publicRichContentId(id))throw new PublicContentSourceError('INVALID_REQUEST',400);
  let rows:Record<string,unknown>[];
  try{
   const result=await this.pool.query(`SELECT content_id AS public_id, resource, version, title, summary, document,
    omitted_media, omitted_links,
    to_char(published_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS"Z"') AS published_at,
    to_char(modified_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS"Z"') AS modified_at,
    status
    FROM weact_cms.cms_owned_publications
    WHERE content_id = $1::uuid AND status = 'published'
      AND (published_at IS NULL OR published_at <= statement_timestamp())`,[id]);
   rows=result.rows;
  }catch{throw SOURCE_FAILURE();}
  if(rows.length===0)return null;
  if(rows.length!==1)return invalid();
  const row=rows[0]!;
  if(row.status!=='published'||typeof row.resource!=='string'||!Object.hasOwn(RESOURCE_CATEGORY,row.resource))return invalid();
  const category=RESOURCE_CATEGORY[row.resource]!;
  const publishedAt=timestamp(row.published_at),modifiedAt=timestamp(row.modified_at);
  if(modifiedAt===null)return invalid();
  const mapped={publicId:row.public_id,kind:category==='notice'||category==='report'?category:'story',category,
   version:row.version,title:row.title,summary:row.summary,document:documentValue(row.document),
   omittedMedia:integer(row.omitted_media),omittedLinks:integer(row.omitted_links),publishedAt,modifiedAt,publication:'published'};
  try{return publicRichContentValue(mapped,id);}catch{throw SOURCE_FAILURE();}
 }
}
