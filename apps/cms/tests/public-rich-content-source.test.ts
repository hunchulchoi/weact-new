// @vitest-environment node
import {describe,it,expect,vi,beforeEach,afterEach} from 'vitest';
import {PublicRichContentSource,PUBLIC_RICH_CONTENT_RESPONSE_LIMIT} from '@/server/public-rich-content-source';
const id='12345678-1234-1234-1234-123456789abc',origin='http://127.0.0.1:18080';
const record=()=>({publicId:id,kind:'story',category:'rescue',version:'sha256:'+'a'.repeat(64),title:'구조 소식',summary:'요약',document:{type:'doc',content:[{type:'paragraph',attrs:{textAlign:null},content:[{type:'text',text:'새 소식'}]}]},omittedMedia:2,omittedLinks:3,publishedAt:null,modifiedAt:'2026-10-11T00:00:00Z',publication:'published'});
beforeEach(()=>{vi.stubEnv('NODE_ENV','test');vi.stubEnv('WEACT_CMS_WRITE_ENABLED','0');vi.stubEnv('WEACT_CMS_WRITE_SCOPE','disabled');vi.stubEnv('WEACT_CMS_PUBLIC_ORIGIN','http://127.0.0.1:18081');});
afterEach(()=>{vi.unstubAllEnvs();vi.useRealTimers();});
describe('anonymous bounded public content source',()=>{
 it('fetches the exact native public route twice with no ambient credentials, auth or cache',async()=>{
  const fetcher=vi.fn(async(_url:string,_init:RequestInit)=>Response.json(record()));const result=await new PublicRichContentSource(origin,fetcher).detail(id);
  expect(result).toEqual(record());expect(fetcher).toHaveBeenCalledTimes(2);
  for(const [url,init] of fetcher.mock.calls){expect(url).toBe(origin+'/wp-json/weact/v1/public-cms/content-bodies/'+id);expect(init).toMatchObject({method:'GET',headers:{Accept:'application/json'},credentials:'omit',cache:'no-store',redirect:'error'});expect(Object.keys(init!.headers!)).toEqual(['Accept']);expect(init!.body).toBeUndefined();expect(init!.signal).toBeInstanceOf(AbortSignal);}
 });
 it.each(['https://evil/','//evil/','wp:1',id.toUpperCase(),id+'?preview=1','../secret',id+'#hash',id+'\n'])('rejects invalid identity before network %s',async publicId=>{
  const fetcher=vi.fn();await expect(new PublicRichContentSource(origin,fetcher).detail(publicId)).rejects.toMatchObject({status:400,code:'INVALID_REQUEST'});expect(fetcher).not.toHaveBeenCalled();
 });
 it.each(['https://evil/','https://weact-new.devfor.link/?x=1','http://127.0.0.1:9000','https://u:p@weact-new.devfor.link/'])('refuses arbitrary origins %s',url=>expect(()=>new PublicRichContentSource(url,vi.fn())).toThrow());
 it.each([400,401,403,404,409,500,503])('does not expose native private error payload/status %s',async status=>{
  const fetcher=vi.fn(async()=>Response.json({sql:'PRIVATE secret customerbody'},{status}));const error=await new PublicRichContentSource(origin,fetcher).detail(id).catch(error=>error);
  expect(error).toMatchObject({status:status===400?400:[401,403,404].includes(status)?404:status===409?409:503});expect(error.message).not.toMatch(/PRIVATE|customerbody|SQL/);expect(fetcher).toHaveBeenCalledTimes(1);
 });
 it.each([{version:'sha256:'+'b'.repeat(64)},{document:{type:'doc',content:[{type:'paragraph',content:[{type:'text',text:'changed'}]}]}},{title:'changed'},{modifiedAt:'2026-10-11T00:00:01Z'},{publishedAt:'2026-01-01T00:00:00Z'},{summary:'changed'}])('rejects same/different version receipt drift %j',async patch=>{
  const fetcher=vi.fn().mockResolvedValueOnce(Response.json(record())).mockResolvedValueOnce(Response.json({...record(),...patch}));await expect(new PublicRichContentSource(origin,fetcher).detail(id)).rejects.toMatchObject({status:409,code:'CONFLICT'});
 });
 it('discards all previously read data when the fresh owner becomes hidden',async()=>{
  const fetcher=vi.fn().mockResolvedValueOnce(Response.json(record())).mockResolvedValueOnce(Response.json({error:'PRIVATE'},{status:404}));await expect(new PublicRichContentSource(origin,fetcher).detail(id)).rejects.toMatchObject({status:404});
 });
 it.each([()=>new Response('<html>bad</html>',{headers:{'Content-Type':'text/html'}}),()=>Response.json({...record(),html:'<img src="evil">'}),()=>new Response('{"x":1,"x":2}',{headers:{'Content-Type':'application/json'}}),()=>new Response(new Uint8Array([0xff]),{headers:{'Content-Type':'application/json'}}),()=>new Response(JSON.stringify(record()),{headers:{'Content-Type':'application/json','Content-Length':'01'}}),()=>new Response(JSON.stringify(record()),{headers:{'Content-Type':'application/json','Content-Length':'1'}})])('fails closed on invalid wire response without private errors',async make=>{await expect(new PublicRichContentSource(origin,vi.fn(async()=>make())).detail(id)).rejects.toMatchObject({status:503});});
 it('rejects redirects even if a fetch implementation ignores redirect:error',async()=>{
  const response=Response.json(record());Object.defineProperty(response,'redirected',{value:true});await expect(new PublicRichContentSource(origin,vi.fn(async()=>response)).detail(id)).rejects.toMatchObject({status:503});
 });
 it('bounds declared and actual response bytes exactly',async()=>{
  for(const size of [PUBLIC_RICH_CONTENT_RESPONSE_LIMIT,PUBLIC_RICH_CONTENT_RESPONSE_LIMIT+1]){const encoded=JSON.stringify(record()),raw=encoded+' '.repeat(size-new TextEncoder().encode(encoded).byteLength),fetcher=vi.fn(async()=>new Response(raw,{headers:{'Content-Type':'application/json','Content-Length':String(size)}})),result=new PublicRichContentSource(origin,fetcher).detail(id);if(size===PUBLIC_RICH_CONTENT_RESPONSE_LIMIT)expect((await result).publicId).toBe(id);else await expect(result).rejects.toMatchObject({status:503});}
 });
 it('has one five-second deadline across both reads, not a new deadline per fetch',async()=>{
  vi.useFakeTimers();const fetcher=vi.fn().mockImplementationOnce(()=>new Promise(resolve=>setTimeout(()=>resolve(Response.json(record())),3000))).mockImplementationOnce(()=>new Promise(resolve=>setTimeout(()=>resolve(Response.json(record())),3000))),result=new PublicRichContentSource(origin,fetcher).detail(id);const assertion=expect(result).rejects.toMatchObject({status:503});await vi.advanceTimersByTimeAsync(5000);await assertion;expect(fetcher).toHaveBeenCalledTimes(2);
 });
 it('bounds fetch that ignores abort without exposing its eventual late data',async()=>{
  vi.useFakeTimers();const fetcher=vi.fn(()=>new Promise<Response>(()=>{}));const result=new PublicRichContentSource(origin,fetcher).detail(id),assertion=expect(result).rejects.toMatchObject({status:503});await vi.advanceTimersByTimeAsync(5000);await assertion;
 });
 it('cancels a late ignored-abort response without a fresh request or emitting data',async()=>{
  vi.useFakeTimers();let resolve:(value:Response)=>void=()=>{};const fetcher=vi.fn(()=>new Promise<Response>(done=>{resolve=done;}));
  const result=new PublicRichContentSource(origin,fetcher).detail(id),assertion=expect(result).rejects.toMatchObject({status:503});await vi.advanceTimersByTimeAsync(5000);await assertion;
  const cancel=vi.fn(async()=>{}),response={body:{cancel}} as unknown as Response;resolve(response);await vi.advanceTimersByTimeAsync(0);expect(cancel).toHaveBeenCalledTimes(1);expect(fetcher).toHaveBeenCalledTimes(1);
 });
 it('bounds blocked stream reads/cancellation and survives releaseLock errors',async()=>{
  vi.useFakeTimers();const cancel=vi.fn(()=>new Promise<void>(()=>{})),releaseLock=vi.fn(()=>{throw new Error('PRIVATE');});const response={status:200,redirected:false,headers:new Headers({'Content-Type':'application/json'}),body:{getReader:()=>({read:()=>new Promise(()=>{}),cancel,releaseLock})}} as unknown as Response;
  const result=new PublicRichContentSource(origin,vi.fn(async()=>response)).detail(id),assertion=expect(result).rejects.toMatchObject({status:503});await vi.advanceTimersByTimeAsync(5000);await assertion;expect(cancel).toHaveBeenCalledTimes(1);expect(releaseLock).toHaveBeenCalledTimes(1);
 });
});

