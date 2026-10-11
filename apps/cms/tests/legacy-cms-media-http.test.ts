import {beforeAll,describe,it,expect,vi} from 'vitest';
import sharp from 'sharp';
import {createHash} from 'node:crypto';
import {createLegacyCmsMediaHandler} from '@/server/legacy-cms-media-http';
import {PublicContentSourceError} from '@/server/public-content-error';

const origin='https://weact-new.devfor.link';
let route:string;
let image:{bytes:Uint8Array;mime:'image/webp';width:number;height:number;alt:string;sha:string};
beforeAll(async()=>{const bytes=await sharp({create:{width:960,height:600,channels:3,background:'#146d63'}}).webp().toBuffer(),sha=createHash('sha256').update(bytes).digest('hex');image={bytes:new Uint8Array(bytes),mime:'image/webp',width:960,height:600,alt:'위액트 구조 사진',sha};route='/wp-json/weact/v1/cms-media/0/19/abcdef12-1234-4234-8234-123456789012/v2/'+sha+'/detail_960.webp';});
function setup(){const readLegacyMedia=vi.fn(async()=>image),sourceFactory=vi.fn(()=>({readLegacyMedia})),handle=createLegacyCmsMediaHandler({config:()=>({publicOrigin:origin}),sourceFactory});return {handle,readLegacyMedia,sourceFactory};}
describe('legacy WordPress media URL compatibility on Next',()=>{
 it('serves an existing public media URL from the native source without WordPress',async()=>{
  const {handle,readLegacyMedia,sourceFactory}=setup(),request=new Request(origin+route);
  const response=await handle(request);
  expect(response.status).toBe(200);expect(response.headers.get('content-type')).toBe('image/webp');expect(response.headers.get('content-length')).toBe(String(image.bytes.byteLength));expect(response.headers.get('cache-control')).toBe('private, no-store');
  expect(new Uint8Array(await response.arrayBuffer())).toEqual(image.bytes);
  expect(sourceFactory).toHaveBeenCalledWith(origin);expect(readLegacyMedia).toHaveBeenCalledWith({owner:0,attachment:19,uuid:'abcdef12-1234-4234-8234-123456789012',version:2,sha:image.sha,variant:'detail_960'},expect.any(AbortSignal));
 });
 it('rejects foreign origins, query selectors and malformed media keys before storage access',async()=>{
  const {handle,readLegacyMedia}=setup();
  for(const request of [new Request('https://evil.example'+route),new Request(origin+route+'?redirect=https://evil.example'),new Request(origin+route.replace('/v2/','/v02/')),new Request(origin+route.replace('/detail_960.webp','detail_1600.jpg'))])expect((await handle(request)).status).toBe(400);
  expect(readLegacyMedia).not.toHaveBeenCalled();
 });
 it('fails closed when an approved native media manifest is absent',async()=>{
  const {handle,readLegacyMedia}=setup();readLegacyMedia.mockRejectedValue(new PublicContentSourceError('NOT_FOUND',404));
  expect((await handle(new Request(origin+route))).status).toBe(404);
 });
 it('allows only GET, matching the established public media route',async()=>{
  const {handle,readLegacyMedia}=setup();
  expect((await handle(new Request(origin+route,{method:'HEAD'}))).status).toBe(405);
  expect(readLegacyMedia).not.toHaveBeenCalled();
 });
});
