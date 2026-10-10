// @vitest-environment node
import {describe,it,expect,vi,beforeAll,afterEach} from 'vitest';
import {animalPhotoRequest} from '../src/server/animal-photo-http';
import {GET,POST} from '../src/app/api/cms/animals/[id]/photos/route';
import {GET as imageGET} from '../src/app/api/cms/animals/[id]/photos/[asset]/route';
import {photoFixture,id,assetId,cookie,origin,auth,webp} from './animal-photo-fixtures';
let f:Awaited<ReturnType<typeof photoFixture>>;beforeAll(async()=>{f=await photoFixture();});
const path='/api/cms/animals/'+id+'/photos';
const req=(suffix='?version=7',authenticated=true,method='GET')=>new Request(origin+path+suffix,{method,headers:authenticated?{Cookie:cookie}:{}});
afterEach(()=>{vi.unstubAllGlobals();vi.unstubAllEnvs();});
describe('private animal photo read HTTP',()=>{
 it('anonymous before config/network and POST neverforwarded',async()=>{vi.stubEnv('WEACT_API_BASE_URL','');const fetcher=vi.fn();vi.stubGlobal('fetch',fetcher);expect((await GET(req('?version=7',false))).status).toBe(401);expect((await POST(req('',false,'POST'))).status).toBe(405);expect(fetcher).not.toHaveBeenCalled();});
 it.each(['','?version=0','?version=07','?version=7&version=7','?version[]=7','?version=7&actor=1','/'+assetId+'?version=7','/'+assetId+'?version=7&assetVersion=2&variant=original&sha='+ 'a'.repeat(64),'/wp:9?version=7&assetVersion=2&variant=card_320&sha='+ 'a'.repeat(64)])('rejects invalidquery %s before network',async suffix=>{const fetcher=vi.fn();vi.stubGlobal('fetch',fetcher);expect((await animalPhotoRequest(req(suffix))).status).toBe(400);expect(fetcher).not.toHaveBeenCalled();});
 it('returns exactprivate metadata using animal native bootstrap',async()=>{vi.stubEnv('WEACT_API_BASE_URL',origin);vi.stubGlobal('fetch',async(url:string)=>url.includes('admin-post')?auth():Response.json(f.page));const response=await GET(req());expect(response.status).toBe(200);expect(await response.json()).toEqual(f.page);expect(response.headers.get('cache-control')).toBe('private, no-store');expect(response.headers.get('vary')).toBe('Cookie');});
 it('privatebinary waitsmanifest+completebytes+finalrecheck, no URL/ETag',async()=>{vi.stubEnv('WEACT_API_BASE_URL',origin);let n=0;vi.stubGlobal('fetch',async()=>++n===1?auth():n===3?webp(f.bytes):Response.json(f.page));const response=await imageGET(req('/'+assetId+'?version=7&assetVersion=2&variant=card_320&sha='+f.manifest.sha));expect(n).toBe(4);expect(response.status).toBe(200);expect(new Uint8Array(await response.arrayBuffer())).toEqual(new Uint8Array(f.bytes));expect(response.headers.get('content-type')).toBe('image/webp');expect(response.headers.get('cache-control')).toBe('private, no-store');expect(response.headers.get('x-content-type-options')).toBe('nosniff');expect(response.headers.get('etag')).toBeNull();});
 it('suppresses loadedbinary after finalpermission revoked',async()=>{vi.stubEnv('WEACT_API_BASE_URL',origin);let n=0;vi.stubGlobal('fetch',async()=>++n===1?auth():n===2?Response.json(f.page):n===3?webp(f.bytes):new Response('private token',{status:403}));const response=await imageGET(req('/'+assetId+'?version=7&assetVersion=2&variant=card_320&sha='+f.manifest.sha));expect(response.status).toBe(403);expect(response.headers.get('content-type')).toContain('application/json');expect(await response.text()).not.toContain('private token');});
});

describe('animal photo HTTP strictbinaryquery',()=>{
 it.each(['version=07&assetVersion=2&variant=card_320&sha=','version=7&assetVersion=02&variant=card_320&sha=','version=7&assetVersion=2&variant=card_320&variant=card_320&sha=','version=7&assetVersion=2&variant=card_320&url=https://private&sha=','version=7&assetVersion=9007199254740992&variant=card_320&sha='])('rejects unsafebinary query %s',async query=>{const fetcher=vi.fn();vi.stubGlobal('fetch',fetcher);expect((await imageGET(req('/'+assetId+'?'+query+f.manifest.sha))).status).toBe(400);expect(fetcher).not.toHaveBeenCalled();});
 it.each(['PUT','PATCH','DELETE','HEAD','OPTIONS'])('refuses %s withoutauth/network',async method=>{const fetcher=vi.fn();vi.stubGlobal('fetch',fetcher);const response=await animalPhotoRequest(req('?version=7',false,method));expect(response.status).toBe(405);expect(response.headers.get('cache-control')).toBe('private, no-store');expect(fetcher).not.toHaveBeenCalled();});
});