describe('public response body ownership cleanup',()=>{
 const headers=()=>new Headers({'Content-Type':'application/json'});
 it.each([
  ...[400,401,403,404,409,500,503,202].map(status=>({status})),
  {redirected:true},{headers:new Headers({'Content-Type':'text/html'})},
  {headers:new Headers({'Content-Type':'application/json','Content-Length':'01'})},
  {headers:new Headers({'Content-Type':'application/json','Content-Length':String(PUBLIC_RICH_CONTENT_RESPONSE_LIMIT+1)})},
 ])('cancels exactly once before rejecting unacquired response streams %j',async patch=>{
  const cancel=vi.fn(async()=>{}),getReader=vi.fn(()=>{throw new Error('must not acquire');});
  const response={status:200,redirected:false,headers:headers(),body:{cancel,getReader},...patch} as unknown as Response;
  const status='status' in patch?patch.status:200;
  await expect(new PublicRichContentSource(origin,vi.fn(async()=>response)).detail(id)).rejects.toMatchObject({status:status===400?400:[401,403,404].includes(status)?404:status===409?409:503});
  expect(cancel).toHaveBeenCalledTimes(1);expect(getReader).not.toHaveBeenCalled();
 });
 it('cancels the still-unacquired body if getReader throws',async()=>{
  const cancel=vi.fn(async()=>{}),getReader=vi.fn(()=>{throw new Error('PRIVATE');});
  const response={status:200,redirected:false,headers:headers(),body:{cancel,getReader}} as unknown as Response;
  await expect(new PublicRichContentSource(origin,vi.fn(async()=>response)).detail(id)).rejects.toMatchObject({status:503});expect(cancel).toHaveBeenCalledTimes(1);
 });
 it.each(['throw','reject','never'] as const)('body cancellation %s cannot replace safe errors or extend the deadline',async mode=>{
  vi.useFakeTimers();const cancel=vi.fn(()=>{if(mode==='throw')throw new Error('PRIVATE');if(mode==='reject')return Promise.reject(new Error('PRIVATE'));return new Promise<void>(()=>{});});
  const response={status:403,redirected:false,headers:headers(),body:{cancel}} as unknown as Response;
  await expect(new PublicRichContentSource(origin,vi.fn(async()=>response)).detail(id)).rejects.toMatchObject({status:404,code:'NOT_FOUND'});expect(cancel).toHaveBeenCalledTimes(1);expect(vi.getTimerCount()).toBe(0);
 });
 it('cancels acquired streams through their reader only, exactly once per successful receipt',async()=>{
  const bodyCancel=vi.fn(async()=>{}),readerCancel=vi.fn(async()=>{}),releaseLock=vi.fn();const bytes=new TextEncoder().encode(JSON.stringify(record()));
  const fetcher=vi.fn(async()=>{let sent=false;return {status:200,redirected:false,headers:headers(),body:{cancel:bodyCancel,getReader:()=>({read:async()=>sent?{done:true}:(sent=true,{done:false,value:bytes}),cancel:readerCancel,releaseLock})}} as unknown as Response;});
  expect((await new PublicRichContentSource(origin,fetcher).detail(id)).publicId).toBe(id);expect(bodyCancel).not.toHaveBeenCalled();expect(readerCancel).toHaveBeenCalledTimes(2);expect(releaseLock).toHaveBeenCalledTimes(2);
 });
 it.each(['throw','reject','never'] as const)('late ignored-abort cleanup %s is exact-once and nonblocking',async mode=>{
  vi.useFakeTimers();let resolve:(value:Response)=>void=()=>{};
  const fetcher=vi.fn(()=>new Promise<Response>(done=>{resolve=done;}));
  const result=new PublicRichContentSource(origin,fetcher).detail(id),assertion=expect(result).rejects.toMatchObject({status:503});await vi.advanceTimersByTimeAsync(5000);await assertion;
  const cancel=vi.fn(()=>{if(mode==='throw')throw new Error('PRIVATE');if(mode==='reject')return Promise.reject(new Error('PRIVATE'));return new Promise<void>(()=>{});});
  resolve({body:{cancel}} as unknown as Response);await vi.advanceTimersByTimeAsync(0);expect(cancel).toHaveBeenCalledTimes(1);expect(fetcher).toHaveBeenCalledTimes(1);expect(vi.getTimerCount()).toBe(0);
 });
 it('cancels an acquired malformed stream exactly once and never cancels its locked body',async()=>{
  const bodyCancel=vi.fn(async()=>{}),readerCancel=vi.fn(async()=>{}),releaseLock=vi.fn();
  const response={status:200,redirected:false,headers:headers(),body:{cancel:bodyCancel,getReader:()=>({read:async()=>({done:false,value:'PRIVATE'}),cancel:readerCancel,releaseLock})}} as unknown as Response;
  await expect(new PublicRichContentSource(origin,vi.fn(async()=>response)).detail(id)).rejects.toMatchObject({status:503});expect(bodyCancel).not.toHaveBeenCalled();expect(readerCancel).toHaveBeenCalledTimes(1);expect(releaseLock).toHaveBeenCalledTimes(1);
 });
});

