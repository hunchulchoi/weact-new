import 'server-only';
import {cmsPostgresRuntime} from './cms-postgres-runtime';
import {NextPublicSearchSource} from './next-public-search-source';
import {OpenSearchPublicSearchSource} from './opensearch-public-search-source';
import {PublicContentSourceError} from './public-content-error';
import type {NextPublicSearchPool} from './next-public-search-source';
type SearchEnvironment=Record<string,string|undefined>;

/** The OpenSearch read path is opt-in; both source modes retain PostgreSQL publication authority. */
export function createPublicSearchSource(pool:NextPublicSearchPool,env:SearchEnvironment,fetcher:typeof fetch=fetch){
 const enabled=env.WEACT_CMS_SEARCH_READ_ENABLED;
 if(enabled===undefined||enabled==='false')return new NextPublicSearchSource(pool,fetcher,env.WEACT_CMS_NORI_ENDPOINT);
 if(enabled!=='true')throw new PublicContentSourceError('SOURCE_UNAVAILABLE',503);
 const endpoint=env.WEACT_CMS_SEARCH_READ_ENDPOINT,index=env.WEACT_CMS_SEARCH_READ_INDEX;
 if(!endpoint||!index)throw new PublicContentSourceError('SOURCE_UNAVAILABLE',503);
 return new OpenSearchPublicSearchSource(pool,fetcher,endpoint,index);
}
export function publicSearchSource(){
 const pool=cmsPostgresRuntime().pool as unknown as NextPublicSearchPool;
 return createPublicSearchSource(pool,process.env,fetch);
}
