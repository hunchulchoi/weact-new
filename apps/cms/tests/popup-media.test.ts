import {beforeEach,describe,expect,it,vi} from 'vitest';
import {publicPopupPhoto,readPopupMedia,uploadPopupMedia} from '@/server/popup-media';
const h=vi.hoisted(()=>({query:vi.fn(),resolve:vi.fn(),access:vi.fn(),read:vi.fn(),process:vi.fn()}));
vi.mock('@/server/cms-postgres-runtime',()=>({cmsPostgresRuntime:()=>({pool:{query:h.query},access:{resolve:h.access}})}));
vi.mock('@/server/owned-cms-session-runtime',()=>({ownedCmsSessionRuntime:{resolve:h.resolve}}));
vi.mock('@/infrastructure/s3-object-store',()=>({parseS3ObjectStoreConfig:()=>({}),S3ObjectStore:class{read=h.read;}}));
vi.mock('@/infrastructure/owned-cms-image-processor',()=>({OwnedCmsSharpImageProcessor:class{process=h.process;}}));
const id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',sha='b'.repeat(64),url=`https://weact-next.devfor.link/public/popup-photos/${id}?variant=detail_960&sha=${sha}`;
const variant={kind:'derivatives',objectKey:`cms/derivatives/${id}/1/webp-v1/detail_960.webp`,assetUuid:id,assetVersion:1,variant:'detail_960',sha256:sha,mimeType:'image/webp',byteSize:3,width:960,height:640};
const row={variants:{detail_960:variant},version:'2',body_html:`<img src="/api/cms/popup-media/${id}?variant=detail_960&amp;sha=${sha}">`};
beforeEach(()=>{vi.resetAllMocks();process.env.WEACT_CMS_PUBLIC_ORIGIN='https://weact-next.devfor.link';h.query.mockResolvedValue({rows:[row],rowCount:1});h.read.mockResolvedValue(new Uint8Array([1,2,3]));h.resolve.mockResolvedValue({actorId:'admin',identityVersion:'sha256:'+'a'.repeat(64)});h.access.mockResolvedValue({actorId:'admin',resource:'popups',view:true,edit:true});});
describe('popup media publication authority',()=>{
 it('requires current enabled status, active dates, a referenced photo and checks status again after reading storage',async()=>{const response=await publicPopupPhoto(new Request(url),id);expect(response.status).toBe(200);expect(h.query).toHaveBeenCalledTimes(2);expect(h.query.mock.calls[0][0]).toContain("p.publication='enabled'");expect(h.query.mock.calls[0][0]).toContain('p.ends_at>statement_timestamp()');expect(response.headers.get('cache-control')).toBe('private, no-store');});
 it('does not emit image bytes when the popup is stopped during storage read',async()=>{h.query.mockResolvedValueOnce({rows:[row],rowCount:1}).mockResolvedValueOnce({rows:[],rowCount:0});expect((await publicPopupPhoto(new Request(url),id)).status).toBe(404);});
 it('does not expose an unused uploaded image or a mismatched derivative',async()=>{h.query.mockResolvedValueOnce({rows:[{...row,body_html:'<p>사진 없음</p>'}],rowCount:1});expect((await publicPopupPhoto(new Request(url),id)).status).toBe(404);expect(h.read).not.toHaveBeenCalled();expect((await publicPopupPhoto(new Request(url.replace(sha,'c'.repeat(64))),id)).status).toBe(404);});
 it('rejects duplicate query parameters and missing resource view permission',async()=>{expect((await publicPopupPhoto(new Request(url+'&sha='+sha),id)).status).toBe(400);h.access.mockResolvedValue({actorId:'admin',resource:'popups',view:false,edit:true});await expect(readPopupMedia({token:'token',assetId:id,variant:'detail_960',sha256:sha})).rejects.toMatchObject({code:'FORBIDDEN'});expect(h.read).not.toHaveBeenCalled();});
 it('rejects image uploads without popup edit permission before processing bytes',async()=>{h.access.mockResolvedValue({actorId:'admin',resource:'popups',view:true,edit:false});await expect(uploadPopupMedia({token:'token',draftId:id,mutationId:id,mimeType:'image/png',bytes:new Uint8Array(12)})).rejects.toMatchObject({code:'FORBIDDEN'});expect(h.process).not.toHaveBeenCalled();});
});
