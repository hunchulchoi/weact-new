// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import { parseMediaUploadQuery, WordPressMediaUploadSource } from '../src/server/media-upload-source';
import { POST, GET, HEAD } from '../src/app/api/cms/media-upload/route';
import type { CmsMediaUploadQuery } from '../src/contracts/media-upload';
import type { ValidatedSourceSession } from '../src/server/wordpress-source';
const origin='http://weact-new-nginx-1';const publicOrigin='http://localhost:18082';
const cookie=`wordpress_logged_in_${'a'.repeat(32)}=signed%7Cvalue`;
const query:CmsMediaUploadQuery={resource:'stories.rescue',id:'wp:10',version:'sha256:'+'a'.repeat(64),mutationId:'01234567-89ab-cdef-0123-456789abcdef'};
const params=(value=query)=>new URLSearchParams(Object.entries(value));
const bytes=Uint8Array.from([137,80,78,71,13,10,26,10,1,2,3,4]);
const identity={resource:query.resource,id:query.id,attachment:3,uuid:'a1421946-9047-4c01-b648-994433365967',version:1,sha:'b'.repeat(64)};
const asset={id:3,alt:'구조 동물',caption:'치료 중',width:640,height:480,thumbnail:{...identity,variant:'card_320'},image:{...identity,variant:'detail_960'}};
const result=()=>({resource:query.resource,id:query.id,mutationId:query.mutationId,expiresAt:Date.now()+900000,pending:true,asset:structuredClone(asset)});
const session=():ValidatedSourceSession=>({actorId:7,cookie,restNonce:'abc1234567',expiresAt:Date.now()+300000});
function configure(){vi.stubEnv('WEACT_API_BASE_URL',origin);vi.stubEnv('WEACT_CMS_ALLOW_STAGE_HTTP','1');vi.stubEnv('WEACT_CMS_WRITE_ENABLED','1');vi.stubEnv('WEACT_CMS_WRITE_SCOPE','fixture');vi.stubEnv('WEACT_CMS_PUBLIC_ORIGIN',publicOrigin);}
const auth=()=>Response.json({actor:{id:7,label:'운영자'},restNonce:'abc1234567',expiresAt:Date.now()+300000});
function request(overrides:RequestInit={},p=params()){return new Request(publicOrigin+'/api/cms/media-upload?'+p,{method:'POST',headers:{Cookie:cookie,Origin:publicOrigin,'Content-Type':'image/png'},body:Uint8Array.from(bytes).buffer,...overrides});}
const sourceFor=(data:unknown)=>new WordPressMediaUploadSource(origin,async()=>Response.json(data));
afterEach(()=>{vi.unstubAllEnvs();vi.unstubAllGlobals();vi.restoreAllMocks();});

describe('canonical upload identity',()=>{
  it('accepts exactly four fields and safe numeric owner',()=>{expect(parseMediaUploadQuery(params())).toEqual(query);const max={...query,id:'wp:'+Number.MAX_SAFE_INTEGER};expect(parseMediaUploadQuery(params(max))).toEqual(max);});
  it.each(Object.keys(query))('rejects absent or duplicate %s',key=>{const absent=params();absent.delete(key);const duplicate=params();duplicate.append(key,duplicate.get(key)!);for(const p of [absent,duplicate])expect(()=>parseMediaUploadQuery(p)).toThrow(expect.objectContaining({code:'INVALID_REQUEST',status:400}));});
  it.each([['resource','adopt'],['resource','../private'],['id','wp:0'],['id','wp:01'],['id','wp:9007199254740992'],['version','a'.repeat(64)],['version','sha256:'+'A'.repeat(64)],['mutationId',query.mutationId.toUpperCase()],['mutationId','invalid']])('rejects bad %s',(key,value)=>{const p=params();p.set(key,value);expect(()=>parseMediaUploadQuery(p)).toThrow();});
  it('rejects all credential, filename and parent overrides',()=>{for(const key of ['actor','nonce','url','key','filename','parent','meta']){const p=params();p.append(key,'private');expect(()=>parseMediaUploadQuery(p)).toThrow();}});
});

