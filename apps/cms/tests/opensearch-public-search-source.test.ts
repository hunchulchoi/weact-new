import {beforeEach,describe,expect,it,vi} from 'vitest';
import {OpenSearchPublicSearchSource,type OpenSearchPublicSearchPool} from '@/server/opensearch-public-search-source';

const h=vi.hoisted(()=>({query:vi.fn(),fetch:vi.fn()}));
const pool:OpenSearchPublicSearchPool={query:h.query};
const id='abcdef12-1234-4234-8234-123456789012';
const row={content_id:id,resource:'stories.rescue',title:'긴급 구조 소식',summary:'보호 현장 이야기',document:{type:'doc',content:[{type:'paragraph',content:[{type:'text',text:'긴급 구조 현장 소식입니다.'}]}]},body_html:null,source_type:'next',publication_status:'published'};
function response(hits:unknown[]){return Response.json({took:1,timed_out:false,_shards:{total:1,successful:1,failed:0},hits:{total:{value:hits.length,relation:'eq'},max_score:1,hits}});}
beforeEach(()=>{h.query.mockReset().mockResolvedValue({rows:[row],rowCount:1});h.fetch.mockReset().mockResolvedValue(response([{_id:id}]));});

describe('OpenSearch public search source',()=>{
 it('uses OpenSearch only for ranking and PostgreSQL for current publication authority and content',async()=>{
  const result=await new OpenSearchPublicSearchSource(pool,h.fetch,'http://opensearch:9200','weact-public-v1').search({q:'긴급 구조',page:1,mode:'results'});
  expect(result.items).toHaveLength(1);expect(result.items[0]).toMatchObject({url:'/?content='+id,title:'긴급 구조 소식',label:'구조 소식',excerpt:'보호 현장 이야기 긴급 구조 현장 소식입니다.'});
  expect(h.fetch).toHaveBeenCalledWith('http://opensearch:9200/weact-public-v1/_search',expect.objectContaining({method:'POST',redirect:'error'}));
  expect(h.query).toHaveBeenCalledWith(expect.stringContaining('cms_owned_publications'),[[id]]);
 });
 it('drops stale index hits when the live PostgreSQL publication check no longer finds a row',async()=>{
  h.query.mockResolvedValueOnce({rows:[],rowCount:0});
  await expect(new OpenSearchPublicSearchSource(pool,h.fetch,'http://opensearch:9200','weact-public-v1').search({q:'긴급',page:1,mode:'suggest'})).resolves.toMatchObject({items:[],hasMore:false});
 });
 it('fails closed when the index is unavailable or returns an invalid candidate',async()=>{
  h.fetch.mockResolvedValueOnce(new Response('down',{status:502}));
  const source=new OpenSearchPublicSearchSource(pool,h.fetch,'http://opensearch:9200','weact-public-v1');
  await expect(source.search({q:'긴급',page:1,mode:'results'})).rejects.toMatchObject({status:503});expect(h.query).not.toHaveBeenCalled();
  h.fetch.mockResolvedValueOnce(response([{_id:'../private'}]));
  await expect(source.search({q:'긴급',page:1,mode:'results'})).rejects.toMatchObject({status:503});expect(h.query).not.toHaveBeenCalled();
 });
 it('does not advertise an endless next page after the bounded candidate window',async()=>{
  const ids=Array.from({length:1000},(_,index)=>`00000000-0000-4000-8000-${String(index+1).padStart(12,'0')}`);
  h.fetch.mockResolvedValueOnce(response(ids.map(candidate=>({_index:'weact-cms-search-a'.padEnd(81,'a'),_id:candidate,_score:1}))));
  h.query.mockResolvedValueOnce({rows:ids.map(content_id=>({...row,content_id})),rowCount:ids.length});
  await expect(new OpenSearchPublicSearchSource(pool,h.fetch,'http://opensearch:9200','weact-public-v1').search({q:'긴급',page:43,mode:'results'})).resolves.toMatchObject({items:[],hasMore:false});
 });
 it('rejects untrusted endpoint or index names before making requests',()=>{
  expect(()=>new OpenSearchPublicSearchSource(pool,h.fetch,'https://opensearch:9200','weact')).toThrow();
  expect(()=>new OpenSearchPublicSearchSource(pool,h.fetch,'http://attacker.example:9200','weact')).toThrow();
  expect(()=>new OpenSearchPublicSearchSource(pool,h.fetch,'http://opensearch:9200','weact/_search')).toThrow();
  expect(()=>new OpenSearchPublicSearchSource(pool,h.fetch,'http://opensearch:9200','weact-cms-search-'+'a'.repeat(64))).not.toThrow();
 });
});
