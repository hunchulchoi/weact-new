import 'server-only';
import type {ScheduleSaveInput} from '../contracts/schedules';
import type {OwnedScheduleRepository} from '../application/owned-cms-schedule-service';

export interface OwnedScheduleSqlClient{query(sql:string,values?:readonly unknown[]):Promise<{rows:Record<string,unknown>[];rowCount:number|null}>;release():void}
export interface OwnedScheduleSqlPool{connect():Promise<OwnedScheduleSqlClient>}
export class CmsScheduleRepositoryError extends Error{
 constructor(public readonly code:'CONFLICT'|'SOURCE_UNAVAILABLE'){super('CMS schedule storage operation failed');this.name='CmsScheduleRepositoryError';}
}
const SELECT=`id::text AS id,version,title,description,
 CASE WHEN starts_at IS NULL THEN NULL ELSE to_char(starts_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS"Z"') END AS starts_at,
 CASE WHEN ends_at IS NULL THEN NULL ELSE to_char(ends_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS"Z"') END AS ends_at,
 location,details_url,publication,
 to_char(updated_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS"Z"') AS updated_at`;
function shape(row:Record<string,unknown>){return {id:row.id,version:Number(row.version),title:row.title,description:row.description,startsAt:row.starts_at,endsAt:row.ends_at,location:row.location,detailsUrl:row.details_url,publication:row.publication,updatedAt:row.updated_at};}
function values(input:ScheduleSaveInput){return [input.id??input.mutationId,input.title,input.description,input.startsAt,input.endsAt,input.location,input.detailsUrl,input.publication] as const;}
function same(row:Record<string,unknown>,input:ScheduleSaveInput){return row.title===input.title&&row.description===input.description&&row.starts_at===input.startsAt&&row.ends_at===input.endsAt&&row.location===input.location&&row.details_url===input.detailsUrl&&row.publication===input.publication;}
function fail(code:'CONFLICT'|'SOURCE_UNAVAILABLE'):never{throw new CmsScheduleRepositoryError(code);}
function validRows(result:unknown,maximum:number){if(!result||typeof result!=='object'||!Array.isArray((result as {rows?:unknown}).rows)||!Number.isInteger((result as {rowCount?:unknown}).rowCount)||(result as {rowCount:number}).rowCount!==(result as {rows:unknown[]}).rows.length||(result as {rows:unknown[]}).rows.length>maximum)fail('SOURCE_UNAVAILABLE');return (result as {rows:Record<string,unknown>[]}).rows;}

/** Standalone PostgreSQL schedule catalog with optimistic writes and bounded reads. */
export class PostgresOwnedScheduleRepository implements OwnedScheduleRepository{
 constructor(private readonly pool:OwnedScheduleSqlPool){}
 async list(){
  const client=await this.pool.connect();let active=false;
  try{await client.query('BEGIN READ ONLY');active=true;await client.query("SET LOCAL statement_timeout = '2000ms'");const result=await client.query(`SELECT ${SELECT} FROM weact_cms.cms_owned_schedules ORDER BY starts_at ASC NULLS LAST,id LIMIT 101`);const rows=validRows(result,101);if(rows.length>100)fail('SOURCE_UNAVAILABLE');await client.query('COMMIT');active=false;return rows.map(shape);}
  catch(error){if(active){try{await client.query('ROLLBACK');}catch{/* Preserve source failure. */}}if(error instanceof CmsScheduleRepositoryError)throw error;fail('SOURCE_UNAVAILABLE');}finally{client.release();}
 }
 async save(actorId:string,input:ScheduleSaveInput,updatedAt:string){
  const client=await this.pool.connect();let active=false;
  try{
   await client.query('BEGIN');active=true;await client.query("SET LOCAL statement_timeout = '2000ms'");
   const [id,title,description,startsAt,endsAt,location,detailsUrl,publication]=values(input);
   if(input.id===null){
    const inserted=validRows(await client.query(`INSERT INTO weact_cms.cms_owned_schedules(id,version,title,description,starts_at,ends_at,location,details_url,publication,author_id,updated_by,created_at,updated_at) VALUES($1,1,$2,$3,$4::timestamptz,$5::timestamptz,$6,$7,$8,$9,$9,$10::timestamptz,$10::timestamptz) ON CONFLICT(id) DO NOTHING RETURNING ${SELECT}`,[id,title,description,startsAt,endsAt,location,detailsUrl,publication,actorId,updatedAt]),1);
    if(inserted.length===1){await client.query('COMMIT');active=false;return shape(inserted[0]!);}
    const existing=validRows(await client.query(`SELECT ${SELECT} FROM weact_cms.cms_owned_schedules WHERE id=$1 FOR UPDATE`,[id]),1);
    if(existing.length!==1||!same(existing[0]!,input)||Number(existing[0]!.version)!==1)fail('CONFLICT');
    await client.query('COMMIT');active=false;return shape(existing[0]!);
   }
   const changed=validRows(await client.query(`UPDATE weact_cms.cms_owned_schedules SET version=version+1,title=$3,description=$4,starts_at=$5::timestamptz,ends_at=$6::timestamptz,location=$7,details_url=$8,publication=$9,updated_at=$10::timestamptz,updated_by=$11 WHERE id=$1 AND version=$2 RETURNING ${SELECT}`,[input.id,input.version,title,description,startsAt,endsAt,location,detailsUrl,publication,updatedAt,actorId]),1);
   if(changed.length===1){await client.query('COMMIT');active=false;return shape(changed[0]!);}
   const current=validRows(await client.query(`SELECT ${SELECT} FROM weact_cms.cms_owned_schedules WHERE id=$1 FOR UPDATE`,[input.id]),1);
   if(current.length!==1)fail('CONFLICT');const row=current[0]!;
   if(Number(row.version)!==(input.version!+1)||!same(row,input))fail('CONFLICT');
   await client.query('COMMIT');active=false;return shape(row);
  }catch(error){if(active){try{await client.query('ROLLBACK');}catch{/* Preserve the storage error. */}}if(error instanceof CmsScheduleRepositoryError)throw error;fail('SOURCE_UNAVAILABLE');}finally{client.release();}
 }
}