describe('public content identity and safe cleanup boundaries',()=>{
 it.each(['rescue','animal_updates','press','notice','report'])('accepts each native category %s',async category=>{
  const fetcher=vi.fn(async()=>Response.json({...record(),category,kind:['notice','report'].includes(category)?category:'story'}));expect((await new PublicRichContentSource(origin,fetcher).detail(id)).category).toBe(category);expect(fetcher.mock.calls).toHaveLength(2);
 });
 it.each(['stories.intro','stories-intro','adopt','__proto__'])('does not invent content identities for %s',async page=>{const fetcher=vi.fn();await expect(new PublicRichContentSource(origin,fetcher).detail(page)).rejects.toMatchObject({status:400});expect(fetcher).not.toHaveBeenCalled();});
 it.each(['{"version":1e0}','{"version":1.0}','{"version":-0}','{"title":"a","t\\u0069tle":"b"}'])('rejects ambiguous or noncanonical JSON %s',async raw=>{await expect(new PublicRichContentSource(origin,vi.fn(async()=>new Response(raw,{headers:{'Content-Type':'application/json'}}))).detail(id)).rejects.toMatchObject({status:503});});
 it('compares whole receipts independent of JSON property order',async()=>{
  const reverse=Object.fromEntries(Object.entries(record()).reverse()),fetcher=vi.fn().mockResolvedValueOnce(Response.json(record())).mockResolvedValueOnce(Response.json(reverse));expect(await new PublicRichContentSource(origin,fetcher).detail(id)).toEqual(record());
 });
 it.each(['throw','reject','never'] as const)('reader cleanup %s cannot invalidate a complete receipt',async mode=>{
  const bytes=new TextEncoder().encode(JSON.stringify(record())),cancel=vi.fn(()=>{if(mode==='throw')throw new Error('PRIVATE');if(mode==='reject')return Promise.reject(new Error('PRIVATE'));return new Promise<void>(()=>{});}),releaseLock=vi.fn(()=>{throw new Error('PRIVATE');});
  const fetcher=vi.fn(async()=>{let sent=false;return {status:200,redirected:false,headers:new Headers({'Content-Type':'application/json'}),body:{getReader:()=>({read:async()=>sent?{done:true}:(sent=true,{done:false,value:bytes}),cancel,releaseLock})}} as unknown as Response;});
  expect(await new PublicRichContentSource(origin,fetcher).detail(id)).toEqual(record());expect(cancel).toHaveBeenCalledTimes(2);expect(releaseLock).toHaveBeenCalledTimes(2);
 });
 it('bounds an undeclared oversized stream without accepting a partial content',async()=>{
  const cancel=vi.fn(async()=>{}),response={status:200,redirected:false,headers:new Headers({'Content-Type':'application/json'}),body:{getReader:()=>({read:async()=>({done:false,value:new Uint8Array(PUBLIC_RICH_CONTENT_RESPONSE_LIMIT+1)}),cancel,releaseLock:vi.fn()})}} as unknown as Response;
  await expect(new PublicRichContentSource(origin,vi.fn(async()=>response)).detail(id)).rejects.toMatchObject({status:503});expect(cancel).toHaveBeenCalledTimes(1);
 });
});

