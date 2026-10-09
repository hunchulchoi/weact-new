// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import { parseMediaLibraryQuery, WordPressMediaLibrarySource } from '../src/server/media-library-source';
import { GET, HEAD } from '../src/app/api/cms/media-library/route';
import type { CmsMediaLibraryQuery } from '../src/contracts/media-library';
import type { ValidatedSourceSession } from '../src/server/wordpress-source';

const origin='https://weact-new.devfor.link';
const cookie=`wordpress_logged_in_${'a'.repeat(32)}=signed%7Cvalue`;
const query: CmsMediaLibraryQuery={resource:'stories.rescue',id:'wp:10',page:1,perPage:20};
const params=(input=query)=>new URLSearchParams(Object.entries(input).map(([key,value])=>[key,String(value)]));
const session=():ValidatedSourceSession=>({actorId:7,cookie,restNonce:'abc1234567',expiresAt:Date.now()+300000});
const identity={resource:query.resource,id:query.id,attachment:3,uuid:'a1421946-9047-4c01-b648-994433365967',version:1,sha:'a'.repeat(64)};
const item={id:3,alt:'구조된 동물',caption:'치료 중인 모습',width:640,height:480,
  thumbnail:{...identity,variant:'card_320'},image:{...identity,variant:'detail_960'}};
const page=()=>({...query,items:[structuredClone(item)],total:1,hasMore:false});
const request=(head=false,credentials:string|null=cookie,p=params())=>new Request('https://cms.example.test/api/cms/media-library?'+p,
  {method:head?'HEAD':'GET',headers:credentials===null?{}:{Cookie:credentials}});
const auth=()=>Response.json({actor:{id:7,label:'운영자'},restNonce:'abc1234567',expiresAt:Date.now()+300000});
const read=(value:unknown)=>new WordPressMediaLibrarySource(origin,async()=>Response.json(value)).read(query,session());
afterEach(()=>{vi.unstubAllEnvs();vi.unstubAllGlobals();vi.restoreAllMocks();});

describe('owner-bound library query',()=>{
  it('requires exactly four canonical query fields and accepts their upper bounds',()=>{
    expect(parseMediaLibraryQuery(params())).toEqual(query);
    const upper={...query,id:`wp:${Number.MAX_SAFE_INTEGER}`,page:100000,perPage:50};
    expect(parseMediaLibraryQuery(params(upper))).toEqual(upper);
  });
  it.each(Object.keys(query))('rejects absent and duplicate %s without defaults',key=>{
    const absent=params();absent.delete(key);const duplicate=params();duplicate.append(key,duplicate.get(key)!);
    for(const p of [absent,duplicate])expect(()=>parseMediaLibraryQuery(p)).toThrow(expect.objectContaining({code:'INVALID_REQUEST',status:400}));
  });
  it.each([['id','wp:0'],['id','wp:01'],['id','wp:9007199254740992'],['id','10'],['resource','adopt'],['resource','../private'],
    ['page','0'],['page','01'],['page','100001'],['page','1e2'],['perPage','0'],['perPage','51'],['perPage','+1']])
    ('rejects malformed %s=%s',(key,value)=>{const p=params();p.set(key,value);expect(()=>parseMediaLibraryQuery(p)).toThrow(expect.objectContaining({code:'INVALID_REQUEST'}));});
  it('rejects extra credentials, arbitrary URL and all unknown fields',()=>{
    for(const key of ['actor','nonce','url','key']){const p=params();p.append(key,'secret');expect(()=>parseMediaLibraryQuery(p)).toThrow();}
  });
});

