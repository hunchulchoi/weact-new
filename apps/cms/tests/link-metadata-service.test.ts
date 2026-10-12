// @vitest-environment node
import {describe,it,expect,vi} from 'vitest';
import {LinkMetadataService,LinkMetadataError} from '../src/server/link-metadata-service';
const identity={actorId:7,resource:'stories.rescue',id:'wp:10',version:'sha256:'+'a'.repeat(64),url:'https://weact.org/news'};
const metadata={url:identity.url,title:'구조 소식',description:null,provider:'web' as const,videoId:null,source:'weact.org',fetchedAt:'2026-10-10T00:00:00.000Z'};
function fixture(){let time=1791590400000;const fetch=vi.fn(async(url:string)=>({url,html:'<title>구조 소식</title>'}));const extract=vi.fn(()=>({...metadata,fetchedAt:new Date(time).toISOString()}));return {fetch,extract,advance:(n:number)=>time+=n,service:new LinkMetadataService({now:()=>time,fetch,extract})};}
describe('bounded authenticated metadata service',()=>{
 it('uses bounded YouTube oEmbed metadata and its validated thumbnail instead of scraping the watch page',async()=>{
  const videoIdentity={...identity,url:'https://www.youtube.com/watch?v=abcdefghijk'};
  const fetch=vi.fn(async(url:string)=>({url,html:'<title>watch page title</title>'}));
  const youtube=vi.fn(async()=>({title:'구조 영상',thumbnailUrl:'https://i.ytimg.com/vi/abcdefghijk/hqdefault.jpg'}));
  const service=new LinkMetadataService({fetch,youtube});
  expect(await service.get(videoIdentity)).toMatchObject({title:'구조 영상',provider:'youtube',videoId:'abcdefghijk'});
  expect(await service.getThumbnailCandidate(videoIdentity)).toBe('https://i.ytimg.com/vi/abcdefghijk/hqdefault.jpg');
  expect(youtube).toHaveBeenCalledTimes(1);expect(fetch).not.toHaveBeenCalled();
 });
 it('rejects unsafe YouTube oEmbed values without caching them',async()=>{
  const videoIdentity={...identity,url:'https://www.youtube.com/watch?v=abcdefghijk'};
  const youtube=vi.fn(async()=>({title:'<script>bad</script>',thumbnailUrl:'http://127.0.0.1/secret'}));
  const service=new LinkMetadataService({youtube});
  await expect(service.get(videoIdentity)).rejects.toMatchObject({status:422});
  await expect(service.get(videoIdentity)).rejects.toMatchObject({status:422});
  expect(youtube).toHaveBeenCalledTimes(2);
 });
 it('rejects a thumbnail candidate with an unexpected path or query',async()=>{
  const videoIdentity={...identity,url:'https://www.youtube.com/watch?v=abcdefghijk'};
  const youtube=vi.fn(async()=>({title:'구조 영상',thumbnailUrl:'https://i.ytimg.com/vi/abcdefghijk/hqdefault.jpg?redirect=127.0.0.1'}));
  const service=new LinkMetadataService({youtube});
  await expect(service.get(videoIdentity)).rejects.toMatchObject({status:422});
 });
 it('caches success for ten minutes and partitions actor/doc/version',async()=>{const f=fixture();await f.service.get(identity);await f.service.get(identity);expect(f.fetch).toHaveBeenCalledTimes(1);await f.service.get({...identity,actorId:8});await f.service.get({...identity,id:'wp:11'});await f.service.get({...identity,version:'sha256:'+'b'.repeat(64)});expect(f.fetch).toHaveBeenCalledTimes(4);f.advance(600001);await f.service.get(identity);expect(f.fetch).toHaveBeenCalledTimes(5);});
 it('counts cache requests against actor quota',async()=>{const f=fixture();for(let i=0;i<20;i++)await f.service.get(identity);await expect(f.service.get(identity)).rejects.toMatchObject({status:429});expect(f.fetch).toHaveBeenCalledTimes(1);f.advance(60000);await f.service.get(identity);expect(f.fetch).toHaveBeenCalledTimes(1);});
 it('coalesces same isolated key and limits inflight to four',async()=>{let resolve!:(v:{url:string;html:string})=>void;const fetch=vi.fn(()=>new Promise<{url:string;html:string}>(r=>resolve=r));const service=new LinkMetadataService({fetch,extract:()=>metadata});const first=service.get(identity),second=service.get(identity);await Promise.resolve();expect(fetch).toHaveBeenCalledTimes(1);resolve({url:identity.url,html:'x'});expect(await first).toEqual(await second);
 const wait=vi.fn(()=>new Promise<{url:string;html:string}>(()=>{}));const bounded=new LinkMetadataService({fetch:wait,extract:()=>metadata});for(let i=0;i<4;i++)void bounded.get({...identity,id:'wp:'+String(20+i)});await expect(bounded.get({...identity,id:'wp:30'})).rejects.toMatchObject({status:429});expect(wait).toHaveBeenCalledTimes(4);
 });
 it('does not cache failure or expose transport diagnostics',async()=>{const fetch=vi.fn().mockRejectedValueOnce(new Error('secret cookie DNS 10.0.0.1')).mockResolvedValue({url:identity.url,html:'x'});const service=new LinkMetadataService({fetch,extract:()=>metadata});await expect(service.get(identity)).rejects.toMatchObject({status:503,message:'링크 정보를 가져올 수 없습니다.'});await service.get(identity);expect(fetch).toHaveBeenCalledTimes(2);});
 it('enforces global and host quotas across actors and docs',async()=>{const f=fixture();for(let i=0;i<20;i++)await f.service.get({...identity,actorId:i+1});await expect(f.service.get({...identity,actorId:99})).rejects.toMatchObject({status:429});f.advance(60000);for(let i=0;i<60;i++)await f.service.get({...identity,actorId:i+1,url:`https://host${i}.org/`});await expect(f.service.get({...identity,actorId:99,url:'https://another.org/'})).rejects.toMatchObject({status:429});});
 it('fails closed for unsupported URL',async()=>{const f=fixture();await expect(f.service.get({...identity,url:'https://localhost/'})).rejects.toBeInstanceOf(LinkMetadataError);expect(f.fetch).not.toHaveBeenCalled();});
});
it('charges redirect destination requests across different initial domains',async()=>{
 const fetch=vi.fn(async(url:string,_signal?:AbortSignal,options?:{beforeRequest?:(host:string,hop:number)=>void})=>{options?.beforeRequest?.('target.org',1);return {url:'https://target.org/',html:'x'};});
 const service=new LinkMetadataService({fetch,extract:()=>metadata});for(let i=0;i<20;i++)await service.get({...identity,actorId:i+1,url:`https://source${i}.org/`});
 await expect(service.get({...identity,actorId:99,url:'https://last.org/'})).rejects.toMatchObject({status:429});
});
it('returns unsupported metadata without caching extraction failures',async()=>{const fetch=vi.fn(async(url:string)=>({url,html:'x'}));const service=new LinkMetadataService({fetch,extract:()=>{throw new Error('secret raw HTML');}});await expect(service.get(identity)).rejects.toMatchObject({status:422});await expect(service.get(identity)).rejects.toMatchObject({status:422});expect(fetch).toHaveBeenCalledTimes(2);});
it('returns copied cache results so callers cannot corrupt later responses',async()=>{const f=fixture();const first=await f.service.get(identity);first.title='altered';expect((await f.service.get(identity)).title).toBe('구조 소식');});
it('caps successful cache at 256 and may evict old cache entries without resetting active quotas',async()=>{const f=fixture();for(let i=0;i<257;i++){if(i>0 && i%60===0)f.advance(60000);await f.service.get({...identity,actorId:i+1,url:`https://cache${i}.org/`});}expect(f.fetch).toHaveBeenCalledTimes(257);await f.service.get({...identity,actorId:1,url:'https://cache0.org/'});expect(f.fetch).toHaveBeenCalledTimes(258);});
it('aborts one waiter promptly without releasing or cancelling coalesced remote work',async()=>{
 const resolvers:((value:{url:string;html:string})=>void)[]=[];const fetch=vi.fn(()=>new Promise<{url:string;html:string}>(done=>resolvers.push(done)));const service=new LinkMetadataService({fetch,extract:()=>metadata});const controller=new AbortController();const stopped=service.get(identity,controller.signal);const remaining=service.get(identity);controller.abort();
 const observed=await Promise.race([stopped.then(()=>false,()=>true),new Promise<boolean>(done=>setTimeout(()=>done(false),20))]);expect(observed).toBe(true);
 for(let i=0;i<3;i++)void service.get({...identity,id:'wp:'+String(20+i)});await expect(service.get({...identity,id:'wp:30'})).rejects.toMatchObject({status:429});expect(fetch).toHaveBeenCalledTimes(4);
 resolvers[0]!({url:identity.url,html:'x'});expect(await remaining).toEqual(metadata);
});