describe('immutable streamed public content receipt bytes',()=>{
 it('copies each chunk before a producer reuses and mutates its Uint8Array',async()=>{
  let raw=JSON.stringify(record());if(new TextEncoder().encode(raw).byteLength%2)raw+=' ';
  const encoded=new TextEncoder().encode(raw),half=encoded.byteLength/2,readerCancel=vi.fn(async()=>{});
  const fetcher=vi.fn(async()=>{
   let step=0;const reused=new Uint8Array(half);
   return {status:200,redirected:false,headers:new Headers({'Content-Type':'application/json','Content-Length':String(encoded.byteLength)}),body:{getReader:()=>({
    read:async()=>{if(step<2){reused.set(encoded.subarray(step*half,(++step)*half));return{done:false,value:reused};}reused.fill(0x78);return{done:true};},
    cancel:readerCancel,releaseLock:vi.fn(),
   })}} as unknown as Response;
  });
  expect(await new PublicRichContentSource(origin,fetcher).detail(id)).toEqual(record());expect(fetcher).toHaveBeenCalledTimes(2);expect(readerCancel).toHaveBeenCalledTimes(2);
 });
 it('rejects numeric extras without normalizing them into a valid receipt',async()=>{
  for(const lexeme of ['0','1','1e0','1.0','-0']){
   const raw=JSON.stringify(record()).slice(0,-1)+',"nativeId":'+lexeme+'}',cancel=vi.fn(async()=>{}),bytes=new TextEncoder().encode(raw);let sent=false;
   const response={status:200,redirected:false,headers:new Headers({'Content-Type':'application/json'}),body:{getReader:()=>({read:async()=>sent?{done:true}:(sent=true,{done:false,value:bytes}),cancel,releaseLock:vi.fn()})}} as unknown as Response;
   await expect(new PublicRichContentSource(origin,vi.fn(async()=>response)).detail(id)).rejects.toMatchObject({status:503});expect(cancel).toHaveBeenCalledTimes(1);
  }
 });
});

