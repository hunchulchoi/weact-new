import 'server-only';
import type {CmsConfig} from './config';
import {cmsPostgresRuntime} from './cms-postgres-runtime';
import {NextPublicSearchSource} from './next-public-search-source';

/** Public search is exclusively Next-owned PostgreSQL + direct Nori. */
export function publicSearchSource(_config?:CmsConfig){
 return new NextPublicSearchSource(cmsPostgresRuntime().pool as unknown as import('./next-public-search-source').NextPublicSearchPool,fetch,process.env.WEACT_CMS_NORI_ENDPOINT);
}
