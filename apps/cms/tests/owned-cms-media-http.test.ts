import { describe, expect, it, vi } from 'vitest';
import { createOwnedCmsMediaLibraryHandler, createOwnedCmsMediaReadHandler, createOwnedCmsMediaUploadHandler } from '@/server/owned-cms-media-http';

const id = '11111111-1111-4111-8111-111111111111';
const mutation = '22222222-2222-4222-8222-222222222222';
const token = 'a'.repeat(64);
const body = new Uint8Array(Buffer.from('RIFF\x04\x00\x00\x00WEBP'));
function request(pathId = id, headers: Record<string, string> = {}, bytes: Uint8Array = body) {
  return new Request(`https://cms.test/api/cms/owned-drafts/${pathId}/media`, {
    method: 'POST', body: Buffer.from(bytes), headers: {
      origin: 'https://cms.test', 'sec-fetch-site': 'same-origin',
      cookie: `__Host-weact-cms=${token}`, 'content-type': 'image/webp',
      'x-cms-mutation-id': mutation, ...headers,
    },
  });
}
describe('owned CMS media HTTP boundary', () => {
  it('serves the authenticated owner draft library privately and rejects cross-site access', async()=>{
    const list=vi.fn(async()=>({draftId:id,items:[],hasMore:false}));
    const handle=createOwnedCmsMediaLibraryHandler({publicOrigin:'https://cms.test',list});
    const url=`https://cms.test/api/cms/owned-drafts/${id}/media`;
    const response=await handle(new Request(url,{headers:{cookie:`__Host-weact-cms=${token}`,'sec-fetch-site':'same-origin'}}),id);
    expect(response.status).toBe(200);expect(response.headers.get('cache-control')).toBe('private, no-store');
    expect(await response.json()).toEqual({draftId:id,items:[],hasMore:false});
    expect(list).toHaveBeenCalledWith({token,draftId:id});
    expect((await handle(new Request(url),id)).status).toBe(401);
    expect((await handle(new Request(url,{headers:{cookie:`__Host-weact-cms=${token}`,'sec-fetch-site':'cross-site'}}),id)).status).toBe(403);
    expect(list).toHaveBeenCalledOnce();
  });
  it('serves only the exact owner-scoped derivative request as private WebP', async () => {
    const read=vi.fn(async()=>({bytes:body,mimeType:'image/webp' as const,sha256:'c'.repeat(64),width:960,height:600}));
    const handle=createOwnedCmsMediaReadHandler({publicOrigin:'https://cms.test',read});
    const request=new Request(`https://cms.test/api/cms/owned-media/${id}?variant=detail_960&sha=${'c'.repeat(64)}`,{headers:{cookie:`__Host-weact-cms=${token}`,'sec-fetch-site':'same-origin'}});
    const response=await handle(request,id);
    expect(response.status).toBe(200);expect(response.headers.get('content-type')).toBe('image/webp');expect(response.headers.get('cache-control')).toBe('private, no-store');expect(response.headers.get('cross-origin-resource-policy')).toBe('same-origin');expect(new Uint8Array(await response.arrayBuffer())).toEqual(body);
    expect(read).toHaveBeenCalledWith({token,assetId:id,variant:'detail_960',sha256:'c'.repeat(64)});
  });
  it('rejects stale, duplicate, cross-site or unauthenticated media reads without calling storage', async()=>{
    const read=vi.fn(async()=>({bytes:body,mimeType:'image/webp' as const,sha256:'c'.repeat(64),width:960,height:600}));
    const handle=createOwnedCmsMediaReadHandler({publicOrigin:'https://cms.test',read}),url=`https://cms.test/api/cms/owned-media/${id}?variant=detail_960&sha=${'c'.repeat(64)}`;
    expect((await handle(new Request(url),id)).status).toBe(401);
    expect((await handle(new Request(url,{headers:{cookie:`__Host-weact-cms=${token}`,'sec-fetch-site':'cross-site'}}),id)).status).toBe(403);
    expect((await handle(new Request(url+'&variant=card_320',{headers:{cookie:`__Host-weact-cms=${token}`}}),id)).status).toBe(400);
    expect((await handle(new Request(`https://cms.test/api/cms/owned-media/${id}?variant=detail_960&sha=bad`,{headers:{cookie:`__Host-weact-cms=${token}`}}),id)).status).toBe(400);
    expect(read).not.toHaveBeenCalled();
  });
  it('accepts bounded raw image bytes and keeps response private', async () => {
    const upload = vi.fn(async () => ({ assetId: id, rightsStatus: 'pending' }));
    const handle = createOwnedCmsMediaUploadHandler({ publicOrigin: 'https://cms.test', upload });
    const response = await handle(request(), id);
    expect(response.status).toBe(201);
    expect(upload).toHaveBeenCalledWith({ token, draftId: id, mutationId: mutation, mimeType: 'image/webp', bytes: body });
    expect(response.headers.get('cache-control')).toBe('private, no-store');
    expect(response.headers.get('x-content-type-options')).toBe('nosniff');
  });
  it('accepts the configured public origin behind the Stage HTTPS proxy', async () => {
    const upload = vi.fn(async () => ({ assetId: id, rightsStatus: 'pending' }));
    const handle = createOwnedCmsMediaUploadHandler({ publicOrigin: 'https://cms.test', upload });
    const proxyRequest = new Request(`http://weact-cms:3000/api/cms/owned-drafts/${id}/media`, {
      method: 'POST', body: Buffer.from(body), headers: {
        origin: 'https://cms.test', 'sec-fetch-site': 'same-origin',
        'x-forwarded-host': 'cms.test', 'x-forwarded-proto': 'https',
        cookie: `__Host-weact-cms=${token}`, 'content-type': 'image/webp',
        'x-cms-mutation-id': mutation,
      },
    });
    expect((await handle(proxyRequest, id)).status).toBe(201);
    expect(upload).toHaveBeenCalledTimes(1);
  });
  it('rejects cross-site, duplicate-session, missing mutation and unsupported MIME before upload', async () => {
    const upload = vi.fn(async () => ({}));
    const handle = createOwnedCmsMediaUploadHandler({ publicOrigin: 'https://cms.test', upload });
    expect((await handle(request(id, { origin: 'https://evil.test' }), id)).status).toBe(403);
    expect((await handle(request(id, { cookie: `__Host-weact-cms=${token}; __Host-weact-cms=${token}` }), id)).status).toBe(401);
    expect((await handle(request(id, { 'x-cms-mutation-id': '' }), id)).status).toBe(400);
    expect((await handle(request(id, { 'content-type': 'text/plain' }), id)).status).toBe(400);
    expect(upload).not.toHaveBeenCalled();
  });
  it('rejects mismatched route, invalid declared body length and malformed image bytes', async () => {
    const upload = vi.fn(async () => ({}));
    const handle = createOwnedCmsMediaUploadHandler({ publicOrigin: 'https://cms.test', upload });
    expect((await handle(request(id, {}, body), '33333333-3333-4333-8333-333333333333')).status).toBe(400);
    expect((await handle(request(id, { 'content-length': '1' }), id)).status).toBe(400);
    expect((await handle(request(id, {}, new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12])), id)).status).toBe(400);
    expect(upload).not.toHaveBeenCalled();
  });
});