describe('whole native rich content wire fences',()=>{
 it('conflicts when native omissions change even if document/version stay same',async()=>{const fetcher=vi.fn().mockResolvedValueOnce(Response.json(record())).mockResolvedValueOnce(Response.json({...record(),omittedMedia:3}));await expect(new PublicRichContentSource(origin,fetcher).detail(id)).rejects.toMatchObject({status:409});});
 it('compares the original document wire rather than only normalized projection',async()=>{const first=record(),last={...record(),document:{type:'doc',content:[{type:'paragraph',content:[{type:'text',text:'새 소식'}]}]}};const fetcher=vi.fn().mockResolvedValueOnce(Response.json(first)).mockResolvedValueOnce(Response.json(last));await expect(new PublicRichContentSource(origin,fetcher).detail(id)).rejects.toMatchObject({status:409});});
 it('rejects a rawHTML response and never tries a plain-text fallback',async()=>{const fetcher=vi.fn(async()=>Response.json({...record(),document:'<p>raw</p>'}));await expect(new PublicRichContentSource(origin,fetcher).detail(id)).rejects.toMatchObject({status:503});expect(fetcher).toHaveBeenCalledTimes(1);});
});

describe('declared rich content response stream boundary',()=>{
 it('fails immediately on a chunk beyond declared length rather than waiting for another read',async()=>{const cancel=vi.fn(async()=>{}),read=vi.fn(async()=>({done:false,value:new Uint8Array(2)})).mockImplementationOnce(async()=>({done:false,value:new Uint8Array(2)})).mockImplementationOnce(async()=>{throw new Error('must not read after declared excess');});const response={status:200,redirected:false,headers:new Headers({'Content-Type':'application/json','Content-Length':'1'}),body:{getReader:()=>({read,cancel,releaseLock:vi.fn()})}} as unknown as Response;await expect(new PublicRichContentSource(origin,vi.fn(async()=>response)).detail(id)).rejects.toMatchObject({status:503});expect(read).toHaveBeenCalledTimes(1);expect(cancel).toHaveBeenCalledTimes(1);});
});