describe('fixture-only bounded upload source',()=>{
  it('posts raw snapshot bytes only to fixed source with selected credentials and MIME',async()=>{
    configure();const data=result();const fetcher=vi.fn().mockResolvedValue(Response.json(data));const source=new WordPressMediaUploadSource(origin,fetcher);
    expect(await source.upload(query,session(),bytes,'image/png')).toEqual(data);
    const [target,init]=fetcher.mock.calls[0];const url=new URL(target);expect(url.origin+url.pathname).toBe(origin+'/wp-json/weact/v1/next-cms/media-upload');
    expect(Object.fromEntries(url.searchParams)).toEqual({...query,id:'10'});
    expect(init).toMatchObject({method:'POST',redirect:'error',cache:'no-store',headers:{Accept:'application/json',Cookie:cookie,'X-WP-Nonce':'abc1234567','Content-Type':'image/png'}});
    expect(new Uint8Array(init.body)).toEqual(bytes);expect(init.signal).toBeInstanceOf(AbortSignal);expect(target).not.toMatch(/signed|abc1234567|filename/);
  });
  it('requires fixture write enablement before transport',async()=>{
    configure();vi.stubEnv('WEACT_CMS_WRITE_ENABLED','0');const fetcher=vi.fn();await expect(new WordPressMediaUploadSource(origin,fetcher).upload(query,session(),bytes,'image/png')).rejects.toMatchObject({code:'WRITE_DISABLED',status:503});expect(fetcher).not.toHaveBeenCalled();
  });
  it('rejects unapproved origin and public production writes',()=>{
    configure();const fetcher=vi.fn();expect(()=>new WordPressMediaUploadSource('https://evil.test',fetcher)).toThrow();expect(()=>new WordPressMediaUploadSource('https://weact-new.devfor.link',fetcher)).toThrow();expect(fetcher).not.toHaveBeenCalled();
  });
  it('requires live canonical sessions and runtime query/body fields',async()=>{
    configure();const fetcher=vi.fn();const source=new WordPressMediaUploadSource(origin,fetcher);
    for(const bad of [null,{...session(),expiresAt:1},{...session(),expiresAt:NaN},{...session(),actorId:0},{...session(),restNonce:1234567890},{...session(),cookie:cookie+'; analytics=secret'}])await expect(source.upload(query,bad as ValidatedSourceSession,bytes,'image/png')).rejects.toMatchObject({code:'AUTH_REQUIRED'});
    for(const bad of [null,{...query,version:'invalid'},{...query,actor:1},{...query,id:10}])await expect(source.upload(bad as CmsMediaUploadQuery,session(),bytes,'image/png')).rejects.toMatchObject({code:'INVALID_REQUEST'});
    for(const body of [new Uint8Array(11),new Uint8Array(20971521),[1,2,3]])await expect(source.upload(query,session(),body as Uint8Array,'image/png')).rejects.toMatchObject({code:'INVALID_REQUEST'});
    for(const mime of ['image/svg+xml','image/png; charset=UTF-8','IMAGE/PNG','multipart/form-data'])await expect(source.upload(query,session(),bytes,mime as 'image/png')).rejects.toMatchObject({code:'INVALID_REQUEST'});
    expect(fetcher).not.toHaveBeenCalled();
  });
  it('drops unknown properties at result, row and identity levels',async()=>{
    configure();const data=result();const secret={cookie,nonce:'abc1234567',filename:'private.jpg',key:'cms/originals/private',url:'https://minio:9000/private'};
    const response={...data,...secret,asset:{...data.asset,...secret,thumbnail:{...data.asset.thumbnail,...secret},image:{...data.asset.image,...secret}}};
    const actual=await sourceFor(response).upload(query,session(),bytes,'image/png');expect(actual).toEqual(data);expect(JSON.stringify(actual)).not.toMatch(/signed|abc1234567|originals|minio|filename/);
  });
  it.each(['resource','id','mutationId','pending','expiresAt','asset'])('rejects incoherent result %s',async key=>{
    configure();const data:Record<string,unknown>=result();const bad:Record<string,unknown>={resource:'stories.press',id:'wp:11',mutationId:'11234567-89ab-cdef-0123-456789abcdef',pending:false,expiresAt:Date.now()+31*60000,asset:null};data[key]=bad[key];await expect(sourceFor(data).upload(query,session(),bytes,'image/png')).rejects.toMatchObject({code:'SOURCE_UNAVAILABLE',status:503});
  });
  it('rejects expired/fractional expiry and malformed or mismatched asset identities',async()=>{
    configure();for(const expiry of [1,NaN,Date.now()+1000.5])await expect(sourceFor({...result(),expiresAt:expiry}).upload(query,session(),bytes,'image/png')).rejects.toMatchObject({code:'SOURCE_UNAVAILABLE'});
    for(const bad of [{id:0},{width:961},{height:16385},{alt:'x'.repeat(2001)},{caption:'x'.repeat(4001)},{thumbnail:{...asset.thumbnail,attachment:4}},{thumbnail:{...asset.thumbnail,variant:'card_640'}},{image:{...asset.image,version:2}},{image:{...asset.image,uuid:'b1421946-9047-4c01-b648-994433365967'}},{image:{...asset.image,sha:'A'.repeat(64)}}])await expect(sourceFor({...result(),asset:{...asset,...bad}}).upload(query,session(),bytes,'image/png')).rejects.toMatchObject({code:'SOURCE_UNAVAILABLE'});
  });
  it.each([[400,'INVALID_REQUEST'],[401,'AUTH_REQUIRED'],[403,'FORBIDDEN'],[404,'NOT_FOUND'],[409,'CONFLICT'],[422,'UNSUPPORTED_CONTENT'],[413,'INVALID_REQUEST']] as const)('maps safe upstream %i errors',async(status,code)=>{
    configure();await expect(new WordPressMediaUploadSource(origin,async()=>Response.json({secret:cookie},{status})).upload(query,session(),bytes,'image/png')).rejects.toMatchObject({status:status===413?400:status,code,message:expect.not.stringContaining(cookie)});
  });
  it('rejects unexpected status/MIME/JSON/UTF8 and raw transport details',async()=>{
    configure();for(const response of [new Response(null,{status:204}),new Response(null,{status:302}),new Response('private',{headers:{'Content-Type':'text/html'}}),new Response('broken json',{headers:{'Content-Type':'application/json'}}),new Response(Uint8Array.from([255]).buffer,{headers:{'Content-Type':'application/json'}})])await expect(new WordPressMediaUploadSource(origin,async()=>response).upload(query,session(),bytes,'image/png')).rejects.toMatchObject({code:'SOURCE_UNAVAILABLE',status:503});
    await expect(new WordPressMediaUploadSource(origin,async()=>{throw new Error(cookie+' minio:9000 private');}).upload(query,session(),bytes,'image/png')).rejects.toMatchObject({code:'SOURCE_UNAVAILABLE',message:expect.not.stringMatching(/signed|minio|private/)});
  });
  it('bounds JSON headers and actual response stream to 64 KiB',async()=>{
    configure();for(const size of ['65537','01','-1','999'])await expect(new WordPressMediaUploadSource(origin,async()=>Response.json(result(),{headers:{'Content-Length':size}})).upload(query,session(),bytes,'image/png')).rejects.toMatchObject({code:'SOURCE_UNAVAILABLE'});
    let cancelled=false;const body=new ReadableStream<Uint8Array>({start(c){c.enqueue(new Uint8Array(65537));},cancel(){cancelled=true;}});await expect(new WordPressMediaUploadSource(origin,async()=>new Response(body,{headers:{'Content-Type':'application/json'}})).upload(query,session(),bytes,'image/png')).rejects.toMatchObject({code:'SOURCE_UNAVAILABLE'});expect(cancelled).toBe(true);
  });
  it('bounds stalled fetch and response reads to 60 seconds',async()=>{
    configure();for(const kind of ['fetch','body']){const abort=new AbortController();const timeout=vi.spyOn(AbortSignal,'timeout').mockReturnValue(abort.signal);const fetcher=kind==='fetch'?async()=>new Promise<Response>(()=>{}):async()=>new Response(new ReadableStream<Uint8Array>(),{headers:{'Content-Type':'application/json'}});const promise=new WordPressMediaUploadSource(origin,fetcher).upload(query,session(),bytes,'image/png');const rejected=expect(promise).rejects.toMatchObject({code:'SOURCE_UNAVAILABLE'});await Promise.resolve();await Promise.resolve();abort.abort();await rejected;expect(timeout).toHaveBeenCalledWith(60000);timeout.mockRestore();}
  });
  it('honors an incoming abort during the source upload',async()=>{
    configure();const abort=new AbortController();const fetcher=vi.fn().mockImplementation(()=>new Promise<Response>(()=>{}));const promise=new WordPressMediaUploadSource(origin,fetcher).upload(query,session(),bytes,'image/png',abort.signal);const rejected=expect(promise).rejects.toMatchObject({code:'SOURCE_UNAVAILABLE'});abort.abort();await rejected;expect(fetcher.mock.calls[0][1].signal.aborted).toBe(true);
  });
  it('accepts exactly 20 MiB and snapshots bytes before an asynchronous caller mutation',async()=>{
    configure();const input=new Uint8Array(20*1024*1024);const data=result();let resolve!:(response:Response)=>void;
    const fetcher=vi.fn().mockImplementation(()=>new Promise<Response>(r=>{resolve=r;}));
    const promise=new WordPressMediaUploadSource(origin,fetcher).upload(query,session(),input,'image/jpeg');
    input[0]=255;const sent=fetcher.mock.calls[0][1].body as Uint8Array;
    expect(sent.byteLength).toBe(20971520);expect(sent[0]).toBe(0);
    resolve(Response.json(data));expect(await promise).toEqual(data);
  });
  it('uses an exact future expiry boundary and validates chunked UTF-8 JSON with Content-Length',async()=>{
    configure();const now=Date.now();vi.spyOn(Date,'now').mockReturnValue(now);
    const data={...result(),expiresAt:now+30*60000,asset:{...asset,alt:'가'.repeat(1998)+'😀'}};
    const encoded=new TextEncoder().encode(JSON.stringify(data));
    const stream=new ReadableStream<Uint8Array>({start(c){for(let i=0;i<encoded.length;i+=7)c.enqueue(encoded.slice(i,i+7));c.close();}});
    const source=new WordPressMediaUploadSource(origin,async()=>new Response(stream,{headers:{'Content-Type':'application/json','Content-Length':String(encoded.byteLength)}}));
    expect(await source.upload(query,session(),bytes,'image/png')).toEqual(data);
    for(const expiresAt of [now,now+30*60000+1])await expect(sourceFor({...data,expiresAt}).upload(query,session(),bytes,'image/png')).rejects.toMatchObject({code:'SOURCE_UNAVAILABLE'});
  });
});

