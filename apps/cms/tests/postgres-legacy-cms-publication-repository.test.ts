import {describe,expect,it,vi} from 'vitest';
import {PostgresLegacyCmsPublicationRepository} from '@/infrastructure/postgres-legacy-cms-publication-repository';
import {legacyCmsEditVersion} from '@/infrastructure/legacy-cms-edit-version';
import {legacyContentProjectionDigest,parseLegacyContentBatch} from '@/infrastructure/postgres-legacy-content-catalog';

const id='f2b0c801-5708-4e0d-a242-5ac30103f760',url='https://weactkorea.org/base/board/act_read.php?com_board_basic=read_form&com_board_idx=42&com_board_id=16';
const record=parseLegacyContentBatch({version:1,records:[{publicId:id,sourcePostId:42,sourceUrl:url,slug:'42',kind:'story',category:'rescue',sourceStatus:'publish',publicationStatus:'published',publishedAt:'2026-10-10T00:00:00Z',modifiedAt:'2026-10-11T00:00:00Z',title:'원본',summary:'요약',bodyHtml:'<p>원문</p>',mediaReferences:[]}]}).records[0]!;
const projection=legacyContentProjectionDigest(record),cas=legacyCmsEditVersion(record,4,'구조 기록','<p>안전</p>');
const row={id,source:'legacy',status:'draft',resource:'stories.rescue',version:4,author_id:'actor-17',title:'구조 기록',body:'<p>안전</p>',legacy_source_id:id,legacy_source_post_id:42,legacy_source_url:url,
 legacy_projection_sha256:projection,catalog_projection_sha256:projection,catalog_status:'published',catalog_source_post_id:42,catalog_source_url:url,catalog_slug:record.slug,catalog_kind:record.kind,catalog_category:record.category,
 catalog_source_status:record.sourceStatus,catalog_published_at_source:record.publishedAtSource,catalog_modified_at_source:record.modifiedAt,catalog_title:record.title,catalog_summary:record.summary,catalog_body_html:record.bodyHtml,catalog_media_references:record.mediaReferences,
 currentVersion:cas,
 created_at:'2026-10-10T00:00:00Z',updated_at:'2026-10-11T00:00:00Z'};
function pool(query:ReturnType<typeof vi.fn>){const client={query,release:vi.fn()};return {connect:vi.fn(async()=>client),client};}

describe('PostgresLegacyCmsPublicationRepository',()=>{
 it('locks the matching published legacy source and atomically inserts a snapshot under the same UUID/resource',async()=>{
  const query=vi.fn(async(sql:string,_values?:readonly unknown[])=>{
   if(sql.includes('FROM weact_cms.cms_owned_drafts d JOIN'))return {rows:[row],rowCount:1};
   if(sql.includes('transaction_timestamp()'))return {rows:[{now:'2026-10-11T03:00:00Z'}],rowCount:1};
   if(sql.includes('INSERT INTO weact_cms.cms_owned_publications'))return {rows:[{content_id:id}],rowCount:1};
   return {rows:[],rowCount:0};
  });
  const {connect,client}=pool(query),repo=new PostgresLegacyCmsPublicationRepository({connect} as never);
  await repo.transaction(async tx=>{
   await expect(tx.lockLegacyDraft(id,'stories.rescue')).resolves.toMatchObject({id,source:'legacy',resource:'stories.rescue',legacySourceId:id,legacySourcePostId:42,legacySourceUrl:url,currentVersion:cas});
   await expect(tx.transactionTime()).resolves.toBe('2026-10-11T03:00:00Z');
   await expect(tx.insertPublication({contentId:id,resource:'stories.rescue',version:'sha256:'+'b'.repeat(64),title:'구조 기록',summary:'안전',document:{type:'doc',content:[]},omittedMedia:0,omittedLinks:0,publishedAt:'2026-10-11T03:00:00Z',modifiedAt:'2026-10-11T03:00:00Z',status:'published'})).resolves.toBe(true);
  });
  expect(query.mock.calls[0]?.[0]).toBe('BEGIN ISOLATION LEVEL READ COMMITTED');
  const [lockSql,lockValues]=query.mock.calls[1]!;
  expect(lockSql).toMatch(/FOR UPDATE OF d,c/);
  expect(lockSql).toMatch(/d\.legacy_projection_sha256=c\.projection_sha256/);
  expect(lockSql).toMatch(/c\.source_url AS catalog_source_url/);
  expect(lockValues).toEqual([id,'stories.rescue']);
  const [,insertValues]=query.mock.calls[3]!;
  expect(insertValues?.slice(0,2)).toEqual([id,'stories.rescue']);
  expect(query.mock.calls[4]?.[0]).toBe('COMMIT');
  expect(client.release).toHaveBeenCalledOnce();
 });
 it('fails closed when imported source URL or post identity no longer matches the saved overlay',async()=>{
  const query=vi.fn(async(sql:string)=>sql.includes('FROM weact_cms.cms_owned_drafts d JOIN')?{rows:[{...row,catalog_source_post_id:43}],rowCount:1}:{rows:[],rowCount:0});
  const {connect}=pool(query),repo=new PostgresLegacyCmsPublicationRepository({connect} as never);
  await expect(repo.transaction(tx=>tx.lockLegacyDraft(id,'stories.rescue'))).rejects.toMatchObject({code:'PUBLICATION_STORAGE_FAILURE'});
  expect(query.mock.calls.at(-1)?.[0]).toBe('ROLLBACK');
 });
});
