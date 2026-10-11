// @vitest-environment node
import {afterEach,beforeEach,expect,it,vi} from 'vitest';
import {loadConfig} from '@/server/config';
import {publicSearchSource} from '@/server/public-search-runtime';

const h=vi.hoisted(()=>({pool:{query:vi.fn()},constructed:vi.fn()}));
vi.mock('@/server/cms-postgres-runtime',()=>({cmsPostgresRuntime:()=>({pool:h.pool})}));
vi.mock('@/server/next-public-search-source',()=>({NextPublicSearchSource:class{constructor(pool:unknown,fetcher:unknown){h.constructed(pool,fetcher);}}}));
beforeEach(()=>{vi.stubEnv('NODE_ENV','test');vi.stubEnv('WEACT_API_BASE_URL','http://127.0.0.1:18080');vi.stubEnv('WEACT_CMS_WRITE_ENABLED','0');vi.stubEnv('WEACT_CMS_PUBLIC_ORIGIN','http://127.0.0.1:18081');});
afterEach(()=>{vi.unstubAllEnvs();vi.restoreAllMocks();});

it('uses the Next PostgreSQL and direct Nori source regardless of the legacy native setting',()=>{
 vi.stubEnv('WEACT_CMS_SEARCH_BACKEND','native');expect(loadConfig().searchBackend).toBe('native');
 const config=loadConfig(),source=publicSearchSource(config);expect(source).toBeInstanceOf(Object);expect(h.constructed).toHaveBeenCalledOnce();expect(h.constructed.mock.calls[0]![0]).toBe(h.pool);expect(h.constructed.mock.calls[0]![1]).toBe(fetch);
});
it('refuses a WordPress search backend setting instead of restoring a PHP route',()=>{
 vi.stubEnv('WEACT_CMS_SEARCH_BACKEND','wordpress');expect(()=>loadConfig()).toThrow();expect(h.constructed).not.toHaveBeenCalled();
});
