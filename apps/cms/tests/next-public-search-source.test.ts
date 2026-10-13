// @vitest-environment node
import {afterEach,describe,it,expect,vi} from 'vitest';
import {NextPublicSearchSource,type NextPublicSearchPool,type NextPublicSearchRow} from '@/server/next-public-search-source';

const row=(patch:Record<string,unknown>={})=>({content_id:'abcdef12-1234-4234-8234-123456789012',resource:'stories.rescue',source_type:'next',title:'구조된 강아지',summary:'현장 구조 이야기',document:{type:'doc',content:[{type:'paragraph',content:[{type:'text',text:'가족을 기다리는 강아지 소식'}]}]},body_html:null,published_at:null,modified_at:new Date('2026-10-01T00:00:00Z'),...patch});
const query=vi.fn(async(_sql:string,_values?:readonly unknown[])=>({rows:[row()] as NextPublicSearchRow[],rowCount:1}));
const pool:NextPublicSearchPool={query};
const analyzer=vi.fn(async(_url:string,_init:RequestInit):Promise<Response>=>Response.json({tokens:[{token:'구조',start_offset:0,end_offset:2}]}));
afterEach(()=>{vi.restoreAllMocks();query.mockReset().mockImplementation(async()=>({rows:[row()],rowCount:1}));vi.useRealTimers();});

