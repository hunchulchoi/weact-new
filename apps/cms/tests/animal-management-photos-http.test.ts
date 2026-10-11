// @vitest-environment node
import {afterEach,beforeEach,describe,it,expect,vi} from 'vitest';
import {GET,POST} from '../src/app/api/cms/animals/[id]/photos/route';
const h=vi.hoisted(()=>({detail:vi.fn(),gallery:vi.fn()}));
vi.mock('../src/server/animal-management-runtime',()=>({animalManagementRuntime:{detail:h.detail}}));
vi.mock('../src/server/public-animal-photo-source',()=>({PublicAnimalPhotoSource:class{gallery=h.gallery;}}));
const origin='https://weact-new.devfor.link',id='b35ce31e-6228-5387-9984-697c51cd7293',token='a'.repeat(64),path='/api/cms/animals/'+id+'/photos';
function req(search='?version=3',cookie='__Host-weact-cms='+token,method='GET'){return new Request(origin+path+search,{method,headers:{Cookie:cookie}});}
const params={params:Promise.resolve({id})};
const gallery={publicId:id,galleryVersion:'b'.repeat(64),photos:[{position:0,alt:'공식 사진',width:640,height:640}]};
beforeEach(()=>{vi.stubEnv('NODE_ENV','test');vi.stubEnv('WEACT_CMS_PUBLIC_ORIGIN',origin);h.detail.mockReset().mockResolvedValue({id,version:3,publication:'published',protection:'in_care'});h.gallery.mockReset().mockResolvedValue(gallery);});
afterEach(()=>vi.unstubAllEnvs());
describe('native animal photo gallery endpoint',()=>{
 it('requires the native animal view session and returns only the PostgreSQL/MinIO approved public gallery',async()=>{
  const response=await GET(req(),params);expect(response.status).toBe(200);expect(response.headers.get('cache-control')).toBe('private, no-store');expect(await response.json()).toEqual({id,version:3,gallery});expect(h.detail).toHaveBeenCalledWith(token,id);expect(h.gallery.mock.calls[0]?.[0]).toBe(id);
  const anonymous=await GET(req('?version=3',''),params);expect(anonymous.status).toBe(401);expect(h.gallery).toHaveBeenCalledOnce();
 });
 it('checks exact owner version and rejects malformed or duplicate URL selectors before reading media',async()=>{
  h.detail.mockResolvedValueOnce({id,version:4});expect((await GET(req(),params)).status).toBe(409);
  for(const search of ['', '?version=03','?version=3&version=4','?version=3&asset=1'])expect((await GET(req(search),params)).status).toBe(400);
  expect(h.gallery).not.toHaveBeenCalled();
 });
 it('represents an animal without a public rights-approved gallery as empty',async()=>{
  const {PublicContentSourceError}=await import('../src/server/public-content-error');h.gallery.mockRejectedValueOnce(new PublicContentSourceError('NOT_FOUND',404));const response=await GET(req(),params);expect(response.status).toBe(200);expect(await response.json()).toEqual({id,version:3,gallery:null});
 });
 it('keeps write methods disabled',async()=>{expect((await POST(req('', '', 'POST'),params)).status).toBe(405);});
});