describe('raw upload POST boundary',()=>{
  it('rejects anonymous before configuration/network',async()=>{vi.stubEnv('WEACT_API_BASE_URL','');const fetcher=vi.fn();vi.stubGlobal('fetch',fetcher);const r=await POST(request({headers:{Origin:publicOrigin,'Content-Type':'image/png'}}));expect(r.status).toBe(401);expect(fetcher).not.toHaveBeenCalled();});
  it.each([null,'null','https://evil.test',publicOrigin+'/','https://localhost:18082'])('requires exact Origin %s',async value=>{
    configure();const fetcher=vi.fn();vi.stubGlobal('fetch',fetcher);const headers:Record<string,string>={Cookie:cookie,'Content-Type':'image/png'};if(value!==null)headers.Origin=value;const r=await POST(request({headers}));expect(r.status).toBe(403);expect(fetcher).not.toHaveBeenCalled();
  });
  it('fails closed when writes are disabled before auth/source requests',async()=>{configure();vi.stubEnv('WEACT_CMS_WRITE_ENABLED','0');const fetcher=vi.fn();vi.stubGlobal('fetch',fetcher);expect((await POST(request())).status).toBe(503);expect(fetcher).not.toHaveBeenCalled();});
  it('validates online then sends raw file bytes without a filename or browser credentials in JSON',async()=>{
    configure();const data=result();const fetcher=vi.fn().mockResolvedValueOnce(auth()).mockResolvedValueOnce(Response.json({...data,secret:cookie},{headers:{'Set-Cookie':'secret=1'}}));vi.stubGlobal('fetch',fetcher);const r=await POST(request({headers:{Origin:publicOrigin,Cookie:`analytics=secret; ${cookie}`,'Content-Type':'image/png','Content-Length':String(bytes.length)}}));expect(r.status).toBe(200);expect(await r.json()).toEqual(data);expect(fetcher).toHaveBeenCalledTimes(2);expect(fetcher.mock.calls[1][1].headers.Cookie).toBe(cookie);expect(new Uint8Array(fetcher.mock.calls[1][1].body)).toEqual(bytes);expect(Object.fromEntries(r.headers)).toEqual({'cache-control':'private, no-store','content-type':'application/json',vary:'Cookie','x-content-type-options':'nosniff'});
  });
  it('does not forward bodies for revoked sessions, malformed identity or unsafe MIME',async()=>{
    configure();const fetcher=vi.fn().mockResolvedValueOnce(Response.json({private:cookie},{status:403}));vi.stubGlobal('fetch',fetcher);expect((await POST(request())).status).toBe(403);expect(fetcher).toHaveBeenCalledTimes(1);fetcher.mockClear();const p=params();p.append('filename','secret.jpg');expect((await POST(request({},p))).status).toBe(400);expect(fetcher).not.toHaveBeenCalled();
    for(const mime of ['multipart/form-data','image/png; charset=UTF-8','image/svg+xml']){const r=await POST(request({headers:{Cookie:cookie,Origin:publicOrigin,'Content-Type':mime}}));expect(r.status).toBe(400);expect(fetcher).not.toHaveBeenCalled();}
  });
  it('rejects short/oversized/mismatched raw bodies with safe 400',async()=>{
    configure();for(const body of [new Uint8Array(11),new Uint8Array(20971521)]){const fetcher=vi.fn().mockResolvedValueOnce(auth());vi.stubGlobal('fetch',fetcher);const r=await POST(request({body:body.buffer}));expect(r.status).toBe(400);expect(fetcher).toHaveBeenCalledTimes(1);}
    for(const length of ['0','01','-1','20971521','13']){const fetcher=vi.fn().mockResolvedValueOnce(auth());vi.stubGlobal('fetch',fetcher);const r=await POST(request({headers:{Cookie:cookie,Origin:publicOrigin,'Content-Type':'image/png','Content-Length':length}}));expect(r.status).toBe(400);expect(fetcher.mock.calls.length).toBeLessThanOrEqual(1);}
  });
  it('cancels incoming stalled stream and never sends an upstream upload',async()=>{
    configure();const abort=new AbortController();const fetcher=vi.fn().mockResolvedValueOnce(auth());vi.stubGlobal('fetch',fetcher);let cancelled=false;const body=new ReadableStream<Uint8Array>({cancel(){cancelled=true;}});const req=request({body,signal:abort.signal,duplex:'half'} as RequestInit);const promise=POST(req);await new Promise(resolve=>setTimeout(resolve,0));abort.abort();const r=await promise;expect(r.status).toBe(503);expect(fetcher).toHaveBeenCalledTimes(1);expect(cancelled).toBe(true);
  });
  it.each([GET,HEAD])('rejects non-POST methods without contacting source',async handler=>{vi.stubEnv('WEACT_API_BASE_URL','');const fetcher=vi.fn();vi.stubGlobal('fetch',fetcher);const r=await handler();expect(r.status).toBe(405);expect(r.headers.get('Allow')).toBe('POST');expect(r.headers.get('Cache-Control')).toBe('private, no-store');expect(fetcher).not.toHaveBeenCalled();if(handler===HEAD)expect(await r.text()).toBe('');});
});
