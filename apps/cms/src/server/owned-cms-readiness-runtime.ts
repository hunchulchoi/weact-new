import 'server-only';
import {cmsPostgresRuntime} from './cms-postgres-runtime';

export const REQUIRED_OWNED_CMS_SCHEMA_TABLES=[
 'cms_owned_identities','cms_owned_sessions','cms_owned_accounts','cms_owned_client_management_revisions',
 'cms_owned_drafts','cms_owned_draft_revisions','cms_owned_draft_mutation_receipts','cms_owned_publications',
 'cms_owned_media_assets','cms_owned_media_variants','cms_owned_media_mutation_receipts',
 'cms_owned_animals','cms_owned_animal_state_events','cms_owned_animal_mutation_receipts',
 'cms_owned_popups','cms_owned_schedules','cms_owned_board_layouts',
 'cms_public_search_index_outbox',
 'cms_legacy_content_catalog','cms_legacy_public_pages','cms_legacy_public_animals',
 'cms_legacy_public_animal_media','cms_legacy_public_content_media',
] as const;
const TABLE_CHECKS=REQUIRED_OWNED_CMS_SCHEMA_TABLES.map(table=>`to_regclass('weact_cms.${table}') IS NOT NULL`).join(',\n  ');
const SQL=`SELECT current_database() = 'weact' AS dedicated_database,
 ARRAY[${TABLE_CHECKS}] AS required_tables`;
/** Remote dedicated Postgres and every table in the current application migrations; no WP probe. */
export const ownedCmsReadinessRuntime={async probe():Promise<boolean>{
 const client=await cmsPostgresRuntime().pool.connect();let active=false;
 try{
  await client.query('BEGIN READ ONLY');active=true;await client.query("SET LOCAL statement_timeout = '2000ms'");
  const result=await client.query<{dedicated_database:boolean;required_tables:boolean[]}>(SQL);if(result.rowCount!==1||result.rows.length!==1)return false;
  const row=result.rows[0];return row?.dedicated_database===true&&Array.isArray(row.required_tables)&&row.required_tables.length===REQUIRED_OWNED_CMS_SCHEMA_TABLES.length&&row.required_tables.every((value:unknown)=>value===true);
 }finally{
  if(active){try{await client.query('ROLLBACK');}catch{/* A health probe has no write to preserve. */}}
  client.release();
 }
}};
