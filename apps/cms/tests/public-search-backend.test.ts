// @vitest-environment node
import {afterEach,beforeEach,expect,it,vi} from 'vitest';
import {loadConfig} from '@/server/config';
import {PublicSearchSource} from '@/server/public-search-source';
import {createPublicSearchHandler} from '@/server/public-search-http';
import {loadPublicSearchPage} from '@/server/public-search-page';
const origin='http://127.0.0.1:18080';
const query={q:'구조',page:1,mode:'suggest' as const};
const receipt={query:'구조',page:1,has_more:false,terms:['구조'],items:[]};
beforeEach(()=>{vi.stubEnv('NODE_ENV','test');vi.stubEnv('WEACT_API_BASE_URL',origin);vi.stubEnv('WEACT_CMS_WRITE_ENABLED','0');vi.stubEnv('WEACT_CMS_PUBLIC_ORIGIN','http://127.0.0.1:18081');});
afterEach(()=>{vi.unstubAllEnvs();vi.unstubAllGlobals();});
it('selects only the fixed independent route from trusted server configuration',async()=>{
 vi.stubEnv('WEACT_CMS_SEARCH_BACKEND','native');
 expect(loadConfig().searchBackend).toBe('native');
 const fetcher=vi.fn(async()=>Response.json(receipt));
 expect((await new PublicSearchSource(origin,fetcher).search(query)).items).toEqual([]);
 expect(fetcher).toHaveBeenCalledExactlyOnceWith(origin+'/native-search?q=%EA%B5%AC%EC%A1%B0&page=1&mode=suggest',expect.objectContaining({credentials:'omit',cache:'no-store',redirect:'error'}));
});
it.each(['','0','NATIVE','https://private.invalid','native?endpoint=x'])('refuses unsupported backend %s before fetch',backend=>{
 vi.stubEnv('WEACT_CMS_SEARCH_BACKEND',backend);const fetcher=vi.fn();expect(()=>new PublicSearchSource(origin,fetcher)).toThrow();expect(fetcher).not.toHaveBeenCalled();
});
it.each([503,400,409])('never falls back to WordPress after native failure %i',async status=>{
 vi.stubEnv('WEACT_CMS_SEARCH_BACKEND','native');const fetcher=vi.fn(async(_url:string)=>Response.json({private:'PRIVATE'},{status}));
 await expect(new PublicSearchSource(origin,fetcher).search(query)).rejects.toMatchObject({status});
 expect(fetcher).toHaveBeenCalledTimes(1);expect(fetcher.mock.calls[0][0]).toContain('/native-search?');
});
it.each(['gzip','br'])('accepts transparently decoded %s while retaining the decoded response cap',async encoding=>{
 const fetcher=vi.fn(async()=>new Response(JSON.stringify(receipt),{headers:{'Content-Type':'application/json','Content-Encoding':encoding,'Content-Length':'7'}}));
 expect((await new PublicSearchSource(origin,fetcher).search(query)).query).toBe('구조');
});
it('keeps the default and explicit WordPress route identical',async()=>{
 for(const backend of [undefined,'wordpress']){
  vi.stubEnv('WEACT_CMS_SEARCH_BACKEND',backend);const fetcher=vi.fn(async(_url:string)=>Response.json(receipt));
  await new PublicSearchSource(origin,fetcher).search(query);expect(fetcher.mock.calls[0][0]).toContain('/wp-json/weact/v1/search?');
 }
});
it('bounds decoded compressed bytes and refuses unknown encodings',async()=>{
 for(const [body,encoding]of [[JSON.stringify(receipt)+' '.repeat(512*1024),'gzip'],[JSON.stringify(receipt),'unknown']]){
  const fetcher=vi.fn(async()=>new Response(body,{headers:{'Content-Type':'application/json','Content-Encoding':encoding,'Content-Length':'7'}}));
  await expect(new PublicSearchSource(origin,fetcher).search(query)).rejects.toMatchObject({status:503});
 }
});
it('uses the selected backend for real autocomplete handler composition',async()=>{
 vi.stubEnv('WEACT_CMS_SEARCH_BACKEND','native');const fetcher=vi.fn(async(_url:string)=>Response.json(receipt));vi.stubGlobal('fetch',fetcher);
 const result=await createPublicSearchHandler()(new Request('http://127.0.0.1:18081/public/search/suggestions?q=%EA%B5%AC%EC%A1%B0'));
 expect(result.status).toBe(200);expect((await result.json()).query).toBe('구조');expect(fetcher).toHaveBeenCalledTimes(1);expect(fetcher.mock.calls[0][0]).toContain('/native-search?');
 expect(result.headers.get('Cache-Control')).toBe('private, no-store');
});
it('uses the selected backend for SSR results with no repeated native ranking',async()=>{
 vi.stubEnv('WEACT_CMS_SEARCH_BACKEND','native');const fetcher=vi.fn(async(_url:string)=>Response.json(receipt));vi.stubGlobal('fetch',fetcher);
 const result=await loadPublicSearchPage('구조',1);expect(result.kind).toBe('ready');expect(fetcher).toHaveBeenCalledTimes(1);
 expect(fetcher.mock.calls[0][0]).toBe(origin+'/native-search?q=%EA%B5%AC%EC%A1%B0&page=1&mode=results');
});
