import {describe,expect,it,vi} from 'vitest';
import {PostgresLegacyCmsWriteRepository} from '../src/infrastructure/postgres-legacy-cms-write-repository';
import {legacyContentProjectionDigest,parseLegacyContentBatch,type LegacyContentRecord} from '../src/infrastructure/postgres-legacy-content-catalog';
import {legacyCmsEditVersion} from '../src/infrastructure/legacy-cms-edit-version';

const uuid='c1f25310-f478-4e61-9bc7-e3b120f153fd',actorId='weact:staff-17';
const media=[{source_owner_id:27,source_attachment_id:91,source_asset_uuid:'b2607a80-41aa-4f00-a6f5-9d9dc864c972',asset_version:3,original_key:'weact-new/cms/originals/91/photo.jpg'}];
const sourceUrl='https://weactkorea.org/base/board/act_read.php?com_board_basic=read_form&com_board_idx=812&com_board_id=16';
const catalog:LegacyContentRecord=parseLegacyContentBatch({version:1,records:[{publicId:uuid,sourcePostId:812,sourceUrl,slug:'field-story',kind:'story',category:'rescue',sourceStatus:'publish',publicationStatus:'published',publishedAt:'2026-08-01T15:00:00.000Z',modifiedAt:'2026-10-08T22:21:20.314596+00:00',title:'원본 제목',summary:'요약',bodyHtml:'<p>원본 본문</p>',mediaReferences:media}]}).records[0]!;
const version=legacyCmsEditVersion(catalog,0),input={id:'legacy:'+uuid,resource:'stories.rescue',version,title:'수정한 제목',html:'<p>수정한 본문</p>',category:'rescue',intent:'save',mutationId:'d1f25310-f478-4e61-9bc7-e3b120f153fd'};
function fixture(edit=true,existingDraft:Record<string,unknown>|null=null){
 let savedSummary=existingDraft?.legacy_summary??null;const calls:string[]=[];const query=vi.fn(async(sql:string,values:readonly unknown[]=[]):Promise<{rows:Record<string,unknown>[];rowCount:number}>=>{
  calls.push(sql.trim().split(/\s+/)[0]!);
  if(sql.includes('FROM weact_cms.cms_legacy_content_catalog'))return {rows:[{content_id:uuid,source_post_id:812,source_url:sourceUrl,slug:catalog.slug,kind:catalog.kind,category:catalog.category,source_status:'publish',publication_status:'published',published_at_source:catalog.publishedAtSource,modified_at_source:catalog.modifiedAt,title:catalog.title,summary:catalog.summary,body_html:catalog.bodyHtml,media_references:media,projection_sha256:legacyContentProjectionDigest(catalog),source_dates_consistent:true,imported_at:'2026-08-01T15:00:00Z'}],rowCount:1};
  if(sql.includes('FROM weact_cms.cms_owned_drafts')){
   if(sql.includes("AND source='legacy'"))return {rows:[{id:uuid,source:'legacy',status:'draft',resource:'stories.rescue',version:existingDraft?Number(existingDraft.version)+1:1,author_id:actorId,title:input.title,body:input.html,legacy_summary:savedSummary,legacy_source_id:uuid,legacy_source_post_id:812,legacy_source_url:sourceUrl,legacy_media_references:media,legacy_projection_sha256:legacyContentProjectionDigest(catalog),created_at:'2026-10-12T00:00:00Z',updated_at:'2026-10-12T00:00:00Z'}],rowCount:1};
   return {rows:existingDraft?[existingDraft]:[],rowCount:existingDraft?1:0};
  }
  if(sql.includes('INSERT INTO weact_cms.cms_owned_drafts')){savedSummary=values[10]??null;return {rows:[{id:uuid}],rowCount:1};}
  if(sql.includes('INSERT INTO weact_cms.cms_owned_draft_revisions'))return {rows:[],rowCount:1};
  if(sql.includes('INSERT INTO weact_cms.cms_owned_draft_mutation_receipts'))return {rows:[],rowCount:1};
  if(sql.includes('UPDATE weact_cms.cms_owned_drafts')){savedSummary=values[11]??null;return {rows:[{id:uuid}],rowCount:1};}
  if(sql.includes('SELECT')&&sql.includes('RETURNING_SNAPSHOT'))return {rows:[],rowCount:0};
  if(sql.includes('FROM weact_cms.cms_owned_draft_mutation_receipts'))return {rows:[],rowCount:0};
  if(sql.includes('FROM weact_cms.cms_owned_draft_revisions'))return {rows:[],rowCount:0};
  if(sql.includes('FROM weact_cms.cms_owned_drafts'))return {rows:[],rowCount:0};
  return {rows:[],rowCount:1};
 });
 const client={query,release:vi.fn()};const pool={connect:vi.fn(async()=>client)};
 const access={resolve:vi.fn(async()=>({actorId,resource:'stories.rescue',view:true,fullRead:true,create:false,edit,publish:false,delete:false}))};
 return {repository:new PostgresLegacyCmsWriteRepository(pool as never,access as never,()=> '2026-10-12T00:00:00Z'),query,calls,pool,access};
}
describe('PostgresLegacyCmsWriteRepository',()=>{
 it('creates a versioned owned draft overlay and snapshots the legacy UUID, source URL, nullable post ID, and media keys',async()=>{
  const f=fixture();const result=await f.repository.save(actorId,input);
  expect(result).toMatchObject({id:'legacy:'+uuid,source:'domain',sourceId:812,publicId:uuid,resource:'stories.rescue',title:input.title,html:input.html,editingScope:'save-only',operations:{view:true,edit:true},legacySourceUrl:sourceUrl,legacyMediaReferences:media});
  const insert=f.query.mock.calls.find(([sql])=>sql.includes('INSERT INTO weact_cms.cms_owned_drafts'))!;
  expect(insert[0]).toContain('legacy_source_id');expect(insert[0]).toContain('legacy_source_post_id');expect(insert[0]).toContain('legacy_source_url');expect(insert[0]).toContain('legacy_media_references');
  expect(insert[1]).toContain(uuid);expect(insert[1]).toContain(812);expect(insert[1]).toContain(sourceUrl);expect(insert[1]).toContain(JSON.stringify(media));
  expect(f.calls[0]).toBe('BEGIN');expect(f.calls.at(-1)).toBe('COMMIT');expect(f.access.resolve).toHaveBeenCalledWith(actorId,'stories.rescue');
 });
 it('rejects writes without a current exact edit grant before opening a transaction',async()=>{
  const f=fixture(false);await expect(f.repository.save(actorId,input)).rejects.toMatchObject({code:'FORBIDDEN'});expect(f.pool.connect).not.toHaveBeenCalled();
 });
 it('does not accept client supplied source identity or publication/media changes',async()=>{
  const f=fixture();await expect(f.repository.save(actorId,{...input,legacySourceUrl:'https://attacker.invalid/'})).rejects.toMatchObject({code:'INVALID_REQUEST'});expect(f.pool.connect).not.toHaveBeenCalled();
 });
 it('updates an existing legacy overlay only when its version matches and reuses pinned provenance',async()=>{
  const previous={id:uuid,source:'legacy',status:'draft',resource:'stories.rescue',version:1,author_id:actorId,title:'이전 제목',body:'<p>이전 본문</p>',legacy_source_id:uuid,legacy_source_post_id:812,legacy_source_url:sourceUrl,legacy_media_references:media,legacy_projection_sha256:legacyContentProjectionDigest(catalog),created_at:'2026-10-10T00:00:00Z',updated_at:'2026-10-10T00:00:00Z'};
  const f=fixture(true,previous),update={...input,version:legacyCmsEditVersion(catalog,1,'이전 제목','<p>이전 본문</p>'),mutationId:'e1f25310-f478-4e61-9bc7-e3b120f153fd'};
  const result=await f.repository.save(actorId,update);
  expect(result).toMatchObject({title:update.title,html:update.html,legacySourceUrl:sourceUrl,legacyMediaReferences:media});
  const write=f.query.mock.calls.find(([sql])=>sql.includes('UPDATE weact_cms.cms_owned_drafts'))!;
  expect(write[1]).toContain(sourceUrl);expect(write[1]).toContain(JSON.stringify(media));expect(write[1]).toContain(legacyContentProjectionDigest(catalog));
 });
});

