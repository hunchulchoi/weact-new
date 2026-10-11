import {describe,expect,it,vi} from 'vitest';
import {PostgresLegacyCmsReadRepository} from '../src/infrastructure/postgres-legacy-cms-read-repository';
import {legacyContentProjectionDigest,parseLegacyContentBatch,type LegacyContentRecord} from '../src/infrastructure/postgres-legacy-content-catalog';
import {legacyCmsEditVersion} from '../src/infrastructure/legacy-cms-edit-version';

const uuid='c1f25310-f478-4e61-9bc7-e3b120f153fd',actorId='weact:staff-17';
const sourceUrl=`https://weactkorea.org/base/board/act_read.php?com_board_basic=read_form&com_board_idx=812&com_board_id=16`;
const record:LegacyContentRecord={publicId:uuid,sourcePostId:812,sourceUrl,canonicalUrl:'/?content='+uuid,slug:'field-story',kind:'story',category:'rescue',sourceStatus:'publish',publicationStatus:'published',publishedAt:'2026-08-01T15:00:00.000Z',publishedAtSource:'2026-08-02T00:00:00+09:00',modifiedAt:'2026-10-08T22:21:20.314596+00:00',title:'현장 구조 소식',summary:'구조 기록 요약',bodyHtml:'<p>구조 기록</p>',mediaReferences:[]};
const {canonicalUrl:_canonicalUrl,publishedAtSource,...baseCatalogInput}=record;
const catalogInput={...baseCatalogInput,publishedAt:publishedAtSource};
const canonicalRecord=parseLegacyContentBatch({version:1,records:[catalogInput]}).records[0]!;
function dbRow(overrides:Record<string,unknown>={}){return {content_id:uuid,source_post_id:String(canonicalRecord.sourcePostId),source_url:canonicalRecord.sourceUrl,slug:canonicalRecord.slug,kind:canonicalRecord.kind,category:canonicalRecord.category,source_status:canonicalRecord.sourceStatus,publication_status:canonicalRecord.publicationStatus,published_at_source:canonicalRecord.publishedAtSource,modified_at_source:canonicalRecord.modifiedAt,title:canonicalRecord.title,summary:canonicalRecord.summary,body_html:canonicalRecord.bodyHtml,media_references:canonicalRecord.mediaReferences,projection_sha256:legacyContentProjectionDigest(canonicalRecord),source_dates_consistent:true,...overrides};}
function fixture(options:{grant?:Record<string,unknown>|null;rows?:Record<string,unknown>[];count?:number}={}){
 const query=vi.fn(async(sql:string,_values?:readonly unknown[])=>{const rows=sql.includes('count(*)')?[{total:String(options.count??options.rows?.length??0)}]:options.rows??[];return {rows,rowCount:rows.length};});
 const access={resolve:vi.fn(async(_actor:string,_resource:string)=>options.grant===undefined?{actorId,resource:'stories.rescue',view:true,fullRead:false,create:false,edit:false,delete:false,publish:false}:options.grant)};
 return {repository:new PostgresLegacyCmsReadRepository({query} as never,access as never),query,access};
}
const viewGrant={actorId,resource:'stories.rescue',view:true,fullRead:false,create:false,edit:false,delete:false,publish:false};
const fullGrant={...viewGrant,fullRead:true};

