import {describe,expect,it,vi} from 'vitest';
import {PostgresLegacyContentMediaImporter} from '../src/infrastructure/postgres-legacy-content-media';
import {legacyContentProjectionDigest,parseLegacyContentBatch} from '../src/infrastructure/postgres-legacy-content-catalog';

const id='c1f25310-f478-4e61-9bc7-e3b120f153fd';
const uuid='0875ab94-584b-4fd6-b749-270d7f40103a';
const mediaReference={alt_text:'구조 현장',source_url:'https://weactkorea.org/media/press/812/photo.jpg',rights_status:'pending'};
const mappedVariants={card_320:{key:'weact-new/v/320.jpg',sha256:'320'.padStart(64,'0'),bytes:1024,width:320,height:600},card_640:{key:'weact-new/v/640.jpg',sha256:'640'.padStart(64,'0'),bytes:1024,width:640,height:600},detail_960:{key:'weact-new/v/960.jpg',sha256:'9'.repeat(64),bytes:1024,width:960,height:600},detail_1600:{key:'weact-new/v/1600.jpg',sha256:'a'.repeat(64),bytes:1024,width:1600,height:600}};
const catalogBatch={version:1,records:[{publicId:id,sourcePostId:812,sourceUrl:'https://weactkorea.org/base/board/press_read.php?com_board_basic=read_form&com_board_idx=70&com_board_id=19',slug:'hope',kind:'story',category:'press',sourceStatus:'publish',publicationStatus:'published',publishedAt:'2026-08-02T00:00:00+09:00',modifiedAt:'2026-10-08T22:21:20.314596+00:00',title:'기사',summary:'요약',bodyHtml:'<p>원문</p>',mediaReferences:[mediaReference]}]};
const catalog=parseLegacyContentBatch(catalogBatch).records[0]!;
const projection=legacyContentProjectionDigest(catalog);
const catalogRow={content_id:id,source_post_id:catalog.sourcePostId,source_url:catalog.sourceUrl,slug:catalog.slug,kind:catalog.kind,category:catalog.category,source_status:catalog.sourceStatus,publication_status:catalog.publicationStatus,published_at_source:catalog.publishedAtSource,modified_at_source:catalog.modifiedAt,title:catalog.title,summary:catalog.summary,body_html:catalog.bodyHtml,media_references:catalog.mediaReferences,projection_sha256:projection};

function fixture(existing:Record<string,unknown>[]=[]){
 const calls:{sql:string;values?:readonly unknown[]}[]=[];
 const query=vi.fn(async(sql:string,values?:readonly unknown[])=>{
  calls.push({sql,values});
  if(sql.includes('FROM weact_cms.cms_legacy_content_catalog'))return {rows:[catalogRow],rowCount:1};
  if(sql.includes('INSERT INTO weact_cms.cms_legacy_public_content_media'))return existing.length?{rows:[],rowCount:0}:{rows:[{content_id:id}],rowCount:1};
  if(sql.includes('UPDATE weact_cms.cms_legacy_public_content_media'))return {rows:[{content_id:id}],rowCount:1};
  if(sql.includes('FROM weact_cms.cms_legacy_public_content_media'))return {rows:existing,rowCount:existing.length};
  return {rows:[],rowCount:0};
 });
 const client={query,release:vi.fn()},pool={connect:vi.fn(async()=>client)};
 return {mapper:new PostgresLegacyContentMediaImporter(pool as never),calls,query,client};
}

function manifest(reference=mediaReference,documentVersion=projection,publicationStatus='hidden',rightsStatus:string=reference.rights_status,rightsEvidence:string|null=null){
 return {version:1,mappings:[{contentId:id,referenceOrdinal:0,documentVersion,sourceReference:reference,sourceOwnerId:7,sourceAttachmentId:19,sourceAssetUuid:uuid,assetVersion:2,altText:reference.alt_text,rightsStatus,rightsEvidence,publicationStatus,variants:mappedVariants}]};
}