it('stores summary metadata with the draft revision and binds the returned edit proof to it',async()=>{
 const f=fixture(),result=await f.repository.save(actorId,{...input,summary:'구조한 친구의 새로운 요약'});
 expect(result.summary).toBe('구조한 친구의 새로운 요약');expect(result.version).toBe(legacyCmsEditVersion(catalog,1,input.title,input.html,'구조한 친구의 새로운 요약'));
 const insert=f.query.mock.calls.find(([sql])=>sql.includes('INSERT INTO weact_cms.cms_owned_drafts'))!;expect(insert[0]).toContain('legacy_summary');expect(insert[1]?.at(-1)).toBe(result.summary);
 const revision=f.query.mock.calls.find(([sql])=>sql.includes('INSERT INTO weact_cms.cms_owned_draft_revisions'))!;expect(JSON.parse(revision[1]![5] as string)).toMatchObject({legacySummary:result.summary,legacySourceUrl:sourceUrl});
});
it('rejects invalid summary input and stale proofs that omit existing summary metadata',async()=>{
 const f=fixture();for(const summary of [null,123,'x'.repeat(65537),'bad\u0000text'])await expect(f.repository.save(actorId,{...input,summary})).rejects.toMatchObject({status:400});expect(f.pool.connect).not.toHaveBeenCalled();
 const previous={id:uuid,source:'legacy',status:'draft',resource:'stories.rescue',version:1,author_id:actorId,title:input.title,body:input.html,legacy_summary:'기존 요약',legacy_source_id:uuid,legacy_source_post_id:812,legacy_source_url:sourceUrl,legacy_media_references:media,legacy_projection_sha256:legacyContentProjectionDigest(catalog),created_at:'2026-10-10T00:00:00Z',updated_at:'2026-10-10T00:00:00Z'};
 const existing=fixture(true,previous);await expect(existing.repository.save(actorId,{...input,version:legacyCmsEditVersion(catalog,1,input.title,input.html),summary:'새 요약'})).rejects.toMatchObject({status:409});expect(existing.calls.at(-1)).toBe('ROLLBACK');
});
