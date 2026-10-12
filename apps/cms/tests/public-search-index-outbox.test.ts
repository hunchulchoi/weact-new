// @vitest-environment node
import {describe,it,expect,vi} from 'vitest';
import {PublicSearchIndexOutboxWorker,type PublicSearchOutboxPool} from '@/server/public-search-index-outbox';
import {OpenSearchPublicIndexWriter,type PublicSearchIndexDocument} from '@/server/opensearch-public-index-writer';

const id='abcdef12-1234-4234-8234-123456789012',document:PublicSearchIndexDocument={id,resource:'stories.rescue',title:'구조 소식',summary:'',bodyText:'강아지',publishedAt:null};
const events=[{content_id:id,revision:'3',attempts:2}];
function setup(current:PublicSearchIndexDocument|null,write:(_url:string,_init:RequestInit)=>Promise<Response>=async()=>Response.json({errors:false,items:[{index:{status:201}}]})){
 const query=vi.fn(async(sql:string,_values?:readonly unknown[])=>sql.startsWith('WITH eligible')?{rows:events,rowCount:1}:{rows:[],rowCount:1});
 const send=vi.fn(async(url:string,init:RequestInit)=>write(url,init)),pool:PublicSearchOutboxPool={query},reader={current:vi.fn(async()=>current)};
 const worker=new PublicSearchIndexOutboxWorker(pool,reader,new OpenSearchPublicIndexWriter(send),'weact-cms-search-'+'a'.repeat(64));return{worker,query,send,reader};
}

describe('public search index outbox worker',()=>{
 it('claims durably and upserts the latest public PostgreSQL row before acknowledging its revision',async()=>{
  const {worker,query,send,reader}=setup(document);await expect(worker.drain(1)).resolves.toEqual({claimed:1,applied:1,retrying:0});
  expect(query.mock.calls[0]![0]).toContain('FOR UPDATE SKIP LOCKED');expect(query.mock.calls[0]![0]).toContain('lease_until');expect(query.mock.calls[1]![0]).toContain('DELETE FROM weact_cms.cms_public_search_index_outbox');expect(query.mock.calls[1]![1]).toEqual([id,'3',expect.any(String)]);
  expect(reader.current).toHaveBeenCalledWith(id);expect(String(send.mock.calls[0]![1].body)).toContain('"index"');
 });
 it('converts revoked or deleted current rows into an idempotent OpenSearch delete',async()=>{
  const {worker,send}=setup(null,async()=>Response.json({errors:false,items:[{delete:{status:404}}]}));await expect(worker.drain()).resolves.toEqual({claimed:1,applied:1,retrying:0});expect(String(send.mock.calls[0]![1].body)).toContain(JSON.stringify({delete:{_id:id}}));
 });
 it('releases the lease for exponential retry after OpenSearch failure without acknowledging',async()=>{
  const {worker,query}=setup(document,async()=>Response.json({errors:true,items:[{index:{status:400}}]}));await expect(worker.drain()).resolves.toEqual({claimed:1,applied:0,retrying:1});
  expect(query.mock.calls[1]![0]).toContain('available_at=statement_timestamp()+make_interval');expect(query.mock.calls[1]![0]).toContain('LEAST(300,power(2,LEAST(attempts,8))::integer)');expect(query.mock.calls[1]![0]).toContain('lease_token=NULL');
 });
 it('rejects unbounded claim requests before querying PostgreSQL',async()=>{const {worker,query}=setup(document);await expect(worker.drain(101)).rejects.toThrow('Public search index outbox unavailable');expect(query).not.toHaveBeenCalled();});
});
