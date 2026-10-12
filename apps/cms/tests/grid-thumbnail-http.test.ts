// @vitest-environment node
import {beforeEach,afterEach,expect,it,vi} from 'vitest';
const h=vi.hoisted(()=>({resolve:vi.fn(),access:vi.fn(),detail:vi.fn(),manifest:vi.fn(),contentRead:vi.fn(),animalRead:vi.fn(),sourceRead:vi.fn()}));
vi.mock('../src/server/owned-cms-session-runtime',()=>({ownedCmsSessionRuntime:{resolve:h.resolve}}));
vi.mock('../src/server/cms-postgres-runtime',()=>({cmsPostgresRuntime:()=>({access:{resolve:h.access},legacyCmsReads:{detail:h.detail},pool:{}})}));
vi.mock('../src/infrastructure/postgres-legacy-public-read-repository',()=>({PostgresLegacyPublicReadRepository:class{contentPhoto=h.manifest;}}));
vi.mock('../src/server/public-content-photo-source',()=>({PublicContentPhotoSource:class{read=h.contentRead;}}));
vi.mock('../src/server/public-animal-photo-source',()=>({PublicAnimalPhotoSource:class{read=h.animalRead;}}));
vi.mock('../src/server/legacy-editor-photo-source',()=>({readLegacyEditorPhoto:h.sourceRead}));
import {gridThumbnailRequest} from '../src/server/grid-thumbnail-http';
import {CmsSourceError} from '../src/server/cms-source-error';
const origin='https://weact-next.devfor.link',id='abcdef12-1234-4234-8234-123456789012',proof={actorId:'demo',identityVersion:'sha256:'+'a'.repeat(64)},version='sha256:'+'b'.repeat(64),image={bytes:new Uint8Array(20),mime:'image/webp',width:320,height:200,alt:'사진',sha:'a'.repeat(64)};
function request(resource='stories.rescue',owner='legacy:'+id,patch:Record<string,string>={}){return new Request('http://container:3000/api/cms/grid-thumbnail?'+new URLSearchParams({resource,id:owner}),{headers:{'x-forwarded-host':'weact-next.devfor.link','x-forwarded-proto':'https',cookie:'__Host-weact-cms='+'a'.repeat(64),...patch}});}
beforeEach(()=>{vi.stubEnv('WEACT_CMS_PUBLIC_ORIGIN',origin);h.resolve.mockResolvedValue(proof);h.access.mockImplementation(async(actorId,resource)=>({actorId,resource,view:true}));h.detail.mockResolvedValue({id:'legacy:'+id});h.manifest.mockResolvedValue({documentVersion:version});h.contentRead.mockResolvedValue(image);h.animalRead.mockResolvedValue(image);});afterEach(()=>{vi.resetAllMocks();vi.unstubAllEnvs();});
it('binds a story thumbnail to its actual CMS board and current native image manifest',async()=>{const r=await gridThumbnailRequest(request());expect(r.status).toBe(200);expect(h.detail).toHaveBeenCalledWith('demo','stories.rescue','legacy:'+id);expect(h.contentRead).toHaveBeenCalledWith({publicId:id,documentVersion:version,variant:'card_320'},expect.any(AbortSignal));expect(r.headers.get('Content-Type')).toBe('image/webp');expect(r.headers.get('Cache-Control')).toBe('private, no-store');expect((await r.arrayBuffer()).byteLength).toBe(20);expect(h.resolve).toHaveBeenCalledTimes(2);expect(h.access).toHaveBeenCalledTimes(2);});
it('reads the first native animal thumbnail only with animal view permission',async()=>{expect((await gridThumbnailRequest(request('animals',id))).status).toBe(200);expect(h.animalRead).toHaveBeenCalledWith({publicId:id,variant:'card_320'},expect.any(AbortSignal));expect(h.detail).not.toHaveBeenCalled();});
it('rejects unauthenticated, foreign-origin and invalid owner identifiers before storage',async()=>{expect((await gridThumbnailRequest(request('animals',id,{cookie:''}))).status).toBe(401);expect((await gridThumbnailRequest(request('animals',id,{origin:'https://evil.test'}))).status).toBe(403);expect((await gridThumbnailRequest(request('animals','https://evil.test/image'))).status).toBe(400);expect((await gridThumbnailRequest(request('stories.rescue',id))).status).toBe(400);expect(h.animalRead).not.toHaveBeenCalled();expect(h.detail).not.toHaveBeenCalled();});
it('does not bypass board membership or read permission',async()=>{h.detail.mockRejectedValueOnce(new CmsSourceError('NOT_FOUND',404));expect((await gridThumbnailRequest(request())).status).toBe(404);expect(h.contentRead).not.toHaveBeenCalled();h.access.mockResolvedValueOnce({actorId:'demo',resource:'animals',view:false});expect((await gridThumbnailRequest(request('animals',id))).status).toBe(403);expect(h.animalRead).not.toHaveBeenCalled();});
it('does not emit image bytes after session or grant revocation during reading',async()=>{h.resolve.mockResolvedValueOnce(proof).mockResolvedValueOnce({...proof,identityVersion:'changed'});expect((await gridThumbnailRequest(request())).status).toBe(401);h.access.mockResolvedValueOnce({actorId:'demo',resource:'animals',view:true}).mockResolvedValueOnce({actorId:'demo',resource:'animals',view:false});expect((await gridThumbnailRequest(request('animals',id))).status).toBe(403);});
it('returns a safe missing-photo response instead of leaking source or storage errors',async()=>{h.manifest.mockResolvedValueOnce(null);expect((await gridThumbnailRequest(request())).status).toBe(404);h.animalRead.mockRejectedValueOnce(new Error('private storage address'));const r=await gridThumbnailRequest(request('animals',id));expect(r.status).toBe(503);expect(await r.text()).not.toContain('private storage');});
it('binds inline photo ordinals to the same board and requests a larger image',async()=>{
 const original=request(),r=await gridThumbnailRequest(new Request(original.url+'&ordinal=5',{headers:original.headers}));expect(r.status).toBe(200);
 expect(h.manifest).toHaveBeenCalledWith(id,'card_640',5);expect(h.contentRead).toHaveBeenCalledWith({publicId:id,documentVersion:version,variant:'card_640'},expect.any(AbortSignal));
});
it('rejects ambiguous and malformed inline photo positions',async()=>{
 for(const suffix of ['&ordinal=-1','&ordinal=01','&ordinal=10000','&ordinal=0&ordinal=1','&unexpected=0']){const original=request();expect((await gridThumbnailRequest(new Request(original.url+suffix,{headers:original.headers}))).status).toBe(400);}
 const animal=request('animals',id);expect((await gridThumbnailRequest(new Request(animal.url+'&ordinal=0',{headers:animal.headers}))).status).toBe(400);
 expect(h.contentRead).not.toHaveBeenCalled();
});

it('loads an unmigrated inline photo only from the requested document catalogue reference',async()=>{
 const reference={source_url:'https://weactkorea.org/base/component/board/board_16/u_image/192/photo.jpg'};h.detail.mockResolvedValueOnce({legacyMediaReferences:[reference]});h.manifest.mockResolvedValueOnce(null);h.sourceRead.mockResolvedValueOnce(image);
 const original=request();expect((await gridThumbnailRequest(new Request(original.url+'&ordinal=0',{headers:original.headers}))).status).toBe(200);expect(h.sourceRead).toHaveBeenCalledWith(reference,expect.any(AbortSignal));expect(h.contentRead).not.toHaveBeenCalled();
});