describe('Next-owned public search source',()=>{
 it('allows configuration only for the private OpenSearch Nori service',()=>{
  expect(()=>new NextPublicSearchSource(pool,analyzer,'https://opensearch-nori:9200')).toThrow();
  expect(()=>new NextPublicSearchSource(pool,analyzer,'http://user:pass@opensearch-nori:9200')).toThrow();
  expect(()=>new NextPublicSearchSource(pool,analyzer,'http://opensearch-nori:9201')).toThrow();
  expect(()=>new NextPublicSearchSource(pool,analyzer,'http://attacker.example:9200')).toThrow();
  expect(()=>new NextPublicSearchSource(pool,analyzer,'http://opensearch-nori:9200/private')).toThrow();
 });
 it('uses the configured private Nori service endpoint',async()=>{
  const source=new NextPublicSearchSource(pool,analyzer,'http://opensearch-nori:9200');await source.search({q:'구조',page:1,mode:'suggest'});
  expect(analyzer.mock.calls[0]![0]).toBe('http://opensearch-nori:9200/_analyze');
 });
 it('reads only live PostgreSQL publications and sends a fixed Nori analysis request directly to OpenSearch',async()=>{
  const source=new NextPublicSearchSource(pool,analyzer);const result=await source.search({q:'구조',page:1,mode:'results'});
  expect(query).toHaveBeenCalledOnce();expect(query.mock.calls[0]![0]).toContain('weact_cms.cms_owned_publications');expect(query.mock.calls[0]![0]).toContain('weact_cms.cms_legacy_content_catalog');expect(query.mock.calls[0]![0]).toContain("publication_status = 'published'");expect(query.mock.calls[0]![0]).toContain('published_at <= statement_timestamp()');
  expect(analyzer).toHaveBeenCalledOnce();const [url,init]=analyzer.mock.calls[0]!;expect(url).toBe('http://opensearch-nori:9200/_analyze');expect(init.method).toBe('POST');expect(init.redirect).toBe('error');expect(JSON.parse(String(init.body))).toEqual({tokenizer:{type:'nori_tokenizer',decompound_mode:'discard'},filter:['lowercase','nori_part_of_speech','nori_readingform'],text:'구조'});
  expect(result).toMatchObject({query:'구조',mode:'results',page:1,hasMore:false,terms:['구조'],items:[{title:'구조된 강아지',url:'/?content=abcdef12-1234-4234-8234-123456789012'}]});
  expect(result.items[0]!.titleSegments).toEqual([{text:'구조',highlight:true},{text:'된 강아지',highlight:false}]);
 });
 it('returns the real empty result when no current publication matches and retains the canonical contract',async()=>{query.mockResolvedValueOnce({rows:[],rowCount:0});const result=await new NextPublicSearchSource(pool,analyzer).search({q:'구조',page:1,mode:'suggest'});expect(result).toEqual({query:'구조',mode:'suggest',page:1,hasMore:false,terms:['구조'],items:[]});});
 it.each(['suggest','results'] as const)('preserves punctuation and literal markup outside highlights in %s results',async mode=>{
  const title='구조 소식: "강아지" & 가족 <mark>소개</mark>',summary="구조 현장의 '이야기' & 소식";
  query.mockResolvedValueOnce({rows:[row({title,summary})],rowCount:1});
  const result=await new NextPublicSearchSource(pool,analyzer).search({q:'구조',page:1,mode});
  expect(result.items[0]).toMatchObject({title});
  expect(result.items[0]!.titleSegments).toEqual([{text:'구조',highlight:true},{text:title.slice(2),highlight:false}]);
  expect(result.items[0]!.excerptSegments.map(segment=>segment.text).join('')).toBe(result.items[0]!.excerpt);
  expect(result.items[0]!.excerpt).toContain(summary);
 });
 it('preserves legacy UUID URLs and searches only text extracted from the imported body',async()=>{query.mockResolvedValueOnce({rows:[row({source_type:'legacy',resource:'stories.press',title:'언론 보도',summary:'',document:null,body_html:'<p>구조 <strong>강아지</strong></p><script>비공개 토큰</script>'})],rowCount:1});const result=await new NextPublicSearchSource(pool,analyzer).search({q:'구조',page:1,mode:'results'});expect(result.items[0]).toMatchObject({url:'/?content=abcdef12-1234-4234-8234-123456789012',label:'언론 보도',excerpt:'구조 강아지'});expect(JSON.stringify(result)).not.toContain('비공개 토큰');});
 it.each(['revoked','future','unpublished'])('never returns %s records',async kind=>{query.mockResolvedValueOnce({rows:[],rowCount:0});await new NextPublicSearchSource(pool,analyzer).search({q:'구조',page:1,mode:'results'});expect(query.mock.calls.at(-1)![0]).toContain("status = 'published'");});
 it('fails closed for malformed Nori responses and never fabricates empty hits',async()=>{const bad=vi.fn(async()=>Response.json({tokens:[{token:'bad term'}]}));await expect(new NextPublicSearchSource(pool,bad).search({q:'구조',page:1,mode:'results'})).rejects.toMatchObject({status:503});});
 it.each([{status:503},{redirected:true},{headers:new Headers({'Content-Type':'text/html'})}])('fails closed for unavailable, redirected, or non-JSON Nori responses %j',async patch=>{const fetcher=vi.fn(async()=>({status:patch.status??200,redirected:patch.redirected??false,headers:patch.headers??new Headers({'Content-Type':'application/json'}),body:new Response(JSON.stringify({tokens:[]})).body} as Response));await expect(new NextPublicSearchSource(pool,fetcher).search({q:'구조',page:1,mode:'results'})).rejects.toMatchObject({status:503});expect(query).not.toHaveBeenCalled();});
 it('caps direct Nori response bytes before decoding',async()=>{const fetcher=vi.fn(async()=>new Response(' '.repeat(2_097_153),{headers:{'Content-Type':'application/json'}}));await expect(new NextPublicSearchSource(pool,fetcher).search({q:'구조',page:1,mode:'results'})).rejects.toMatchObject({status:503});expect(query).not.toHaveBeenCalled();});
 it('rejects an oversized PostgreSQL corpus before ranking',async()=>{query.mockResolvedValueOnce({rows:Array.from({length:1001},(_,i)=>row({content_id:`abcdef12-1234-4234-8234-${String(i).padStart(12,'0')}`})),rowCount:1001});await expect(new NextPublicSearchSource(pool,analyzer).search({q:'구조',page:1,mode:'results'})).rejects.toMatchObject({status:503});});
 it('does not expose source payload or database errors',async()=>{query.mockRejectedValueOnce(new Error('PRIVATE postgres password'));await expect(new NextPublicSearchSource(pool,analyzer).search({q:'구조',page:1,mode:'results'})).rejects.toMatchObject({status:503});});
 it('returns under the source deadline even if PostgreSQL never resolves',async()=>{vi.useFakeTimers();query.mockImplementationOnce(()=>new Promise(()=>{}));const pending=new NextPublicSearchSource(pool,analyzer).search({q:'구조',page:1,mode:'results'}),assertion=expect(pending).rejects.toMatchObject({status:503});await vi.advanceTimersByTimeAsync(5000);await assertion;expect(vi.getTimerCount()).toBe(0);});
});

it('deduplicates identical imported content before paging while retaining distinct bodies',async()=>{
 const rows=[row({source_type:'legacy',body_html:'<p>구조 이야기 A</p>',document:null}),row({content_id:'abcdef12-1234-4234-8234-123456789013',source_type:'legacy',body_html:'<p>구조 이야기 A</p>',document:null}),row({content_id:'abcdef12-1234-4234-8234-123456789014',source_type:'legacy',body_html:'<p>구조 이야기 B</p>',document:null})];
 query.mockResolvedValueOnce({rows,rowCount:3});
 const result=await new NextPublicSearchSource(pool,analyzer).search({q:'구조',page:1,mode:'results'});
 expect(result.items).toHaveLength(2);expect(result.hasMore).toBe(false);expect(new Set(result.items.map(i=>i.url)).size).toBe(2);
});
