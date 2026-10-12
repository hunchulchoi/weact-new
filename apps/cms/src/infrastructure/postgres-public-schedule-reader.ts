import 'server-only';
import type {OwnedScheduleSqlClient,OwnedScheduleSqlPool} from './postgres-owned-schedule-repository';
import type {PublicSchedule} from '@/contracts/public-schedules';

export type PublicScheduleSqlClient=OwnedScheduleSqlClient;
export class PublicScheduleSourceError extends Error {constructor(){super('Public schedule source unavailable');this.name='PublicScheduleSourceError';}}
const fail=():never=>{throw new PublicScheduleSourceError();};
function validRow(row:Record<string,unknown>):PublicSchedule{
 const keys=['id','title','description','starts_at','ends_at','location','details_url','publication'];
 if(Object.keys(row).length!==keys.length||Object.keys(row).some(key=>!keys.includes(key))||typeof row.id!=='string'||!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(row.id)||typeof row.title!=='string'||typeof row.description!=='string'||row.title.length<1||row.title.length>200||row.description.length>5000||row.publication!=='enabled')return fail();
 const date=(value:unknown)=>value===null?null:typeof value==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(value)&&Number.isFinite(Date.parse(value))?value:fail();
 const startsAt=date(row.starts_at),endsAt=date(row.ends_at),optional=(value:unknown,max:number)=>value===null?null:typeof value==='string'&&value.length<=max&&value.trim().length>0?value:fail();
 const location=optional(row.location,300),detailsUrl=optional(row.details_url,2048);
 if(startsAt&&endsAt&&Date.parse(endsAt)<=Date.parse(startsAt))return fail();
 if(detailsUrl){try{const url=new URL(detailsUrl);if(url.protocol!=='https:')return fail();}catch{return fail();}}
 return {id:row.id,title:row.title,description:row.description,startsAt,endsAt,location,detailsUrl};
}

/** Public projection intentionally excludes draft/stopped events and ended events. */
export class PostgresPublicScheduleReader {
 constructor(private readonly pool:OwnedScheduleSqlPool){}
 async list():Promise<PublicSchedule[]>{
  const client=await this.pool.connect();let active=false;
  try{
   await client.query('BEGIN READ ONLY');active=true;
   await client.query("SET LOCAL statement_timeout = '2000ms'");
   const result=await client.query(`SELECT id::text AS id,title,description,
    CASE WHEN starts_at IS NULL THEN NULL ELSE to_char(starts_at AT TIME ZONE 'UTC','YYYY-MM-DD\"T\"HH24:MI:SS\"Z\"') END AS starts_at,
    CASE WHEN ends_at IS NULL THEN NULL ELSE to_char(ends_at AT TIME ZONE 'UTC','YYYY-MM-DD\"T\"HH24:MI:SS\"Z\"') END AS ends_at,
    location,details_url,publication FROM weact_cms.cms_owned_schedules
    WHERE publication = 'enabled' AND (ends_at IS NULL OR ends_at >= statement_timestamp())
    ORDER BY starts_at ASC NULLS LAST,id LIMIT 101`);
   if(!result||!Array.isArray(result.rows)||!Number.isInteger(result.rowCount)||result.rowCount!==result.rows.length||result.rows.length>100)fail();
   const items=result.rows.map(validRow);if(new Set(items.map(row=>row.id)).size!==items.length)fail();
   await client.query('COMMIT');active=false;return items;
  }catch(error){if(active){try{await client.query('ROLLBACK');}catch{/* Preserve public source failure. */}}if(error instanceof PublicScheduleSourceError)throw error;return fail();}finally{client.release();}
 }
}
