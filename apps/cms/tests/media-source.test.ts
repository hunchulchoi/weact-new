// @vitest-environment node
import { createHash } from 'node:crypto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { parseMediaQuery, WordPressMediaSource } from '../src/server/media-source';
import { GET, HEAD } from '../src/app/api/cms/media/route';
import type { CmsMediaIdentity } from '../src/contracts/media';
import type { ValidatedSourceSession } from '../src/server/wordpress-source';

const origin = 'https://weact-new.devfor.link';
const cookie = `wordpress_logged_in_${'a'.repeat(32)}=signed%7Cvalue`;
const bytes = Uint8Array.from(Buffer.from('524946461000000057454250565038200400000001020304', 'hex'));
const identity: CmsMediaIdentity = { resource:'stories.rescue', id:'wp:10', attachment:23,
  uuid:'e1421946-9047-4c01-b648-994433365967', version:2,
  sha:createHash('sha256').update(bytes).digest('hex'), variant:'card_640' };
const params = (value = identity) => new URLSearchParams(Object.entries(value).map(([key, value]) => [key, String(value)]));
const session = (): ValidatedSourceSession => ({ actorId:7, cookie, restNonce:'abc1234567', expiresAt:Date.now()+300000 });
const webp = (body: Uint8Array = bytes, headers: Record<string,string> = {}) => new Response(Uint8Array.from(body).buffer, {
  headers:{'Content-Type':'image/webp', ...headers},
});
const auth = () => Response.json({actor:{id:7,label:'운영자'},restNonce:'abc1234567',expiresAt:Date.now()+300000});
const request = (method = 'GET', query = params(), credentials: string | null = cookie) => new Request(
  'https://cms.example.test/api/cms/media?' + query,
  {method, headers:credentials === null ? {} : {Cookie:credentials}},
);
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe('canonical CMS media query', () => {
  it('parses exactly seven bounded identity fields', () => {
    expect(parseMediaQuery(params())).toEqual(identity);
    const maximum = {...identity,id:`wp:${Number.MAX_SAFE_INTEGER}`,attachment:Number.MAX_SAFE_INTEGER,version:Number.MAX_SAFE_INTEGER};
    expect(parseMediaQuery(params(maximum))).toEqual(maximum);
  });
  it('accepts only the nine CMS resources and four canonical variants', () => {
    for (const resource of ['about','volunteer','donate','stories.intro','stories.rescue','stories.animal_updates','stories.press','stories.notice','stories.report'])
      expect(parseMediaQuery(params({...identity,resource})).resource).toBe(resource);
    for (const variant of ['card_320','card_640','detail_960','detail_1600'] as const)
      expect(parseMediaQuery(params({...identity,variant})).variant).toBe(variant);
  });
  it.each(Object.keys(identity))('rejects missing or duplicated %s', key => {
    const missing=params();missing.delete(key);
    const duplicate=params();duplicate.append(key,duplicate.get(key)!);
    for (const query of [missing,duplicate]) expect(() => parseMediaQuery(query)).toThrow(expect.objectContaining({code:'INVALID_REQUEST',status:400}));
  });
  it.each([
    ['resource','adopt'],['resource','../private'],['id','wp:0'],['id','wp:01'],['id','wp:9007199254740992'],['id','10'],
    ['attachment','0'],['attachment','01'],['attachment','1e2'],['attachment','9007199254740992'],['attachment','+1'],
    ['version','-1'],['version','2.0'],['version',' 2'],['uuid',identity.uuid.toUpperCase()],['uuid','not-uuid'],
    ['sha',identity.sha.toUpperCase()],['sha','a'.repeat(63)],['variant','original'],
  ])('rejects noncanonical %s=%s', (key,value) => {
    const query=params();query.set(key,value);
    expect(() => parseMediaQuery(query)).toThrow(expect.objectContaining({code:'INVALID_REQUEST',status:400}));
  });
  it('rejects URL, storage key, credentials and other unknown query fields', () => {
    for (const key of ['url','key','cookie','nonce','actor','']) {
      const query=params();query.append(key,'secret');
      expect(() => parseMediaQuery(query)).toThrow(expect.objectContaining({code:'INVALID_REQUEST'}));
    }
  });
});

