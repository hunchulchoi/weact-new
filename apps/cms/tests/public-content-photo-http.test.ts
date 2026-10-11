// @vitest-environment node
import {describe,it,expect,vi,afterEach} from 'vitest';
import sharp from 'sharp';
import {createHash} from 'node:crypto';
import {createPublicContentPhotoHandler,publicContentPhotoMethodNotAllowed} from '@/server/public-content-photo-http';
import {GET,HEAD,POST,PUT,PATCH,DELETE,OPTIONS} from '@/app/public/photos/[id]/route';
import {PublicContentSourceError} from '@/server/public-content-error';
const origin='https://weact-new.devfor.link',id='abcdef12-1234-4234-8234-123456789012',documentVersion='sha256:'+'a'.repeat(64);
const input={publicId:id,documentVersion,variant:'card_320' as const};
const config=()=>({publicOrigin:origin});
const query=()=>new URLSearchParams({documentVersion,variant:'card_320'}).toString();
const request=(suffix='?'+query(),method='GET')=>new Request(origin+'/public/photos/'+id+suffix,{method,headers:{Cookie:'wordpress_logged_in_test=SECRET',Authorization:'Bearer SECRET'}});
const image=async()=>{const bytes=new Uint8Array(await sharp({create:{width:32,height:32,channels:3,background:'#146d63'}}).webp().toBuffer());return {bytes,mime:'image/webp' as const,width:32,height:32,alt:'사진',sha:createHash('sha256').update(bytes).digest('hex')};};
afterEach(()=>{vi.useRealTimers();vi.restoreAllMocks();});
describe('anonymous public photo HTTP boundary',()=>{
 it('serves from native origin config without WEACT_API_BASE_URL',async()=>{vi.stubEnv('NODE_ENV','production');vi.stubEnv('WEACT_CMS_PUBLIC_ORIGIN',origin);vi.stubEnv('WEACT_API_BASE_URL','');try{const sourceFactory=vi.fn(()=>({read:async()=>await image()}));const response=await createPublicContentPhotoHandler({sourceFactory})(request(),id);expect(response.status).toBe(200);expect(sourceFactory).toHaveBeenCalledExactlyOnceWith(origin);}finally{vi.unstubAllEnvs();}});
 it('returns only verified bytes with privacy/noindex/sizing headers and never forwards incoming credentials',async()=>{
  const result=await image(),read=vi.fn(async()=>result),handler=createPublicContentPhotoHandler({config,sourceFactory:()=>({read})}),response=await handler(request(),id);
  expect(response.status).toBe(200);expect(new Uint8Array(await response.arrayBuffer())).toEqual(result.bytes);expect(read).toHaveBeenCalledWith(input,expect.any(AbortSignal));expect(response.headers.get('content-type')).toBe('image/webp');expect(response.headers.get('content-length')).toBe(String(result.bytes.length));expect(response.headers.get('x-weact-image-width')).toBe('32');expect(response.headers.get('x-weact-image-height')).toBe('32');expect(response.headers.get('cache-control')).toBe('private, no-store');expect(response.headers.get('x-robots-tag')).toBe('noindex, nofollow, noarchive');expect(response.headers.get('x-content-type-options')).toBe('nosniff');expect(response.headers.get('vary')).toBeNull();expect(response.headers.get('set-cookie')).toBeNull();expect(response.headers.get('etag')).toBeNull();
 });
 it.each(['HEAD','POST','PUT','PATCH','DELETE','OPTIONS'])('rejects %s before resolving config/source',async method=>{const sourceFactory=vi.fn(),bad=vi.fn(()=>{throw new Error('PRIVATE');}),response=await createPublicContentPhotoHandler({config:bad,sourceFactory})(request('',method),id);expect(response.status).toBe(405);expect(response.headers.get('allow')).toBe('GET');expect(sourceFactory).not.toHaveBeenCalled();expect(bad).not.toHaveBeenCalled();if(method==='HEAD')expect(await response.text()).toBe('');});
 it.each(['','?documentVersion='+documentVersion,'?'+query()+'&variant=card_320','?'+query()+'&url=https://evil','?'+query().replace('%3A',':'),'?'+query().replace('%3A','%3a'),'?'+query().replace('variant=card_320','variant=detail_960'),'?'+query().replace('documentVersion','%64ocumentVersion'),'?'+query()+'&extra=%FF','?'+query()+'&extra=%'])('rejects ambiguous/noncanonical raw queries %s before network',async suffix=>{const sourceFactory=vi.fn();expect((await createPublicContentPhotoHandler({config,sourceFactory})(request(suffix),id)).status).toBe(400);expect(sourceFactory).not.toHaveBeenCalled();});
 it.each([id.toUpperCase(),'../secret','wp:17',id+'\n'])('rejects invalid or inconsistent path identities %s',async publicId=>{const sourceFactory=vi.fn();expect((await createPublicContentPhotoHandler({config,sourceFactory})(request(),publicId)).status).toBe(400);expect(sourceFactory).not.toHaveBeenCalled();});
 it('rejects percent-encoded identity aliases and extra pathname segments',async()=>{const sourceFactory=vi.fn();for(const path of ['/public/photos/'+id.replace('a','%61'),'/public/photos/'+id+'/', '/public/photos/'+id+'/extra'])expect((await createPublicContentPhotoHandler({config,sourceFactory})(new Request(origin+path+'?'+query()),id)).status).toBe(400);expect(sourceFactory).not.toHaveBeenCalled();});
 it.each([400,404,409,503] as const)('maps source safe errors %s without remote error details',async status=>{const code=({400:'INVALID_REQUEST',404:'NOT_FOUND',409:'CONFLICT',503:'SOURCE_UNAVAILABLE'} as const)[status],read=async()=>{throw new PublicContentSourceError(code,status);},response=await createPublicContentPhotoHandler({config,sourceFactory:()=>({read})})(request(),id);expect(response.status).toBe(status);expect(response.headers.get('cache-control')).toBe('private, no-store');expect(await response.text()).not.toMatch(/SECRET|sql|Cookie/);});
 it('does not expose raw resolver errors',async()=>{const response=await createPublicContentPhotoHandler({config,sourceFactory:()=>{throw new Error('PRIVATE raw SQL');}})(request(),id);expect(response.status).toBe(503);expect(await response.text()).not.toContain('PRIVATE');});
 it.each([{mime:'text/html'},{width:33},{height:31},{width:321},{width:0},{width:1.5},{bytes:new Uint8Array(11)},{bytes:new Uint8Array(20*1024*1024+1)},{sha:'b'.repeat(64)},{cookie:'SECRET'},{height:16385},{alt:'x'.repeat(501)},{alt:'\ud800'}])('fails closed on malformed internal verified result case %#',async patch=>{const value={...await image(),...patch},read=async()=>value;expect((await createPublicContentPhotoHandler({config,sourceFactory:()=>({read}) as never})(request(),id)).status).toBe(503);});
 it('has a whole five-second HTTP deadline even if the source ignores abort',async()=>{vi.useFakeTimers();let signal:AbortSignal|undefined;const read=vi.fn((_input:unknown,s:AbortSignal)=>{signal=s;return new Promise<never>(()=>{});}),pending=createPublicContentPhotoHandler({config,sourceFactory:()=>({read})})(request(),id);await vi.advanceTimersByTimeAsync(5000);expect((await pending).status).toBe(503);expect(signal?.aborted).toBe(true);expect(vi.getTimerCount()).toBe(0);});
 it('does not call source for a caller already aborted',async()=>{const controller=new AbortController();controller.abort();const sourceFactory=vi.fn();expect((await createPublicContentPhotoHandler({config,sourceFactory})(new Request(request(),{signal:controller.signal}),id)).status).toBe(503);expect(sourceFactory).not.toHaveBeenCalled();});
 it('discards a late successful source result after caller abort without fresh read',async()=>{let resolve:(result:Awaited<ReturnType<typeof image>>)=>void=()=>{};const result=await image(),controller=new AbortController(),read=vi.fn(()=>new Promise<Awaited<ReturnType<typeof image>>>(done=>{resolve=done;})),pending=createPublicContentPhotoHandler({config,sourceFactory:()=>({read})})(new Request(request(),{signal:controller.signal}),id);await Promise.resolve();controller.abort();const response=await pending;expect(response.status).toBe(503);resolve(result);await Promise.resolve();expect(read).toHaveBeenCalledTimes(1);expect(response.headers.get('content-type')).not.toBe('image/webp');});
 it('exports explicit safe method handlers and rejects invalid GET before native source',async()=>{expect((await GET(request(''),{params:Promise.resolve({id})})).status).toBe(400);for(const method of [HEAD,POST,PUT,PATCH,DELETE,OPTIONS])expect((await method()).status).toBe(405);expect(await (await HEAD()).text()).toBe('');expect(publicContentPhotoMethodNotAllowed().headers.get('cache-control')).toBe('private, no-store');});
 it('accepts both exact query key orders without changing input semantics',async()=>{
  const value=await image(),read=vi.fn(async()=>value),handler=createPublicContentPhotoHandler({config,sourceFactory:()=>({read})});
  expect((await handler(request('?variant=card_320&documentVersion='+encodeURIComponent(documentVersion)),id)).status).toBe(200);expect(read).toHaveBeenCalledWith(input,expect.any(AbortSignal));
 });
 it.each([['card_320',320,1200],['card_640',400,800]] as const)('preserves producer portrait geometry for %s %sx%s',async(variant,width,height)=>{
  const bytes=new Uint8Array(await sharp({create:{width,height,channels:3,background:'#146d63'}}).webp().toBuffer()),result={bytes,mime:'image/webp' as const,width,height,alt:'세로 사진',sha:createHash('sha256').update(bytes).digest('hex')},read=async()=>result;
  const response=await createPublicContentPhotoHandler({config,sourceFactory:()=>({read})})(request('?'+new URLSearchParams({documentVersion,variant})),id);expect(response.status).toBe(200);expect(response.headers.get('x-weact-image-height')).toBe(String(height));
 });
 it('bounds unresolved Next route parameters with the same HTTP deadline',async()=>{
  vi.useFakeTimers();const sourceFactory=vi.fn(),pending=createPublicContentPhotoHandler({config,sourceFactory})(request(),new Promise<{id:string}>(()=>{}));await vi.advanceTimersByTimeAsync(5000);expect((await pending).status).toBe(503);expect(sourceFactory).not.toHaveBeenCalled();expect(vi.getTimerCount()).toBe(0);
 });

 it('discards an otherwise verified response if the caller aborts while the source resolves',async()=>{
  const result=await image(),controller=new AbortController(),read=async()=>{controller.abort();return result;};
  const response=await createPublicContentPhotoHandler({config,sourceFactory:()=>({read})})(new Request(request(),{signal:controller.signal}),id);expect(response.status).toBe(503);expect(response.headers.get('content-type')).not.toBe('image/webp');
 });
 it('never forwards even a mutated safe-error message',async()=>{
  const error=new PublicContentSourceError('NOT_FOUND',404);error.message='PRIVATE SQL credentials';const read=async()=>{throw error;};
  const response=await createPublicContentPhotoHandler({config,sourceFactory:()=>({read})})(request(),id);expect(response.status).toBe(404);expect(await response.text()).not.toContain('PRIVATE');
 });
 it('accepts the full card640 width instead of imposing card320 bounds',async()=>{
  const width=640,height=320,bytes=new Uint8Array(await sharp({create:{width,height,channels:3,background:'#146d63'}}).webp().toBuffer()),result={bytes,mime:'image/webp' as const,width,height,alt:'가로 사진',sha:createHash('sha256').update(bytes).digest('hex')},read=async()=>result;
  const response=await createPublicContentPhotoHandler({config,sourceFactory:()=>({read})})(request('?'+new URLSearchParams({documentVersion,variant:'card_640'})),id);expect(response.status).toBe(200);expect(response.headers.get('x-weact-image-width')).toBe('640');
 });

});
