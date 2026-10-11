// @vitest-environment node
import {afterEach,beforeEach,expect,it,vi} from 'vitest';
import {publicSearchSource} from '@/server/public-search-runtime';

const h=vi.hoisted(()=>({pool:{query:vi.fn()},constructed:vi.fn()}));
vi.mock('@/server/cms-postgres-runtime',()=>({cmsPostgresRuntime:()=>({pool:h.pool})}));
vi.mock('@/server/next-public-search-source',()=>({NextPublicSearchSource:class{constructor(pool:unknown,fetcher:unknown){h.constructed(pool,fetcher);}}}));
beforeEach(()=>{vi.stubEnv('WEACT_API_BASE_URL','');});
afterEach(()=>{vi.unstubAllEnvs();vi.restoreAllMocks();});

it('uses the Next PostgreSQL and direct Nori source without a WordPress origin',()=>{
 const source=publicSearchSource();expect(source).toBeInstanceOf(Object);expect(h.constructed).toHaveBeenCalledOnce();expect(h.constructed.mock.calls[0]![0]).toBe(h.pool);expect(h.constructed.mock.calls[0]![1]).toBe(fetch);
});
it('continues to select PostgreSQL even if a stale WordPress backend flag is present',()=>{
 vi.stubEnv('WEACT_CMS_SEARCH_BACKEND','wordpress');const source=publicSearchSource();expect(source).toBeInstanceOf(Object);expect(h.constructed).toHaveBeenCalledOnce();
});