describe('structured content raw-wire ownership fences',()=>{
 it.each(['publicId','kind','category','omittedLinks'])('rejects metadata changes between current reads %s',async key=>{
  const changed={...record(),[key]:key==='publicId'?'12345678-1234-1234-1234-123456789abd':key==='kind'?'notice':key==='category'?'press':4};
  // Keep the receipt independently valid so this tests whole-wire consistency.
  if(key==='kind'){changed.category='notice';}
  const fetcher=vi.fn().mockResolvedValueOnce(Response.json(record())).mockResolvedValueOnce(Response.json(changed));
  await expect(new PublicRichContentSource(origin,fetcher).detail(id)).rejects.toMatchObject({status:key==='publicId'?503:409});
 });
 it('preserves array order and detects reordered document nodes',async()=>{
  const first={...record(),document:{type:'doc',content:[{type:'paragraph',content:[{type:'text',text:'첫째'}]},{type:'paragraph',content:[{type:'text',text:'둘째'}]}]}},last={...first,document:{...first.document,content:[...first.document.content].reverse()}};
  const fetcher=vi.fn().mockResolvedValueOnce(Response.json(first)).mockResolvedValueOnce(Response.json(last));await expect(new PublicRichContentSource(origin,fetcher).detail(id)).rejects.toMatchObject({status:409});
 });
 it('rejects decoded nested duplicate keys and numeric lexemes in omission counters and document attrs',async()=>{
  const raw=JSON.stringify(record());for(const changed of [raw.replace('"omittedMedia":2','"omittedMedia":2,"omittedM\\u0065dia":2'),raw.replace('"textAlign":null','"textAlign":null,"text\\u0041lign":null'),raw.replace('"omittedMedia":2','"omittedMedia":2e0'),raw.replace('"omittedMedia":2','"omittedMedia":2.0'),raw.replace('"omittedMedia":2','"omittedMedia":-0')])await expect(new PublicRichContentSource(origin,vi.fn(async()=>new Response(changed,{headers:{'Content-Type':'application/json'}}))).detail(id)).rejects.toMatchObject({status:503});
 });
 it('keeps JSON-looking text as literal content rather than parsing its numeric-looking fragments',async()=>{
  const input={...record(),title:'1e0 -0 1.0',document:{type:'doc',content:[{type:'paragraph',content:[{type:'text',text:'a "title": "b" 1e0 -0'}]}]}};expect(await new PublicRichContentSource(origin,vi.fn(async()=>Response.json(input))).detail(id)).toEqual({...input,document:{type:'doc',content:[{...input.document.content[0],attrs:{textAlign:null}}]}});
 });
});

describe('deadline observation across bounded synchronous validation',()=>{
 it('does not accept a response after wall-clock expiry when the deadline callback has not yet run',async()=>{
  vi.useFakeTimers();const fetcher=vi.fn(async()=>{vi.setSystemTime(Date.now()+5001);return Response.json(record());});
  await expect(new PublicRichContentSource(origin,fetcher).detail(id)).rejects.toMatchObject({status:503});expect(fetcher).toHaveBeenCalledTimes(1);
 });
});