describe('private library source',()=>{
  it('uses the configured fixed endpoint, numeric owner and server-only session headers',async()=>{
    const fetcher=vi.fn().mockResolvedValue(Response.json(page()));const result=await new WordPressMediaLibrarySource(origin,fetcher).read(query,session());
    expect(result).toEqual(page());const [target,init]=fetcher.mock.calls[0];const url=new URL(target);
    expect(url.origin+url.pathname).toBe(origin+'/wp-json/weact/v1/next-cms/media-library');
    expect(Object.fromEntries(url.searchParams)).toEqual({resource:query.resource,id:'10',page:'1',perPage:'20'});
    expect(init).toMatchObject({method:'GET',redirect:'error',cache:'no-store',headers:{Accept:'application/json',Cookie:cookie,'X-WP-Nonce':'abc1234567'}});
    expect(init.signal).toBeInstanceOf(AbortSignal);expect(target).not.toMatch(/signed|abc1234567/);
  });
  it('rejects unapproved origins before any transport',()=>{
    const fetcher=vi.fn();for(const bad of ['https://evil.test',origin+'/private','https://secret@weact-new.devfor.link'])expect(()=>new WordPressMediaLibrarySource(bad,fetcher)).toThrow();
    expect(fetcher).not.toHaveBeenCalled();
  });
  it('validates runtime query and session without coercion or network calls',async()=>{
    const fetcher=vi.fn();const source=new WordPressMediaLibrarySource(origin,fetcher);
    for(const bad of [{...query,page:'1'},{...query,perPage:true},{...query,actor:1},{...query,id:'wp:0'},null])
      await expect(source.read(bad as CmsMediaLibraryQuery,session())).rejects.toMatchObject({code:'INVALID_REQUEST',status:400});
    for(const bad of [null,{...session(),expiresAt:NaN},{...session(),expiresAt:1},{...session(),expiresAt:Date.now()+366*86400000},
      {...session(),actorId:0},{...session(),restNonce:1234567890},{...session(),cookie:cookie+'; analytics=secret'}])
      await expect(source.read(query,bad as ValidatedSourceSession)).rejects.toMatchObject({code:'AUTH_REQUIRED',status:401});
    expect(fetcher).not.toHaveBeenCalled();
  });
  it('drops all unknown source properties at every response level',async()=>{
    const data=page();const secret={cookie,nonce:'abc1234567',original_key:'cms/originals/private',url:'https://minio:9000/private'};
    const result=await read({...data,...secret,items:[{...item,...secret,thumbnail:{...item.thumbnail,...secret},image:{...item.image,...secret}}]});
    expect(result).toEqual(data);expect(JSON.stringify(result)).not.toMatch(/signed|abc1234567|original_key|minio/);
  });
  it('accepts coherent empty, final and out-of-range pages',async()=>{
    const sourceFor=(value:unknown)=>new WordPressMediaLibrarySource(origin,async()=>Response.json(value));
    expect(await read({...page(),items:[],total:0})).toMatchObject({items:[],total:0,hasMore:false});
    const q={...query,page:2,perPage:1};const data={...page(),...q,total:2};expect(await sourceFor(data).read(q,session())).toEqual(data);
    const beyond={...query,page:100000};const empty={...page(),...beyond,items:[],total:1000};expect(await sourceFor(empty).read(beyond,session())).toEqual(empty);
  });
  it.each(['resource','id','page','perPage','total','hasMore','items'])('rejects incoherent %s page metadata',async key=>{
    const bad:Record<string,unknown>={...page()};const changed:Record<string,unknown>={resource:'stories.press',id:'wp:11',page:2,perPage:21,total:1001,hasMore:true,items:[]};bad[key]=changed[key];
    await expect(read(bad)).rejects.toMatchObject({code:'SOURCE_UNAVAILABLE',status:503});
  });
  it('rejects duplicate attachment IDs and wrong row shape',async()=>{
    for(const value of [{...page(),total:2,items:[item,item]},{...page(),items:[null]},{...page(),total:-1},{...page(),total:1.5},null])
      await expect(read(value)).rejects.toMatchObject({code:'SOURCE_UNAVAILABLE'});
  });
  it.each([['id','3'],['id',0],['alt','a'.repeat(2001)],['alt','bad\u0000text'],['caption','a'.repeat(4001)],
    ['width',0],['width',961],['height',16385],['height','480']])('rejects invalid row %s',async(key,value)=>{
      await expect(read({...page(),items:[{...item,[key]:value}]})).rejects.toMatchObject({code:'SOURCE_UNAVAILABLE'});
    });
  it.each([['resource','stories.press'],['id','wp:11'],['attachment',4],['attachment','3'],['uuid','INVALID'],['version','1'],['version',0],['sha','A'.repeat(64)],['variant','card_640']])
    ('rejects malformed or unbound thumbnail %s',async(key,value)=>{
      await expect(read({...page(),items:[{...item,thumbnail:{...item.thumbnail,[key]:value}}]})).rejects.toMatchObject({code:'SOURCE_UNAVAILABLE'});
    });
  it('requires paired image and thumbnail to name the same canonical attachment version',async()=>{
    for(const bad of [{variant:'detail_1600'},{uuid:'b1421946-9047-4c01-b648-994433365967'},{version:2},{id:'wp:11'},{attachment:4}])
      await expect(read({...page(),items:[{...item,image:{...item.image,...bad}}]})).rejects.toMatchObject({code:'SOURCE_UNAVAILABLE'});
  });
  it.each([[400,'INVALID_REQUEST'],[401,'AUTH_REQUIRED'],[403,'FORBIDDEN'],[404,'NOT_FOUND']] as const)('preserves safe upstream %i errors',async(status,code)=>{
    await expect(new WordPressMediaLibrarySource(origin,async()=>Response.json({secret:cookie},{status})).read(query,session()))
      .rejects.toMatchObject({status,code,message:expect.not.stringContaining(cookie)});
  });
  it.each([204,206,302,422,429,500])('rejects unexpected %i without upstream body details',async status=>{
    await expect(new WordPressMediaLibrarySource(origin,async()=>new Response(null,{status})).read(query,session())).rejects.toMatchObject({code:'SOURCE_UNAVAILABLE',status:503});
  });
  it('rejects wrong MIME, invalid JSON and invalid UTF-8',async()=>{
    for(const response of [new Response('private',{headers:{'Content-Type':'text/html'}}),new Response('not json',{headers:{'Content-Type':'application/json'}}),
      new Response(Uint8Array.from([0xff]).buffer,{headers:{'Content-Type':'application/json'}})])
      await expect(new WordPressMediaLibrarySource(origin,async()=>response).read(query,session())).rejects.toMatchObject({code:'SOURCE_UNAVAILABLE'});
  });
  it('checks Content-Length and the actual two MiB stream bound',async()=>{
    for(const length of ['2097153','-1','01','999']){
      await expect(new WordPressMediaLibrarySource(origin,async()=>Response.json(page(),{headers:{'Content-Length':length}})).read(query,session())).rejects.toMatchObject({code:'SOURCE_UNAVAILABLE'});
    }
    let cancelled=false;const stream=new ReadableStream<Uint8Array>({start(c){c.enqueue(new Uint8Array(2*1024*1024+1));},cancel(){cancelled=true;}});
    await expect(new WordPressMediaLibrarySource(origin,async()=>new Response(stream,{headers:{'Content-Type':'application/json'}})).read(query,session())).rejects.toMatchObject({code:'SOURCE_UNAVAILABLE'});
    expect(cancelled).toBe(true);
  });
  it('aborts both stalled fetch and body reads after five seconds',async()=>{
    for(const kind of ['fetch','body']){
      const abort=new AbortController();const timer=vi.spyOn(AbortSignal,'timeout').mockReturnValue(abort.signal);
      const fetcher=kind==='fetch'?async()=>new Promise<Response>(()=>{}):async()=>new Response(new ReadableStream<Uint8Array>(),{headers:{'Content-Type':'application/json'}});
      const promise=new WordPressMediaLibrarySource(origin,fetcher).read(query,session());const rejected=expect(promise).rejects.toMatchObject({code:'SOURCE_UNAVAILABLE',status:503});
      await Promise.resolve();await Promise.resolve();abort.abort();await rejected;expect(timer).toHaveBeenCalledWith(5000);timer.mockRestore();
    }
  });
});