describe('PostgresLegacyCmsReadRepository',()=>{
 it('builds a WP-free workspace from current exact resource grants without inventing edits',async()=>{
  const f=fixture();const result=await f.repository.workspace(actorId);
  expect(result).toMatchObject({actor:{id:actorId,label:actorId},writesEnabled:false,resources:[{id:'stories.rescue',operations:{view:true,create:false,edit:false,delete:false}}]});
  expect(f.access.resolve).toHaveBeenCalledWith(actorId,'stories.rescue');expect(f.query).not.toHaveBeenCalled();
 });
 it('exposes editing only when the current exact resource grant allows it',async()=>{
  const grant={...viewGrant,edit:true};const f=fixture({grant,rows:[dbRow()]});
  const workspace=await f.repository.workspace(actorId);
  expect(workspace.resources[0]?.operations.edit).toBe(true);
  const list=await f.repository.items(actorId,{resource:'stories.rescue',page:1,perPage:20,q:'',status:'all',sort:'modified_desc'});
  expect(list.items[0]?.operations.edit).toBe(true);
 });
 it('reads published rows from the imported catalog and preserves legacy UUID, post ID, source URL and canonical URL',async()=>{
  const f=fixture({grant:viewGrant,rows:[dbRow()]});const result=await f.repository.items(actorId,{resource:'stories.rescue',page:1,perPage:20,q:'',status:'all',sort:'modified_desc'});
  expect(result).toMatchObject({items:[{id:'legacy:'+uuid,source:'domain',sourceId:812,publicId:uuid,resource:'stories.rescue',status:'publish',title:record.title,publicUrl:'https://weact-new.devfor.link/?content='+uuid,operations:{view:true,create:false,edit:false,delete:false}}],total:1});
  expect(f.query.mock.calls[1]?.[0]).toContain('FROM weact_cms.cms_legacy_content_catalog');expect(f.query.mock.calls[1]?.[1]).toEqual(['rescue','',20,0]);
  expect(f.query.mock.calls[1]?.[0]).not.toMatch(/wp-json|wp_posts|wordpress/i);
 });
 it('includes restricted statuses only under an explicit fullRead grant, and denies direct restricted filters otherwise',async()=>{
  const draftRecord=parseLegacyContentBatch({version:1,records:[{...catalogInput,sourceStatus:'draft',publicationStatus:'draft',publishedAt:null}]}).records[0]!;
  const draft=dbRow({publication_status:'draft',source_status:'draft',published_at_source:null,projection_sha256:legacyContentProjectionDigest(draftRecord)});
  const denied=fixture({grant:viewGrant,rows:[draft]});await expect(denied.repository.items(actorId,{resource:'stories.rescue',page:1,perPage:20,q:'',status:'draft',sort:'modified_desc'})).rejects.toMatchObject({code:'FORBIDDEN',status:403});expect(denied.query).not.toHaveBeenCalled();
  const full=fixture({grant:fullGrant,rows:[draft]});const result=await full.repository.items(actorId,{resource:'stories.rescue',page:1,perPage:20,q:'',status:'draft',sort:'modified_desc'});expect(result.items[0]).toMatchObject({id:'legacy:'+uuid,status:'draft',operations:{edit:false,delete:false}});
  expect(full.query.mock.calls[1]?.[0]).toContain('publication_status=$2');expect(full.query.mock.calls[1]?.[1]).toEqual(['rescue','draft','',20,0]);
 });
 it('restricts all-status lists to published rows without fullRead and maps stored archived/hidden states without rewriting them',async()=>{
  const f=fixture({grant:viewGrant,rows:[dbRow()]});await f.repository.items(actorId,{resource:'stories.rescue',page:1,perPage:20,q:'',status:'all',sort:'modified_desc'});expect(f.query.mock.calls[0]?.[0]).toContain("publication_status='published'");
  const hidden=parseLegacyContentBatch({version:1,records:[{...catalogInput,sourceStatus:'hidden',publicationStatus:'hidden',publishedAt:null}]}).records[0]!;const full=fixture({grant:fullGrant,rows:[dbRow({source_status:'hidden',publication_status:'hidden',published_at_source:null,projection_sha256:legacyContentProjectionDigest(hidden)})]});
  const result=await full.repository.items(actorId,{resource:'stories.rescue',page:1,perPage:20,q:'',status:'all',sort:'modified_desc'});expect(result.items[0]).toMatchObject({status:'hidden'});
 });
 it('loads detail only by stable legacy UUID ID and returns read-only editor data with source identity intact',async()=>{
  const f=fixture({grant:viewGrant,rows:[dbRow()]});const result=await f.repository.detail(actorId,'stories.rescue','legacy:'+uuid);
  expect(result).toMatchObject({id:'legacy:'+uuid,source:'domain',sourceId:812,publicId:uuid,html:record.bodyHtml,compatibility:{editable:true},operations:{view:true,edit:false,delete:false},legacySourceUrl:sourceUrl,legacyMediaReferences:[],editingScope:'save-only'});
  expect(f.query.mock.calls[0]?.[1]).toEqual([uuid,'rescue']);expect(f.query.mock.calls[0]?.[0]).toContain("publication_status='published'");
 });
 it('opens editable legacy rows in save-only mode only with the current edit grant',async()=>{
  const grant={...viewGrant,edit:true};const f=fixture({grant,rows:[dbRow()]});
  const result=await f.repository.detail(actorId,'stories.rescue','legacy:'+uuid);
  expect(result).toMatchObject({source:'domain',id:'legacy:'+uuid,publicId:uuid,editingScope:'save-only',operations:{view:true,edit:true},compatibility:{editable:true,warnings:[]},legacySourceUrl:sourceUrl,legacyMediaReferences:[]});
 });
 it('exposes publication only for a saved legacy draft with current edit and publish grants',async()=>{
  const grant={...viewGrant,edit:true,publish:true},draft={...dbRow(),edit_source:'legacy',edit_version:2,edit_title:'저장 제목',edit_body:'<p>저장 본문</p>',edit_source_id:uuid,legacy_source_post_id:812,legacy_source_url:sourceUrl,legacy_media_references:[],legacy_projection_sha256:legacyContentProjectionDigest(canonicalRecord),edit_updated_at:'2026-10-11T10:00:00Z',publication_override_status:null};
  const saved=await fixture({grant,rows:[draft]}).repository.detail(actorId,'stories.rescue','legacy:'+uuid);
  expect(saved).toMatchObject({legacyDraftSaved:true,lifecycle:{publish:true,unpublish:false}});
  const baseline=await fixture({grant,rows:[dbRow({publication_override_status:null})]}).repository.detail(actorId,'stories.rescue','legacy:'+uuid);
  expect(baseline).toMatchObject({legacyDraftSaved:false,lifecycle:{publish:true,unpublish:false}});
  const denied=await fixture({grant:viewGrant,rows:[draft]}).repository.detail(actorId,'stories.rescue','legacy:'+uuid);
  expect(denied.lifecycle?.publish).toBe(false);
 });
 it.each(['published','revoked'])('hides publish after a %s snapshot exists',async status=>{
  const grant={...viewGrant,edit:true,publish:true};
  const result=await fixture({grant,rows:[dbRow({publication_override_status:status})]}).repository.detail(actorId,'stories.rescue','legacy:'+uuid);
  expect(result.lifecycle?.publish).toBe(false);
 });
 it('projects legacy-owned draft title, timestamp and CAS version into the CMS list without replacing provenance',async()=>{
  const grant={...viewGrant,edit:true},draft={...dbRow(),edit_source:'legacy',edit_version:2,edit_title:'편집 초안 제목',edit_body:'<p>편집 초안</p>',edit_source_id:uuid,legacy_source_post_id:812,legacy_source_url:sourceUrl,legacy_media_references:[],legacy_projection_sha256:legacyContentProjectionDigest(canonicalRecord),edit_updated_at:'2026-10-11T10:00:00Z'};
  const f=fixture({grant,rows:[draft]});const result=await f.repository.items(actorId,{resource:'stories.rescue',page:1,perPage:20,q:'',status:'all',sort:'modified_desc'});
  expect(result.items[0]).toMatchObject({title:'편집 초안 제목',sourceId:812,legacySourceUrl:sourceUrl,modifiedAt:'2026-10-11T10:00:00Z',version:legacyCmsEditVersion(canonicalRecord,2,'편집 초안 제목','<p>편집 초안</p>')});
  expect(f.query.mock.calls[0]?.[0]).toContain("d.source='legacy'");
 });
 it('denies absent grants, cross-resource IDs, malformed rows and changed projection hashes closed',async()=>{
  const none=fixture({grant:{...viewGrant,view:false}});await expect(none.repository.items(actorId,{resource:'stories.rescue',page:1,perPage:20,q:'',status:'all',sort:'modified_desc'})).rejects.toMatchObject({code:'FORBIDDEN'});expect(none.query).not.toHaveBeenCalled();
  const other=fixture({grant:viewGrant,rows:[dbRow({category:'press'})]});await expect(other.repository.detail(actorId,'stories.rescue','legacy:'+uuid)).rejects.toMatchObject({code:'SOURCE_UNAVAILABLE'});
  const tampered=fixture({grant:viewGrant,rows:[dbRow({projection_sha256:'sha256:'+'0'.repeat(64)})]});await expect(tampered.repository.items(actorId,{resource:'stories.rescue',page:1,perPage:20,q:'',status:'all',sort:'modified_desc'})).rejects.toMatchObject({code:'SOURCE_UNAVAILABLE'});
 });
});