describe('PostgresLegacyContentMediaImporter',()=>{
 it('maps the exact catalog media reference as hidden pending media without changing the catalog',async()=>{
  const f=fixture();
  await expect(f.mapper.import(manifest())).resolves.toEqual({inserted:1,replayed:0,published:0,total:1});
  expect(f.calls.map(({sql})=>sql.trim().split(/\s+/)[0])).toEqual(['BEGIN','SELECT','INSERT','COMMIT']);
  expect(f.calls[1]!.sql).toContain('FOR SHARE');
  expect(f.calls[2]!.sql).toContain('cms_legacy_public_content_media');
  expect(f.calls[2]!.values?.[2]).toBe(JSON.stringify(mediaReference));
  expect(f.calls[2]!.values).toContain('hidden');
  expect(f.calls[2]!.values).toContain('pending');
  expect(f.calls.some(({sql})=>/UPDATE\s+weact_cms\.cms_legacy_content_catalog/i.test(sql))).toBe(false);
 });

 it('rejects a reference that differs from the exact catalog ordinal and rolls back',async()=>{
  const f=fixture();
  await expect(f.mapper.import(manifest({...mediaReference,source_url:'https://weactkorea.org/media/press/other.jpg'}))).rejects.toThrow();
  expect(f.calls.map(({sql})=>sql.trim().split(/\s+/)[0])).toEqual(['BEGIN','SELECT','ROLLBACK']);
 });

 it('rejects stale projection versions before writing media',async()=>{
  const f=fixture();
  await expect(f.mapper.import(manifest(mediaReference,'sha256:'+'0'.repeat(64)))).rejects.toThrow();
  expect(f.calls.map(({sql})=>sql.trim().split(/\s+/)[0])).toEqual(['BEGIN','SELECT','ROLLBACK']);
 });

 it('publishes a source attachment at the owner\'s direction while keeping rights pending and evidence empty',async()=>{
  const f=fixture();
  await expect(f.mapper.import(manifest(mediaReference,projection,'published'))).resolves.toEqual({inserted:1,replayed:0,published:0,total:1});
  expect(f.calls[2]!.values?.[29]).toBe('pending');
  expect(f.calls[2]!.values?.[30]).toBeNull();
  expect(f.calls[2]!.values?.[31]).toBe('published');
 });

 it('never publishes a rejected source attachment',async()=>{
  const f=fixture();
  await expect(f.mapper.import(manifest(mediaReference,projection,'published','rejected'))).rejects.toThrow();
  expect(f.calls).toHaveLength(0);
 });

 it('allows a separately reviewed rights grant while preserving the original pending source reference',async()=>{
  const f=fixture();
  await expect(f.mapper.import(manifest(mediaReference,projection,'published','authorized','Reviewed in signed photo release 2026-10-01'))).resolves.toEqual({inserted:1,replayed:0,published:0,total:1});
  expect(f.calls[2]!.values?.[2]).toBe(JSON.stringify(mediaReference));
  expect(f.calls[2]!.values?.[29]).toBe('authorized');
  expect(f.calls[2]!.values?.[30]).toBe('Reviewed in signed photo release 2026-10-01');
  expect(f.calls[2]!.values?.[31]).toBe('published');
 });

 it('replays an identical existing media row idempotently',async()=>{
  const media=mediaReference as Record<string,unknown>;
  const existingRow={content_id:id,reference_ordinal:0,source_reference:media,document_version:projection,source_owner_id:7,source_attachment_id:19,source_asset_uuid:uuid,asset_version:2,object_key_320:'weact-new/v/320.jpg',sha256_320:'320'.padStart(64,'0'),byte_size_320:1024,width_320:320,height_320:600,object_key_640:'weact-new/v/640.jpg',sha256_640:'640'.padStart(64,'0'),byte_size_640:1024,width_640:640,height_640:600,object_key_960:'weact-new/v/960.jpg',sha256_960:'9'.repeat(64),byte_size_960:1024,width_960:960,height_960:600,object_key_1600:'weact-new/v/1600.jpg',sha256_1600:'a'.repeat(64),byte_size_1600:1024,width_1600:1600,height_1600:600,alt_text:'구조 현장',rights_status:'pending',rights_evidence:null,publication_status:'hidden'};
  const f=fixture([existingRow]);
  await expect(f.mapper.import(manifest())).resolves.toEqual({inserted:0,replayed:1,published:0,total:1});
 });

 it('publishes an existing exact pending mapping without changing its source rights record',async()=>{
  const existingRow={content_id:id,reference_ordinal:0,source_reference:mediaReference,document_version:projection,source_owner_id:7,source_attachment_id:19,source_asset_uuid:uuid,asset_version:2,object_key_320:'weact-new/v/320.jpg',sha256_320:'320'.padStart(64,'0'),byte_size_320:1024,width_320:320,height_320:600,object_key_640:'weact-new/v/640.jpg',sha256_640:'640'.padStart(64,'0'),byte_size_640:1024,width_640:640,height_640:600,object_key_960:'weact-new/v/960.jpg',sha256_960:'9'.repeat(64),byte_size_960:1024,width_960:960,height_960:600,object_key_1600:'weact-new/v/1600.jpg',sha256_1600:'a'.repeat(64),byte_size_1600:1024,width_1600:1600,height_1600:600,alt_text:'구조 현장',rights_status:'pending',rights_evidence:null,publication_status:'hidden'};
  const f=fixture([existingRow]);
  await expect(f.mapper.import(manifest(mediaReference,projection,'published'))).resolves.toEqual({inserted:0,replayed:1,published:1,total:1});
  expect(f.calls.at(-2)?.sql).toContain("SET publication_status = 'published'");
  expect(f.calls.at(-2)?.values).toEqual([id,0]);
 });
});
