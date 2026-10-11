import 'server-only';
import {cmsPostgresRuntime} from './cms-postgres-runtime';

const REQUIRED_TABLES=['cms_owned_identities','cms_owned_sessions','cms_owned_accounts','cms_owned_drafts','cms_owned_draft_revisions','cms_owned_draft_mutation_receipts','cms_owned_publications'] as const;
const SQL=`SELECT current_database() = 'weact' AS dedicated_database,
 ARRAY[
  to_regclass('weact_cms.cms_owned_identities') IS NOT NULL,
  to_regclass('weact_cms.cms_owned_sessions') IS NOT NULL,
  to_regclass('weact_cms.cms_owned_accounts') IS NOT NULL,
  to_regclass('weact_cms.cms_owned_drafts') IS NOT NULL,
  to_regclass('weact_cms.cms_owned_draft_revisions') IS NOT NULL,
  to_regclass('weact_cms.cms_owned_draft_mutation_receipts') IS NOT NULL,
  to_regclass('weact_cms.cms_owned_publications') IS NOT NULL
 ] AS required_tables`;
/** Remote dedicated Postgres and the full currently-defined core owned-CMS schema; no WP probe. */
export const ownedCmsReadinessRuntime={async probe():Promise<boolean>{
 const client=await cmsPostgresRuntime().pool.connect();let active=false;
 try{
  await client.query('BEGIN READ ONLY');active=true;await client.query("SET LOCAL statement_timeout = '2000ms'");
  const result=await client.query<{dedicated_database:boolean;required_tables:boolean[]}>(SQL);if(result.rowCount!==1||result.rows.length!==1)return false;
  const row=result.rows[0];return row?.dedicated_database===true&&Array.isArray(row.required_tables)&&row.required_tables.length===REQUIRED_TABLES.length&&row.required_tables.every((value:unknown)=>value===true);
 }finally{
  if(active){try{await client.query('ROLLBACK');}catch{/* A health probe has no write to preserve. */}}
  client.release();
 }
}};
