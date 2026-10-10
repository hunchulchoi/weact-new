// @vitest-environment node
import {describe,it,expect,vi} from 'vitest';
import {AnimalSource} from '../src/server/animal-source';
import {EMPTY_ANIMAL_FILTERS,ANIMAL_NOTE_KEYS} from '../src/contracts/domain-animals';
const origin='https://weact-new.devfor.link',cookie='wordpress_logged_in_'+ 'a'.repeat(32)+'=actor-session';
const id='e1421946-9047-4c01-b648-994433365967';
const session={actorId:7,cookie,restNonce:'abc1234567',expiresAt:Date.now()+300000};
const summary={id,version:1,name:'동행',species:'dog',protection:'in_care',adoption:'available',application:'closed',publication:'draft',isPublic:false,publicTab:null,updatedAt:'2026-10-10T06:00:00.000000Z',canEdit:false};
describe('animal native source',()=>{
 it('authenticates separate animal scope and forwards selected cookie only',async()=>{const fetcher=vi.fn(async (_url:string,_init:RequestInit)=>Response.json({actor:{id:7,label:'운영자'},restNonce:'abc1234567',expiresAt:session.expiresAt}));const got=await new AnimalSource(origin,fetcher).authenticate('other=secret; '+cookie);expect(got).toEqual({session,actorLabel:'운영자'});expect(fetcher.mock.calls[0][0]).toBe(origin+'/wp-admin/admin-post.php?action=weact_animal_session');expect(fetcher.mock.calls[0][1]).toMatchObject({method:'GET',redirect:'error',cache:'no-store',headers:{Cookie:cookie}});expect(JSON.stringify(fetcher.mock.calls)).not.toContain('other=secret');});
 it('does not request without selected credential/session',async()=>{const fetcher=vi.fn();const source=new AnimalSource(origin,fetcher);await expect(source.authenticate(null)).rejects.toMatchObject({code:'AUTH_REQUIRED',status:401});await expect(source.list(null as never,EMPTY_ANIMAL_FILTERS)).rejects.toMatchObject({code:'AUTH_REQUIRED'});expect(fetcher).not.toHaveBeenCalled();});
 it('maps camelcase exact filters to native fixed path and nonce',async()=>{const fetcher=vi.fn(async (_url:string,_init:RequestInit)=>Response.json({items:[summary],total:1,offset:0,limit:24,hasMore:false}));expect(await new AnimalSource(origin,fetcher).list(session,{...EMPTY_ANIMAL_FILTERS,q:'동행',protection:'in_care'})).toMatchObject({items:[summary]});const [url,init]=fetcher.mock.calls[0];expect(url).toBe(origin+'/wp-json/weact/v1/next-cms/animals?q=%EB%8F%99%ED%96%89&offset=0&protection_status=in_care');expect(init.headers).toEqual({Accept:'application/json',Cookie:cookie,'X-WP-Nonce':'abc1234567'});});
 it('reads UUID detail without WordPress coercion',async()=>{const dto={...summary,sex:'female',notes:Object.fromEntries(ANIMAL_NOTE_KEYS.map(k=>[k,null]))};const fetcher=vi.fn(async (_url:string,_init:RequestInit)=>Response.json(dto));expect(await new AnimalSource(origin,fetcher).detail(session,id)).toEqual(dto);expect(fetcher.mock.calls[0][0]).toBe(origin+'/wp-json/weact/v1/next-cms/animals/'+id);});
 it.each([401,403,404])('maps native %i without raw error leak',async status=>{const source=new AnimalSource(origin,async()=>new Response('private-token URL SQL',{status}));await expect(source.list(session,EMPTY_ANIMAL_FILTERS)).rejects.toMatchObject({status});try{await source.list(session,EMPTY_ANIMAL_FILTERS);}catch(e){expect(String(e)).not.toContain('private-token');}});
 it.each([new Response('<html>private-token</html>'),Response.json({secret:'private-token'}),new Response(new Uint8Array([255]),{headers:{'content-type':'application/json'}}),new Response('{}',{headers:{'content-type':'application/json','content-length':'999999999'}})])('rejects malformed bounded upstream safely',async response=>{await expect(new AnimalSource(origin,async()=>response).list(session,EMPTY_ANIMAL_FILTERS)).rejects.toMatchObject({code:'SOURCE_UNAVAILABLE',status:503});});
 it('rejects invalid list filters/id before request',async()=>{const fetcher=vi.fn();const source=new AnimalSource(origin,fetcher);await expect(source.detail(session,'wp:3')).rejects.toMatchObject({code:'INVALID_REQUEST'});await expect(source.list(session,{...EMPTY_ANIMAL_FILTERS,offset:-1})).rejects.toMatchObject({code:'INVALID_REQUEST'});expect(fetcher).not.toHaveBeenCalled();});
});

