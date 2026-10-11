import 'server-only';
import {cmsPostgresRuntime} from './cms-postgres-runtime';
import {NextPublicSearchSource} from './next-public-search-source';

/** Public search is exclusively Next-owned PostgreSQL + direct Nori. */
export function publicSearchSource(){
 return new NextPublicSearchSource(cmsPostgresRuntime().pool as unknown as import('./next-public-search-source').NextPublicSearchPool,fetch,process.env.WEACT_CMS_NORI_ENDPOINT);
}