describe('private GET/HEAD library route',()=>{
  it.each([GET,HEAD])('returns anonymous401 before config/network and a bodyless HEAD',async handler=>{
    vi.stubEnv('WEACT_API_BASE_URL','');const fetcher=vi.fn();vi.stubGlobal('fetch',fetcher);
    const result=await handler(request(handler===HEAD,null));expect(result.status).toBe(401);expect(fetcher).not.toHaveBeenCalled();
    expect(result.headers.get('Cache-Control')).toBe('private, no-store');expect(result.headers.get('Vary')).toBe('Cookie');expect(result.headers.get('X-Content-Type-Options')).toBe('nosniff');
    if(handler===HEAD)expect(await result.text()).toBe('');
  });
  it.each([GET,HEAD])('online-authenticates and exposes only the clean owner-bound JSON contract',async handler=>{
    vi.stubEnv('WEACT_API_BASE_URL',origin);const fetcher=vi.fn().mockResolvedValueOnce(auth()).mockResolvedValueOnce(Response.json({...page(),secret:cookie},{headers:{'Set-Cookie':'secret=1','X-Storage-Key':'private'}}));vi.stubGlobal('fetch',fetcher);
    const result=await handler(request(handler===HEAD,`analytics=secret; ${cookie}`));expect(result.status).toBe(200);expect(fetcher).toHaveBeenCalledTimes(2);
    expect(fetcher.mock.calls[0][0]).toBe(origin+'/wp-admin/admin-post.php?action=weact_cms_session');expect(fetcher.mock.calls[1][1].headers.Cookie).toBe(cookie);
    expect(Object.fromEntries(result.headers)).toEqual({'cache-control':'private, no-store','content-type':'application/json',vary:'Cookie','x-content-type-options':'nosniff'});
    if(handler===HEAD)expect(await result.text()).toBe('');else expect(await result.json()).toEqual(page());
  });
  it('rejects malformed query before network and keeps revoked sessions forbidden',async()=>{
    vi.stubEnv('WEACT_API_BASE_URL',origin);const fetcher=vi.fn();vi.stubGlobal('fetch',fetcher);const p=params();p.append('actor','7');
    expect((await GET(request(false,cookie,p))).status).toBe(400);expect(fetcher).not.toHaveBeenCalled();
    fetcher.mockResolvedValueOnce(Response.json({secret:cookie},{status:403}));const result=await GET(request());expect(result.status).toBe(403);expect(fetcher).toHaveBeenCalledTimes(1);expect(await result.text()).not.toMatch(/signed|secret/);
  });
  it('returns a safe unavailable error for invalid configuration',async()=>{
    vi.stubEnv('WEACT_API_BASE_URL','https://secret@evil.test');const fetcher=vi.fn();vi.stubGlobal('fetch',fetcher);
    const result=await GET(request());expect(result.status).toBe(503);expect(fetcher).not.toHaveBeenCalled();expect(await result.text()).not.toMatch(/secret|evil/);
  });
});