describe('fixed-origin private WebP transport', () => {
  it('fetches only the numeric source identity with authenticated server headers', async () => {
    const fetcher=vi.fn().mockResolvedValue(webp(bytes,{'Content-Length':String(bytes.length)}));
    const result=await new WordPressMediaSource(origin,fetcher).read(identity,session());
    expect(result).toEqual(bytes);
    const [target,init]=fetcher.mock.calls[0];const url=new URL(target);
    expect(url.origin).toBe(origin);expect(url.pathname).toBe('/wp-json/weact/v1/next-cms/media');
    expect(Object.fromEntries(url.searchParams)).toEqual({...Object.fromEntries(params()),id:'10'});
    expect(init).toMatchObject({method:'GET',cache:'no-store',redirect:'error',headers:{Accept:'image/webp',Cookie:cookie,'X-WP-Nonce':'abc1234567'}});
    expect(init.signal).toBeInstanceOf(AbortSignal);expect(target).not.toMatch(/signed|abc1234567/);
  });
  it('rejects arbitrary origins before network access', () => {
    const fetcher=vi.fn();
    for (const bad of ['https://evil.test','https://weact-new.devfor.link/private','https://secret@weact-new.devfor.link'])
      expect(() => new WordPressMediaSource(bad,fetcher)).toThrow();
    expect(fetcher).not.toHaveBeenCalled();
  });
  it('requires a live, bounded, canonical source session before fetching', async () => {
    const fetcher=vi.fn();const source=new WordPressMediaSource(origin,fetcher);
    for (const s of [null,{...session(),actorId:0},{...session(),expiresAt:1},{...session(),expiresAt:NaN},
      {...session(),expiresAt:Date.now()+366*86400000},{...session(),cookie:cookie+'; analytics=secret'},
      {...session(),restNonce:'bad\r\nnonce'}])
      await expect(source.read(identity,s as ValidatedSourceSession)).rejects.toMatchObject({code:'AUTH_REQUIRED',status:401});
    expect(fetcher).not.toHaveBeenCalled();
  });
  it('validates runtime identity without coercing numbers or accepting extra fields', async () => {
    const fetcher=vi.fn();const source=new WordPressMediaSource(origin,fetcher);
    for (const value of [{...identity,attachment:'23'},{...identity,version:true},{...identity,id:'wp:0'},{...identity,url:'https://evil.test'},null])
      await expect(source.read(value as CmsMediaIdentity,session())).rejects.toMatchObject({code:'INVALID_REQUEST',status:400});
    expect(fetcher).not.toHaveBeenCalled();
  });
  it.each([[400,'INVALID_REQUEST'],[401,'AUTH_REQUIRED'],[403,'FORBIDDEN'],[404,'NOT_FOUND']] as const)
    ('preserves safe upstream %i status without exposing its private body', async (status,code) => {
      await expect(new WordPressMediaSource(origin,async()=>Response.json({secret:cookie},{status})).read(identity,session()))
        .rejects.toMatchObject({status,code,message:expect.not.stringContaining(cookie)});
    });
  it.each([204,206,301,429,500])('maps unexpected upstream %i to safe unavailable', async status => {
    await expect(new WordPressMediaSource(origin,async()=>new Response(null,{status})).read(identity,session()))
      .rejects.toMatchObject({code:'SOURCE_UNAVAILABLE',status:503});
  });
  it.each(['text/html','image/png','application/json',''])('rejects MIME %s', async mime => {
    await expect(new WordPressMediaSource(origin,async()=>webp(bytes,{'Content-Type':mime})).read(identity,session()))
      .rejects.toMatchObject({code:'SOURCE_UNAVAILABLE',status:503});
  });
  it.each(['0','-1','01','1.5','9007199254740992','20971521',String(bytes.length+1)])('rejects invalid/mismatched Content-Length %s', async size => {
    await expect(new WordPressMediaSource(origin,async()=>webp(bytes,{'Content-Length':size})).read(identity,session()))
      .rejects.toMatchObject({code:'SOURCE_UNAVAILABLE',status:503});
  });
  it('enforces the stream limit even when Content-Length is absent', async () => {
    let cancelled=false;
    const stream=new ReadableStream<Uint8Array>({start(controller){controller.enqueue(new Uint8Array(20*1024*1024+1));},cancel(){cancelled=true;}});
    await expect(new WordPressMediaSource(origin,async()=>new Response(stream,{headers:{'Content-Type':'image/webp'}})).read(identity,session()))
      .rejects.toMatchObject({code:'SOURCE_UNAVAILABLE',status:503});
    expect(cancelled).toBe(true);
  });
  it('accepts a chunked body only after its complete header and digest verify', async () => {
    const stream=new ReadableStream<Uint8Array>({start(controller){for(let i=0;i<bytes.length;i+=3)controller.enqueue(bytes.slice(i,i+3));controller.close();}});
    expect(await new WordPressMediaSource(origin,async()=>new Response(stream,{headers:{'Content-Type':'image/webp'}})).read(identity,session())).toEqual(bytes);
  });
  it('rejects forged WebP headers, truncation, and a valid header with the wrong digest', async () => {
    for (const body of [bytes.slice(0,8),Uint8Array.from(Buffer.from('<html>private source</html>'))]) {
      const matching={...identity,sha:createHash('sha256').update(body).digest('hex')};
      await expect(new WordPressMediaSource(origin,async()=>webp(body)).read(matching,session())).rejects.toMatchObject({code:'SOURCE_UNAVAILABLE'});
    }
    await expect(new WordPressMediaSource(origin,async()=>webp()).read({...identity,sha:'0'.repeat(64)},session())).rejects.toMatchObject({code:'SOURCE_UNAVAILABLE'});
  });
  it('bounds stalled network and stream reads to the configured timeout', async () => {
    for (const stall of ['fetch','body']) {
      const abort=new AbortController();const timer=vi.spyOn(AbortSignal,'timeout').mockReturnValue(abort.signal);
      const fetcher=stall==='fetch' ? async()=>new Promise<Response>(()=>{}) : async()=>new Response(new ReadableStream<Uint8Array>(),{headers:{'Content-Type':'image/webp'}});
      const result=new WordPressMediaSource(origin,fetcher).read(identity,session());
      const rejected=expect(result).rejects.toMatchObject({code:'SOURCE_UNAVAILABLE',status:503});
      await Promise.resolve();await Promise.resolve();abort.abort();await rejected;
      expect(timer).toHaveBeenCalledWith(5000);timer.mockRestore();
    }
  });
  it('does not leak transport exception details', async () => {
    await expect(new WordPressMediaSource(origin,async()=>{throw new Error(cookie+' internal minio:9000 secret');}).read(identity,session()))
      .rejects.toMatchObject({code:'SOURCE_UNAVAILABLE',status:503,message:expect.not.stringMatching(/signed|minio|secret/)});
  });
});

