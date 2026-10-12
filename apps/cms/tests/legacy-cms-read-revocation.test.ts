// @vitest-environment node
import {beforeEach,describe,expect,it,vi} from 'vitest';
import {PostgresLegacyCmsReadRepository} from '@/infrastructure/postgres-legacy-cms-read-repository';
import {parseLegacyContentBatch,legacyContentProjectionDigest} from '@/infrastructure/postgres-legacy-content-catalog';
import {CmsSessionError} from '@/application/cms-session-resolver';
import {CmsSourceError} from '@/server/cms-source-error';
const mocked=vi.hoisted(()=>({resolve:vi.fn(),reader:{workspace:vi.fn(),items:vi.fn(),detail:vi.fn()}}));
vi.mock('@/server/owned-cms-session-runtime',()=>({ownedCmsSessionRuntime:{resolve:mocked.resolve}}));
vi.mock('@/server/cms-postgres-runtime',()=>({cmsPostgresRuntime:()=>({legacyCmsReads:mocked.reader})}));
import {cmsRequest} from '@/server/cms-http';
const actorId='staff-17',uuid='c1f25310-f478-4e61-9bc7-e3b120f153fd',token='a'.repeat(64),version='sha256:'+'b'.repeat(64);
const proof={actorId,sessionId:uuid,identityVersion:version,expiresAt:1900000000000};
const grant={actorId,resource:'stories.rescue' as const,view:true,fullRead:true,create:false,edit:true,delete:false,publish:true};
const record=parseLegacyContentBatch({version:1,records:[{publicId:uuid,sourcePostId:812,sourceUrl:'https://weactkorea.org/base/board/act_read.php?com_board_basic=read_form&com_board_idx=812&com_board_id=16',slug:'private-record',kind:'story',category:'rescue',sourceStatus:'draft',publicationStatus:'draft',publishedAt:null,modifiedAt:'2026-10-08T00:00:00Z',title:'비공개 기록',summary:'비공개 요약',bodyHtml:'<p>PRIVATE_BODY_CANARY</p>',mediaReferences:[]}]}).records[0]!;
const row={content_id:uuid,source_post_id:'812',source_url:record.sourceUrl,slug:record.slug,kind:record.kind,category:record.category,source_status:record.sourceStatus,publication_status:record.publicationStatus,published_at_source:record.publishedAtSource,modified_at_source:record.modifiedAt,title:record.title,summary:record.summary,body_html:record.bodyHtml,media_references:[],projection_sha256:legacyContentProjectionDigest(record),source_dates_consistent:true};
const filters={resource:'stories.rescue',page:1,perPage:20,q:'',status:'all' as const,sort:'modified_desc' as const};
function repository(){
 const access={resolve:vi.fn(async(_actor:string,resource:string)=>resource==='stories.rescue'?{...grant}:null)};
 const query=vi.fn(async(sql:string)=>({rows:sql.includes('count(*)')?[{total:'1'}]:[{...row}],rowCount:1}));
 return {access,query,reader:new PostgresLegacyCmsReadRepository({query},access)};
}
describe('Final current resource authority before returning private content',()=>{
 it.each(['view','fullRead','edit','publish'] as const)('late %s withdrawal suppresses detail and stale operation controls',async bit=>{
  const f=repository();f.access.resolve.mockResolvedValueOnce({...grant}).mockResolvedValueOnce({...grant,[bit]:false});
  await expect(f.reader.detail(actorId,'stories.rescue','legacy:'+uuid)).rejects.toMatchObject({code:'FORBIDDEN',status:403});
 });
 it('late fullRead withdrawal returns neither list title nor count',async()=>{
  const f=repository();f.access.resolve.mockResolvedValueOnce({...grant}).mockResolvedValueOnce({...grant,fullRead:false});
  await expect(f.reader.items(actorId,filters)).rejects.toMatchObject({code:'FORBIDDEN'});
 });
 it('captures the initial grant by value before async reads',async()=>{
  const f=repository(),mutable={...grant};f.access.resolve.mockImplementation(async()=>mutable);
  f.query.mockImplementation(async()=>{mutable.fullRead=false;return {rows:[{...row}],rowCount:1};});
  await expect(f.reader.detail(actorId,'stories.rescue','legacy:'+uuid)).rejects.toMatchObject({code:'FORBIDDEN'});
 });
 it('final failed grant lookup masks the private backend error',async()=>{
  const f=repository();f.access.resolve.mockResolvedValueOnce({...grant}).mockRejectedValueOnce(new Error('private credential'));
  await expect(f.reader.detail(actorId,'stories.rescue','legacy:'+uuid)).rejects.toMatchObject({code:'SOURCE_UNAVAILABLE',status:503});
 });
 it('workspace authority is reread before any menu is emitted',async()=>{
  const f=repository();let calls=0;f.access.resolve.mockImplementation(async(_actor,resource)=>{calls++;return resource==='stories.rescue'?{...grant,view:calls<=5}:null;});
  await expect(f.reader.workspace(actorId)).rejects.toMatchObject({code:'FORBIDDEN'});expect(f.query).not.toHaveBeenCalled();
 });
 it.each([null,{...grant,actorId:'other'},{...grant,resource:'stories.press' as const},{...grant,extra:true},{...grant,edit:'true'}])('invalid final authority discards the whole detail %#',async fresh=>{
  const f=repository();f.access.resolve.mockResolvedValueOnce({...grant}).mockResolvedValueOnce(fresh as never);
  await expect(f.reader.detail(actorId,'stories.rescue','legacy:'+uuid)).rejects.toMatchObject({code:'FORBIDDEN'});
 });
 it('unchanged current authority preserves private body without writes',async()=>{
  const f=repository();await expect(f.reader.detail(actorId,'stories.rescue','legacy:'+uuid)).resolves.toMatchObject({html:record.bodyHtml});
  expect(f.access.resolve).toHaveBeenCalledTimes(2);expect(f.query).toHaveBeenCalledTimes(1);expect(f.query.mock.calls[0]![0]).toMatch(/^SELECT/);
 });
});
beforeEach(()=>{vi.clearAllMocks();mocked.resolve.mockReset();mocked.resolve.mockResolvedValue(proof);mocked.reader.detail.mockReset();mocked.reader.detail.mockResolvedValue({html:record.bodyHtml});});
const request=()=>new Request('https://weact-new.devfor.link/api/cms/detail?resource=stories.rescue&id=legacy%3A'+uuid,{headers:{Cookie:'__Host-weact-cms='+token}});
describe('HTTP final current session fence',()=>{
 it('late revoked session yields 401 with zero private body',async()=>{
  mocked.resolve.mockResolvedValueOnce(proof).mockRejectedValueOnce(new CmsSessionError('AUTH_REQUIRED'));
  const response=await cmsRequest(request());expect(response.status).toBe(401);expect(await response.text()).not.toContain('PRIVATE_BODY_CANARY');
 });
 it.each(['actorId','identityVersion','sessionId','expiresAt'] as const)('rejects late session %s frame change',async key=>{
  mocked.resolve.mockResolvedValueOnce(proof).mockResolvedValueOnce({...proof,[key]:key==='expiresAt'?1900000000001:key==='identityVersion'?'sha256:'+'c'.repeat(64):'other'});
  const response=await cmsRequest(request());expect(response.status).toBe(403);expect(await response.text()).not.toContain('PRIVATE_BODY_CANARY');
 });
 it('late session database failure stays fixed 503',async()=>{
  mocked.resolve.mockResolvedValueOnce(proof).mockRejectedValueOnce(new Error('password/database private cause'));
  const response=await cmsRequest(request());expect(response.status).toBe(503);expect(await response.text()).not.toMatch(/PRIVATE_BODY_CANARY|password|database/);
 });
 it('current resource withdrawal stays fixed 403 without raw errors',async()=>{
  mocked.reader.detail.mockRejectedValue(new CmsSourceError('FORBIDDEN',403));const response=await cmsRequest(request());expect(response.status).toBe(403);expect(await response.text()).not.toContain('PRIVATE_BODY_CANARY');
 });
 it('unchanged session emits only current private/no-store receipt',async()=>{
  const response=await cmsRequest(request());expect(response.status).toBe(200);expect(await response.json()).toEqual({html:record.bodyHtml});expect(mocked.resolve).toHaveBeenCalledTimes(2);expect(response.headers.get('cache-control')).toBe('private, no-store');
 });
});
