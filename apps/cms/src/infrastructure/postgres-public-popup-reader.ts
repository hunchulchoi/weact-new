import 'server-only';
import {popupFields,popupId} from '../server/popup-input';
import type {PopupFields} from '../contracts/popups';

export type PublicPopup=Pick<PopupFields,'title'|'message'|'bodyHtml'|'startsAt'|'endsAt'|'buttonLabel'|'buttonUrl'>&{id:string;imageUrl?:string|null};
type QueryResult={rows:Record<string,unknown>[];rowCount:number|null};
export interface PublicPopupSqlPool{query(sql:string,values?:readonly unknown[]):Promise<QueryResult>}
const unavailable=()=>new Error('Public popup source unavailable');
function timestamp(value:unknown):string|null{
 if(value===null)return null;
 if(typeof value==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(value)&&Number.isFinite(Date.parse(value))&&new Date(value).toISOString().replace('.000Z','Z')===value)return value;
 if(value instanceof Date&&Number.isFinite(value.getTime()))return value.toISOString().replace(/\.\d{3}Z$/,'Z');
 throw unavailable();
}
function shape(row:Record<string,unknown>):PublicPopup{
 if(!popupId(row.id))throw unavailable();
 const fields=popupFields({title:row.title,message:row.message,...(typeof row.body_html==='string'?{bodyHtml:row.body_html}:{}),startsAt:timestamp(row.starts_at),endsAt:timestamp(row.ends_at),buttonLabel:row.button_label,buttonUrl:row.button_url,publication:'enabled'});
 const {title,message,startsAt,endsAt,buttonLabel,buttonUrl}=fields;
 return {id:row.id,title,message,startsAt,endsAt,buttonLabel,buttonUrl,...(fields.bodyHtml?{bodyHtml:fields.bodyHtml.replaceAll('/api/cms/popup-media/','/public/popup-photos/')}: {})};
}
/** Read only current public popups. Copy and destinations are revalidated at the trust boundary. */
export class PostgresPublicPopupReader{
 constructor(private readonly pool:PublicPopupSqlPool){}
 async active():Promise<PublicPopup[]>{
  let result:QueryResult;
  try{result=await this.pool.query(`SELECT id::text AS id, title, message, body_html,
   to_char(starts_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS"Z"') AS starts_at,
   to_char(ends_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS"Z"') AS ends_at,
   button_label, button_url
   FROM weact_cms.cms_owned_popups
   WHERE publication = 'enabled'
    AND starts_at <= statement_timestamp()
    AND ends_at > statement_timestamp()
   ORDER BY starts_at DESC, id
   LIMIT 10`);}catch{throw unavailable();}
  if(!result||!Array.isArray(result.rows)||result.rowCount!==result.rows.length||result.rows.length>10)throw unavailable();
  try{return result.rows.map(shape);}catch{throw unavailable();}
 }
}