describe('animal transport safety',()=>{
 it('bounds stalled streams and never awaits untrusted cancel',async()=>{
  vi.useFakeTimers();const cancel=vi.fn(()=>new Promise<void>(()=>{}));
  const source=new AnimalSource(origin,async()=>new Response(new ReadableStream({pull:()=>new Promise<void>(()=>{}),cancel}),{headers:{'content-type':'application/json'}}));
  const pending=source.list(session,EMPTY_ANIMAL_FILTERS);const assertion=expect(pending).rejects.toMatchObject({code:'SOURCE_UNAVAILABLE',status:503});
  await vi.advanceTimersByTimeAsync(5000);await assertion;expect(cancel).toHaveBeenCalled();vi.useRealTimers();
 });
 it('bounds a fetch that ignores AbortSignal',async()=>{
  vi.useFakeTimers();const pending=new AnimalSource(origin,async()=>new Promise<Response>(()=>{})).list(session,EMPTY_ANIMAL_FILTERS);
  const assertion=expect(pending).rejects.toMatchObject({code:'SOURCE_UNAVAILABLE'});await vi.advanceTimersByTimeAsync(5000);await assertion;vi.useRealTimers();
 });
 it('rejects duplicate JSON DTO fields rather than choosing last',async()=>{
  const body='{"items":[],"total":99,"total":0,"offset":0,"limit":24,"hasMore":false}';
  await expect(new AnimalSource(origin,async()=>new Response(body,{headers:{'content-type':'application/json'}})).list(session,EMPTY_ANIMAL_FILTERS)).rejects.toMatchObject({code:'SOURCE_UNAVAILABLE'});
 });
 it.each([{actor:{id:7,label:'operator',cookie:'secret'},restNonce:'abc1234567',expiresAt:session.expiresAt},{actor:{id:7,label:'operator'},restNonce:'bad',expiresAt:session.expiresAt},{actor:{id:7,label:'operator'},restNonce:'abc1234567',expiresAt:0}])('rejects malformed bootstrap',async dto=>{
  await expect(new AnimalSource(origin,async()=>Response.json(dto)).authenticate(cookie)).rejects.toMatchObject({code:'SOURCE_UNAVAILABLE'});
 });
 it('rejects expired native sessions before fetching',async()=>{const fetcher=vi.fn();await expect(new AnimalSource(origin,fetcher).detail({...session,expiresAt:0},id)).rejects.toMatchObject({code:'AUTH_REQUIRED'});expect(fetcher).not.toHaveBeenCalled();});
});

describe('animal source authority and bounded DTO envelopes',()=>{
 it('rejects arbitrary source origins before requests',()=>{const fetcher=vi.fn();expect(()=>new AnimalSource('https://attacker.invalid',fetcher)).toThrow();expect(fetcher).not.toHaveBeenCalled();});
 it('uses all-management default with no implicit public membership filter',async()=>{
  const fetcher=vi.fn(async(_url:string,_init:RequestInit)=>Response.json({items:[],total:0,offset:0,limit:24,hasMore:false}));await new AnimalSource(origin,fetcher).list(session,EMPTY_ANIMAL_FILTERS);
  expect(fetcher.mock.calls[0][0]).toBe(origin+'/wp-json/weact/v1/next-cms/animals?q=&offset=0');
 });
 it('bounds streamed bytes without a declared size',async()=>{
  await expect(new AnimalSource(origin,async()=>new Response(new Uint8Array(4*1024*1024+1),{headers:{'content-type':'application/json'}})).list(session,EMPTY_ANIMAL_FILTERS)).rejects.toMatchObject({code:'SOURCE_UNAVAILABLE'});
 });
 it('rejects nested duplicate escaped identity keys',async()=>{
  const dto={...summary,sex:'unknown',notes:Object.fromEntries(ANIMAL_NOTE_KEYS.map(k=>[k,null]))};const json=JSON.stringify(dto).replace('"care":null','"care":"private","\\u0063are":null');
  await expect(new AnimalSource(origin,async()=>new Response(json,{headers:{'content-type':'application/json'}})).detail(session,id)).rejects.toMatchObject({code:'SOURCE_UNAVAILABLE'});
 });
 it('hides redirects and network diagnostics',async()=>{
  const fetcher=vi.fn(async()=>{throw new Error('cookie=private, DNS SQL socket address');});
  try{await new AnimalSource(origin,fetcher).list(session,EMPTY_ANIMAL_FILTERS);}catch(error){expect(error).toMatchObject({code:'SOURCE_UNAVAILABLE'});expect(String(error)).not.toContain('private');}
 });
});