describe('same-origin GET and HEAD media route', () => {
  it.each([GET,HEAD])('rejects anonymous requests before reading config or contacting a source', async handler => {
    vi.stubEnv('WEACT_API_BASE_URL','');const fetcher=vi.fn();vi.stubGlobal('fetch',fetcher);
    const result=await handler(request(handler===HEAD?'HEAD':'GET',params(),null));
    expect(result.status).toBe(401);expect(fetcher).not.toHaveBeenCalled();
    expect(result.headers.get('Cache-Control')).toBe('private, no-store');expect(result.headers.get('Vary')).toBe('Cookie');
    expect(result.headers.get('X-Content-Type-Options')).toBe('nosniff');
    if(handler===HEAD)expect(await result.text()).toBe('');
  });
  it('rejects malformed query before any authenticated network request', async () => {
    vi.stubEnv('WEACT_API_BASE_URL',origin);const fetcher=vi.fn();vi.stubGlobal('fetch',fetcher);
    const query=params();query.append('nonce','secret');
    expect((await GET(request('GET',query))).status).toBe(400);expect(fetcher).not.toHaveBeenCalled();
  });
  it.each([GET,HEAD])('authenticates online and returns only verified binary response headers', async handler => {
    vi.stubEnv('WEACT_API_BASE_URL',origin);
    const fetcher=vi.fn().mockResolvedValueOnce(auth()).mockResolvedValueOnce(webp(bytes,{
      'Content-Length':String(bytes.length),'Set-Cookie':'private=secret',Location:'https://evil.test','X-Storage-Key':'secret',ETag:'source-secret',
    }));vi.stubGlobal('fetch',fetcher);
    const result=await handler(request(handler===HEAD?'HEAD':'GET',params(),`analytics=secret; ${cookie}`));
    expect(result.status).toBe(200);expect(fetcher).toHaveBeenCalledTimes(2);
    expect(fetcher.mock.calls[0][0]).toBe(origin+'/wp-admin/admin-post.php?action=weact_cms_session');
    expect(fetcher.mock.calls[1][1].headers.Cookie).toBe(cookie);
    expect(Object.fromEntries(result.headers)).toEqual({'cache-control':'private, no-store','content-length':String(bytes.length),
      'content-type':'image/webp',vary:'Cookie','x-content-type-options':'nosniff'});
    expect(new Uint8Array(await result.arrayBuffer())).toEqual(handler===HEAD?new Uint8Array():bytes);
  });
  it.each([GET,HEAD])('keeps revoked sessions forbidden and does not make a media request', async handler => {
    vi.stubEnv('WEACT_API_BASE_URL',origin);
    const fetcher=vi.fn().mockResolvedValue(Response.json({secret:cookie},{status:403}));vi.stubGlobal('fetch',fetcher);
    const result=await handler(request(handler===HEAD?'HEAD':'GET'));
    expect(result.status).toBe(403);expect(fetcher).toHaveBeenCalledTimes(1);
    expect(await result.text()).not.toMatch(/signed|abc1234567|secret/);
  });
  it('returns safe errors for invalid configuration and failed media integrity', async () => {
    vi.stubEnv('WEACT_API_BASE_URL','https://secret@evil.test');const fetcher=vi.fn();vi.stubGlobal('fetch',fetcher);
    const invalid=await GET(request());expect(invalid.status).toBe(503);expect(fetcher).not.toHaveBeenCalled();
    expect(await invalid.text()).not.toMatch(/evil|secret/);
    vi.stubEnv('WEACT_API_BASE_URL',origin);fetcher.mockResolvedValueOnce(auth()).mockResolvedValueOnce(webp(new Uint8Array(12)));
    const broken=await GET(request());expect(broken.status).toBe(503);expect(await broken.text()).not.toMatch(/signed|abc1234567/);
  });
});
