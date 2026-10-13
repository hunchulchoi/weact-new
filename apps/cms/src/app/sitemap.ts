import type {MetadataRoute} from 'next';
import {cmsPostgresRuntime} from '@/server/cms-postgres-runtime';
import {publicSiteOrigin} from '@/server/public-site-origin';
export const dynamic='force-dynamic';
export default async function sitemap():Promise<MetadataRoute.Sitemap>{
 const origin=publicSiteOrigin(),pool=cmsPostgresRuntime().pool;
 const result=await pool.query(`SELECT '/public/animals/'||public_id::text AS path,modified_at FROM weact_cms.cms_legacy_public_animals WHERE publication_status='published'
 UNION ALL SELECT '/public/content/'||content_id::text,modified_at FROM weact_cms.cms_owned_publications WHERE status='published' AND (published_at IS NULL OR published_at<=statement_timestamp())
 UNION ALL SELECT '/public/content/'||c.content_id::text,c.modified_at FROM weact_cms.cms_legacy_content_catalog c WHERE publication_status='published' AND (published_at IS NULL OR published_at<=statement_timestamp()) AND NOT EXISTS (SELECT 1 FROM weact_cms.cms_owned_publications p WHERE p.content_id=c.content_id)`);
 return [{url:origin+'/'},{url:origin+'/public/animals'},{url:origin+'/public/stories'},...(['about','volunteer','donate'] as const).map(page=>({url:origin+'/public/pages/'+page})),...result.rows.map(row=>({url:origin+String(row.path),lastModified:new Date(row.modified_at as string)}))];
}
