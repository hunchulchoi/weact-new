// @vitest-environment node
import {describe,it,expect,vi,beforeEach,afterEach} from 'vitest';
import {PublicStoriesSource,PUBLIC_STORIES_RESPONSE_LIMIT} from '@/server/public-stories-source';
const origin='http://127.0.0.1:18080',id='abcdef12-1234-4234-8234-123456789012',query={category:'rescue',page:1} as const;
const item=(publicId=id)=>({publicId,version:'sha256:'+'a'.repeat(64),kind:'story',category:'rescue',title:'구조 소식',summary:'요약',publishedAt:null,modifiedAt:'2026-10-11T00:00:00Z',publication:'published'});
const page=()=>({category:'rescue',layout:'gallery',page:1,perPage:24,hasMore:false,items:[item()]});
beforeEach(()=>{vi.stubEnv('NODE_ENV','test');vi.stubEnv('WEACT_CMS_WRITE_ENABLED','0');vi.stubEnv('WEACT_CMS_WRITE_SCOPE','disabled');vi.stubEnv('WEACT_CMS_PUBLIC_ORIGIN','http://127.0.0.1:18081');});
afterEach(()=>{vi.unstubAllEnvs();vi.useRealTimers();});
describe('anonymous fresh public stories source',()=>{
 it('reads exact configured route twice without cookies or writes and returns display-only projection',async()=>{
  const fetcher=vi.fn(async(_url:string,_init:RequestInit)=>Response.json(page()));const result=await new PublicStoriesSource(origin,fetcher).list(query);
  expect(result.items[0]).toEqual({...item(),url:'/?content='+id,textOnly:true});expect(fetcher).toHaveBeenCalledTimes(2);
  for(const [url,init] of fetcher.mock.calls){expect(url).toBe(origin+'/wp-json/weact/v1/public-cms/stories?category=rescue&page=1');expect(init).toMatchObject({method:'GET',headers:{Accept:'application/json'},credentials:'omit',cache:'no-store',redirect:'error'});expect(init.body).toBeUndefined();expect(init.signal).toBeInstanceOf(AbortSignal);}
 });
 it.each([{category:'all',page:1},{category:'rescue',page:0},{category:'rescue',page:'1'},{category:'rescue',page:1,preview:true},null])('invalid query causes no fetch %j',async input=>{const fetcher=vi.fn();await expect(new PublicStoriesSource(origin,fetcher).list(input as typeof query)).rejects.toMatchObject({status:400});expect(fetcher).not.toHaveBeenCalled();});
 it.each(['https://evil/','http://127.0.0.1:9000','https://weact-new.devfor.link/?q=x','https://u:p@weact-new.devfor.link/'])('rejects arbitrary origins %s',origin=>expect(()=>new PublicStoriesSource(origin,vi.fn())).toThrow());
 it.each([400,401,403,404,409,202,500,503])('maps private upstream failures safely and cleans unacquired bodies %s',async status=>{
  const cancel=vi.fn(async()=>{}),getReader=vi.fn(),response={status,redirected:false,headers:new Headers({'Content-Type':'application/json'}),body:{cancel,getReader}} as unknown as Response;
  const error=await new PublicStoriesSource(origin,vi.fn(async()=>response)).list(query).catch(error=>error);expect(error.status).toBe(status===400?400:[401,403,404].includes(status)?404:status===409?409:503);expect(error.message).not.toMatch(/PRIVATE|sql/);expect(cancel).toHaveBeenCalledTimes(1);expect(getReader).not.toHaveBeenCalled();
 });
 it.each([{layout:'feed'},{items:[]},{hasMore:true},{items:[{...item(),title:'changed'}]},{items:[{...item(),version:'sha256:'+'b'.repeat(64)}]}])('fails closed on ordered receipt drift %j',async patch=>{const fetcher=vi.fn().mockResolvedValueOnce(Response.json(page())).mockResolvedValueOnce(Response.json({...page(),...patch}));await expect(new PublicStoriesSource(origin,fetcher).list(query)).rejects.toMatchObject({status:patch.hasMore?503:409});});
 it('checks array order, not only item identities/versions',async()=>{
  const a=item(),b=item('abcdef12-1234-4234-8234-123456789011'),fetcher=vi.fn().mockResolvedValueOnce(Response.json({...page(),items:[a,b]})).mockResolvedValueOnce(Response.json({...page(),items:[b,a]}));await expect(new PublicStoriesSource(origin,fetcher).list(query)).rejects.toMatchObject({status:409});
 });
 it('does not fallback to another endpoint when the second read becomes hidden',async()=>{const fetcher=vi.fn().mockResolvedValueOnce(Response.json(page())).mockResolvedValueOnce(Response.json({private:'SECRET'},{status:404}));await expect(new PublicStoriesSource(origin,fetcher).list(query)).rejects.toMatchObject({status:404});expect(fetcher).toHaveBeenCalledTimes(2);});
 it.each([{redirected:true},{headers:new Headers({'Content-Type':'text/html'})},{headers:new Headers({'Content-Type':'application/json','Content-Length':'01'})},{headers:new Headers({'Content-Type':'application/json','Content-Length':String(PUBLIC_STORIES_RESPONSE_LIMIT+1)})}])('rejects headers without leaking open streams %j',async patch=>{const cancel=vi.fn(async()=>{}),response={status:200,redirected:false,headers:new Headers({'Content-Type':'application/json'}),body:{cancel},...patch} as unknown as Response;await expect(new PublicStoriesSource(origin,vi.fn(async()=>response)).list(query)).rejects.toMatchObject({status:503});expect(cancel).toHaveBeenCalledTimes(1);});
 it.each(['{"page":1,"page":1}','{"page":1.0}','{"page":1e0}','{"page":-0}'])('rejects ambiguous raw metadata %s',async raw=>{await expect(new PublicStoriesSource(origin,vi.fn(async()=>new Response(raw,{headers:{'Content-Type':'application/json'}}))).list(query)).rejects.toMatchObject({status:503});});
 it('bounds mismatched actual content length',async()=>{await expect(new PublicStoriesSource(origin,vi.fn(async()=>new Response(JSON.stringify(page()),{headers:{'Content-Type':'application/json','Content-Length':'1'}}))).list(query)).rejects.toMatchObject({status:503});});
 it('has one 5-second deadline for both fetches and both streams',async()=>{
  vi.useFakeTimers();const fetcher=vi.fn().mockImplementationOnce(()=>new Promise(resolve=>setTimeout(()=>resolve(Response.json(page())),3000))).mockImplementationOnce(()=>new Promise(resolve=>setTimeout(()=>resolve(Response.json(page())),3000)));
  const result=new PublicStoriesSource(origin,fetcher).list(query),assertion=expect(result).rejects.toMatchObject({status:503});await vi.advanceTimersByTimeAsync(5000);await assertion;expect(fetcher).toHaveBeenCalledTimes(2);expect(vi.getTimerCount()).toBe(1);await vi.advanceTimersByTimeAsync(1000);
 });
 it('cancels late ignored-abort response exactly once without emitting or starting another read',async()=>{
  vi.useFakeTimers();let resolve:(response:Response)=>void=()=>{};const fetcher=vi.fn(()=>new Promise<Response>(done=>{resolve=done;})),result=new PublicStoriesSource(origin,fetcher).list(query),assertion=expect(result).rejects.toMatchObject({status:503});await vi.advanceTimersByTimeAsync(5000);await assertion;
  const cancel=vi.fn(()=>new Promise<void>(()=>{}));resolve({body:{cancel}} as unknown as Response);await vi.advanceTimersByTimeAsync(0);expect(cancel).toHaveBeenCalledTimes(1);expect(fetcher).toHaveBeenCalledTimes(1);
 });
 it('bounds a reader ignoring abort and throwing cleanup without replacing safe failure',async()=>{
  vi.useFakeTimers();const cancel=vi.fn(()=>{throw new Error('PRIVATE');}),releaseLock=vi.fn(()=>{throw new Error('PRIVATE');}),response={status:200,redirected:false,headers:new Headers({'Content-Type':'application/json'}),body:{getReader:()=>({read:()=>new Promise(()=>{}),cancel,releaseLock})}} as unknown as Response;
  const result=new PublicStoriesSource(origin,vi.fn(async()=>response)).list(query),assertion=expect(result).rejects.toMatchObject({status:503});await vi.advanceTimersByTimeAsync(5000);await assertion;expect(cancel).toHaveBeenCalledTimes(1);expect(releaseLock).toHaveBeenCalledTimes(1);
 });
 it('enforces both actual and declared envelope limits without shortening valid teaser text',async()=>{
  const encoded=JSON.stringify(page()),raw=encoded+' '.repeat(PUBLIC_STORIES_RESPONSE_LIMIT-new TextEncoder().encode(encoded).byteLength);
  expect((await new PublicStoriesSource(origin,vi.fn(async()=>new Response(raw,{headers:{'Content-Type':'application/json','Content-Length':String(PUBLIC_STORIES_RESPONSE_LIMIT)}}))).list(query)).items[0].summary).toBe('요약');
  for(const headers of [new Headers({'Content-Type':'application/json'}),new Headers({'Content-Type':'application/json','Content-Length':String(PUBLIC_STORIES_RESPONSE_LIMIT+1)})])await expect(new PublicStoriesSource(origin,vi.fn(async()=>new Response(raw+' ',{headers}))).list(query)).rejects.toMatchObject({status:503});
 });
 it('copies chunks before buffering so reader-reused memory cannot alter a prior chunk',async()=>{
  const expected=new TextEncoder().encode(JSON.stringify(page()));
  const fetcher=vi.fn(async()=>{const buffer=expected.slice();let sent=false;return {status:200,redirected:false,headers:new Headers({'Content-Type':'application/json'}),body:{getReader:()=>({read:async()=>{if(!sent){sent=true;return {done:false,value:buffer};}buffer.fill(0xff);return {done:true};},cancel:async()=>{},releaseLock:()=>{}})}} as unknown as Response;});
  expect((await new PublicStoriesSource(origin,fetcher).list(query)).items[0].title).toBe('구조 소식');
 });
 it.each(['throw','reject','never'] as const)('unacquired cleanup %s cannot block or replace safe status',async mode=>{
  const cancel=vi.fn(()=>{if(mode==='throw')throw new Error('PRIVATE');if(mode==='reject')return Promise.reject(new Error('PRIVATE'));return new Promise<void>(()=>{});}),response={status:403,body:{cancel}} as unknown as Response;
  await expect(new PublicStoriesSource(origin,vi.fn(async()=>response)).list(query)).rejects.toMatchObject({status:404,code:'NOT_FOUND'});expect(cancel).toHaveBeenCalledTimes(1);
 });
 it('cancels getReader acquisition failures exactly once',async()=>{
  const cancel=vi.fn(async()=>{}),response={status:200,redirected:false,headers:new Headers({'Content-Type':'application/json'}),body:{cancel,getReader:()=>{throw new Error('PRIVATE');}}} as unknown as Response;
  await expect(new PublicStoriesSource(origin,vi.fn(async()=>response)).list(query)).rejects.toMatchObject({status:503});expect(cancel).toHaveBeenCalledTimes(1);
 });
 it.each([new Uint8Array([0xff]),new TextEncoder().encode('[]'),new TextEncoder().encode(JSON.stringify({...page(),items:[{...item(),cookie:'private'}]}))])('refuses invalid UTF8/shapes rather than returning private unknown properties',async bytes=>{
  await expect(new PublicStoriesSource(origin,vi.fn(async()=>new Response(bytes,{headers:{'Content-Type':'application/json'}}))).list(query)).rejects.toMatchObject({status:503});
 });

});
