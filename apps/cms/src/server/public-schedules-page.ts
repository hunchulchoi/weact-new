import 'server-only';
import {cache} from 'react';
import type {PublicSchedule,PublicSchedulesPage} from '@/contracts/public-schedules';
import {scheduleRecordValue} from './schedule-value';
import {cmsPostgresRuntime} from './cms-postgres-runtime';

export type PublicSchedulesResult={kind:'ready';page:PublicSchedulesPage}|{kind:'unavailable'};
const SQL=`SELECT id::text AS id,version,title,description,
 CASE WHEN starts_at IS NULL THEN NULL ELSE to_char(starts_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS"Z"') END AS starts_at,
 CASE WHEN ends_at IS NULL THEN NULL ELSE to_char(ends_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS"Z"') END AS ends_at,
 location,details_url,publication,
 to_char(updated_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS"Z"') AS updated_at
 FROM weact_cms.cms_owned_schedules
 WHERE publication = 'enabled' AND starts_at IS NOT NULL
 AND (ends_at IS NULL OR ends_at > statement_timestamp())
 ORDER BY starts_at ASC, id LIMIT 101`;

function shape(row:Record<string,unknown>):PublicSchedule{
 const value=scheduleRecordValue({id:row.id,version:Number(row.version),title:row.title,description:row.description,startsAt:row.starts_at,endsAt:row.ends_at,location:row.location,detailsUrl:row.details_url,publication:row.publication,updatedAt:row.updated_at});
 if(value.publication!=='enabled'||value.startsAt===null||value.endsAt===null)return invalid();
 return {id:value.id,title:value.title,description:value.description,startsAt:value.startsAt,endsAt:value.endsAt,location:value.location,detailsUrl:value.detailsUrl,updatedAt:value.updatedAt};
}
function invalid():never{throw new Error('Invalid public schedule source');}

/** Public view exposes only enabled schedules that have not ended, capped to 100 rows. */
export const loadPublicSchedules=cache(async():Promise<PublicSchedulesResult>=>{
 try{
  const result=await cmsPostgresRuntime().pool.query(SQL);
  if(!result||!Array.isArray(result.rows)||result.rowCount!==result.rows.length||result.rows.length>100)return {kind:'unavailable'};
  const items=result.rows.map(row=>shape(row as Record<string,unknown>));
  if(new Set(items.map(item=>item.id)).size!==items.length)return {kind:'unavailable'};
  return {kind:'ready',page:{items}};
 }catch{return {kind:'unavailable'};}
});
