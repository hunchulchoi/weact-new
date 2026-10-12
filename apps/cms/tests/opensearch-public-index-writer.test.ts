// @vitest-environment node
import {describe,it,expect,vi} from 'vitest';
import {OpenSearchPublicIndexWriter,type PublicSearchIndexDocument} from '@/server/opensearch-public-index-writer';

const doc=(id:string,patch:Partial<PublicSearchIndexDocument>={})=>({id,resource:'stories.rescue',title:'구조 소식',summary:'현장 구조',bodyText:'강아지가 가족을 기다립니다',publishedAt:'2026-10-12T00:00:00Z',...patch});
const ids=['abcdef12-1234-4234-8234-123456789012','abcdef12-1234-4234-8234-123456789013'];
function bulk(status=201,errors=false,items?:unknown[]){return Response.json({errors,items:items??[{index:{status}},{index:{status}}]});}

describe('OpenSearch public index writer',()=>{
 it('builds a deterministic concrete generation name and chunks an idempotent full snapshot',async()=>{
  const send=vi.fn(async(_url:string,_init:RequestInit)=>bulk()),writer=new OpenSearchPublicIndexWriter(send);
  const docs=[doc(ids[1]!),doc(ids[0]!)],index=OpenSearchPublicIndexWriter.snapshotIndexName(docs);
  expect(index).toMatch(/^weact-cms-search-[a-f0-9]{64}$/);expect(OpenSearchPublicIndexWriter.snapshotIndexName([...docs].reverse())).toBe(index);
  await expect(writer.writeSnapshot(index,docs)).resolves.toMatchObject({index,documents:2});expect(send).toHaveBeenCalledOnce();
  const [url,init]=send.mock.calls[0]!;expect(url).toBe(`http://opensearch-nori:9200/${index}/_bulk?refresh=false`);expect(init.method).toBe('POST');expect(init.redirect).toBe('error');expect(init.headers).toMatchObject({'Content-Type':'application/x-ndjson'});
  const lines=String(init.body).trim().split('\n').map(line=>JSON.parse(line));expect(lines).toEqual([{index:{_id:ids[0]}},doc(ids[0]!),{index:{_id:ids[1]}},doc(ids[1]!) ]);
 });
 it('loads a repeatable keyset snapshot in bounded pages before writing it',async()=>{
  const send=vi.fn(async(_url:string,_init:RequestInit)=>bulk()),writer=new OpenSearchPublicIndexWriter(send),calls:Array<[string|null,number]>=[];
  const result=await writer.writeSnapshotFromPages(async(afterId,limit)=>{calls.push([afterId,limit]);if(afterId===null)return[doc(ids[0]!)];if(afterId===ids[0])return[doc(ids[1]!)];return[];});
  expect(calls).toEqual([[null,10],[ids[0]!,10],[ids[1]!,10]]);expect(result.documents).toBe(2);expect(send).toHaveBeenCalledOnce();expect(send.mock.calls[0]![0]).toContain(result.index);
 });
 it('writes publish, revoke, and delete as stable idempotent upsert/delete actions',async()=>{
  const send=vi.fn(async(_url:string,_init:RequestInit)=>Response.json({errors:false,items:[{index:{status:200}},{delete:{status:404}},{delete:{status:200}}]})),writer=new OpenSearchPublicIndexWriter(send),index=OpenSearchPublicIndexWriter.snapshotIndexName([]);
  await expect(writer.writeChanges(index,[{kind:'publish',document:doc(ids[0]!)},{kind:'revoke',id:ids[0]!},{kind:'delete',id:ids[1]!}])).resolves.toEqual({applied:3});
  const lines=String(send.mock.calls[0]![1].body).trim().split('\n');expect(lines.map(line=>JSON.parse(line))).toEqual([{index:{_id:ids[0]}},doc(ids[0]!),{delete:{_id:ids[0]}},{delete:{_id:ids[1]}}]);
 });
 it('retries an entire idempotent chunk after transient item failure and keeps the payload identical',async()=>{
  const send=vi.fn().mockResolvedValueOnce(Response.json({errors:true,items:[{index:{status:429}}]})).mockResolvedValueOnce(bulk(201,false,[{index:{status:201}}])),writer=new OpenSearchPublicIndexWriter(send);
  await expect(writer.writeChanges(OpenSearchPublicIndexWriter.snapshotIndexName([]),[{kind:'publish',document:doc(ids[0]!)}])).resolves.toEqual({applied:1});
  expect(send).toHaveBeenCalledTimes(2);expect(send.mock.calls[0]![1].body).toBe(send.mock.calls[1]![1].body);
 });
 it('bounds each write to at most 100 actions and keeps a multi-batch replay safe',async()=>{
  const send=vi.fn(async(_url:string,init:RequestInit)=>{const count=String(init.body).trim().split('\n').length;return Response.json({errors:false,items:Array.from({length:count},()=>({delete:{status:404}}))});}),writer=new OpenSearchPublicIndexWriter(send),changes=Array.from({length:101},(_,index)=>({kind:'delete' as const,id:`abcdef12-1234-4234-8234-${String(index).padStart(12,'0')}`}));
  await expect(writer.writeChanges(OpenSearchPublicIndexWriter.snapshotIndexName([]),changes)).resolves.toEqual({applied:101});expect(send).toHaveBeenCalledTimes(2);
  expect(String(send.mock.calls[0]![1].body).trim().split('\n')).toHaveLength(100);expect(String(send.mock.calls[1]![1].body).trim().split('\n')).toHaveLength(1);
 });
 it('fails closed on permanent or malformed item responses',async()=>{
  const index=OpenSearchPublicIndexWriter.snapshotIndexName([]),writer=new OpenSearchPublicIndexWriter(vi.fn(async()=>Response.json({errors:true,items:[{index:{status:400,error:{reason:'private detail'}}}]})));
  await expect(writer.writeChanges(index,[{kind:'publish',document:doc(ids[0]!)}])).rejects.toThrow('Public search index write failed');
 });
 it.each(['http://user:pass@opensearch-nori:9200','https://opensearch-nori:9200','http://attacker.example:9200'])('rejects untrusted OpenSearch endpoint %s',endpoint=>expect(()=>new OpenSearchPublicIndexWriter(fetch,endpoint)).toThrow());
 it('rejects non-generation names, duplicate IDs, unsupported payloads, and oversized documents before network access',async()=>{
  const send=vi.fn(async()=>bulk()),writer=new OpenSearchPublicIndexWriter(send),index=OpenSearchPublicIndexWriter.snapshotIndexName([]);
  await expect(writer.writeChanges('weact-cms-search-alias',[{kind:'delete',id:ids[0]!}])).rejects.toThrow();
  await expect(writer.writeSnapshot(index,[doc(ids[0]!),doc(ids[0]!)])).rejects.toThrow();
  await expect(writer.writeSnapshot(OpenSearchPublicIndexWriter.snapshotIndexName([]),[])).rejects.toThrow();
  await expect(writer.writeChanges(index,[{kind:'publish',document:doc(ids[0]!,{resource:'../../private'})}])).rejects.toThrow();
  await expect(writer.writeChanges(index,[{kind:'publish',document:doc(ids[0]!,{bodyText:'가'.repeat(300_000)})}])).rejects.toThrow();expect(send).not.toHaveBeenCalled();
 });
});
