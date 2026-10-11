import {describe,expect,it,vi} from 'vitest';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {parseLegacyContentBatch,PostgresLegacyContentCatalog} from '@/infrastructure/postgres-legacy-content-catalog';

const id='c1f25310-f478-4e61-9bc7-e3b120f153fd';
const row={publicId:id,sourcePostId:812,sourceUrl:'https://weactkorea.org/base/board/press_read.php?com_board_basic=read_form&com_board_idx=70&com_board_id=19',slug:'hope',kind:'story',category:'press',sourceStatus:'publish',publicationStatus:'published',publishedAt:'2026-08-02T00:00:00+09:00',modifiedAt:'2026-10-08T22:21:20.314596+00:00',title:'기사',summary:'요약',bodyHtml:'<p>원문</p>',mediaReferences:[{attachmentId:91,uuid:'b2607a80-41aa-4f00-a6f5-9d9dc864c972',originalKey:'cms/originals/91/legacy-source.jpg',variants:{card_320:'cms/derivatives/91/card_320.webp'}}]};
const batch={version:1,records:[row]};
function publicMediaReference(){
 const uuid='b2607a80-41aa-4f00-a6f5-9d9dc864c972';
 const variants=['card_320','card_640','detail_960','detail_1600'] as const;
 return {source_owner_id:812,source_attachment_id:91,source_asset_uuid:uuid,asset_version:1,
  original_key:`weact-new/cms/originals/${uuid}/v1/source.jpg`,
  variants:Object.fromEntries(variants.map(name=>[name,`weact-new/cms/derivatives/${uuid}/v1/webp-v1/${name}.webp`])),
  variant_metadata:Object.fromEntries(variants.map((name,index)=>[name,{sha256:String(index+1).repeat(64),byte_size:200+index,width:[320,640,960,1600][index],height:200}])),
  alt_text:'구조 현장 사진',rights_status:'authorized',rights_evidence:'Legacy published article referenced this attachment.',publication_status:'published'};
}

describe('legacy PostgreSQL content catalog import and read seam',()=>{
 it('validates source identity, category and media references without rewriting source dates or keys',()=>{
  const parsed=parseLegacyContentBatch(batch);
  expect(parsed.records[0]).toMatchObject({publicId:id,canonicalUrl:'/?content='+id,publishedAtSource:row.publishedAt,mediaReferences:row.mediaReferences});
  for(const patch of [{publicId:'wp:812'},{sourceUrl:row.sourceUrl.replace('com_board_id=19','com_board_id=16')},{category:'rescue'},{publicationStatus:'publish'},{mediaReferences:'broken'},{publishedAt:'tomorrow'}]){
   expect(()=>parseLegacyContentBatch({version:1,records:[{...row,...patch}]})).toThrow();
  }
 });
 it('fails closed on duplicate UUIDs, source identities and malformed batches',()=>{
  expect(()=>parseLegacyContentBatch({version:1,records:[row,row]})).toThrow();
  expect(()=>parseLegacyContentBatch({version:1,records:[row,{...row,publicId:'d1f25310-f478-4e61-9bc7-e3b120f153fd'}]})).toThrow();
  expect(()=>parseLegacyContentBatch({version:2,records:[row]})).toThrow();
  expect(()=>parseLegacyContentBatch({version:1,records:[]})).toThrow();
 });
 it('accepts only deterministic native UUIDv5 collection drafts without a WordPress post id',()=>{
  const native={...row,publicId:'717944c0-ec7c-5955-a130-55dc13983ee7',sourcePostId:null,sourceUrl:row.sourceUrl.replace('idx=70','idx=71'),slug:'board-19-71',sourceStatus:'draft',publicationStatus:'draft',publishedAt:null,modifiedAt:'2026-10-08T22:21:20.314679+00:00',mediaReferences:[{source_url:'https://weactkorea.org/base/component/board/board_19/u_image/71/photo.jpg',alt_text:'사진',rights_status:'pending'}]};
  expect(parseLegacyContentBatch({version:1,records:[native]}).records[0]).toMatchObject({publicId:native.publicId,sourcePostId:null,sourceUrl:native.sourceUrl,sourceStatus:'draft',publicationStatus:'draft',mediaReferences:native.mediaReferences});
  expect(()=>parseLegacyContentBatch({version:1,records:[{...native,publicId:id}]})).toThrow();
  expect(()=>parseLegacyContentBatch({version:1,records:[{...native,publicationStatus:'published',sourceStatus:'publish'}]})).toThrow();
  expect(()=>parseLegacyContentBatch({version:1,records:[{...native,mediaReferences:[{...native.mediaReferences[0],object_key:'weact-new/fake.webp'}]}]})).toThrow();
 });
 it('imports collection-only drafts without inventing a WordPress id or publishing pending media',async()=>{
  const native={...row,publicId:'717944c0-ec7c-5955-a130-55dc13983ee7',sourcePostId:null,sourceUrl:row.sourceUrl.replace('idx=70','idx=71'),slug:'board-19-71',sourceStatus:'draft',publicationStatus:'draft',publishedAt:null,modifiedAt:'2026-10-08T22:21:20.314679+00:00',mediaReferences:[{source_url:'https://weactkorea.org/base/component/board/board_19/u_image/71/photo.jpg',alt_text:'사진',rights_status:'pending'}]};
  const query=vi.fn(async(sql:string,_values?:readonly unknown[]):Promise<{rows:Record<string,unknown>[];rowCount:number}>=>({rows:sql.includes('RETURNING')?[{content_id:native.publicId,projection_sha256:'sha256:'+'a'.repeat(64)}]:[],rowCount:1}));
  const client={query,release:vi.fn()},pool={connect:vi.fn(async()=>client)};
  const catalog=new PostgresLegacyContentCatalog(pool as never,()=> 'sha256:'+'a'.repeat(64));
  await expect(catalog.import({version:1,records:[native]})).resolves.toEqual({inserted:1,replayed:0});
  expect(query.mock.calls[1]?.[1]?.[1]).toBeNull();
  expect(query.mock.calls.map(([sql])=>sql.trim().split(/\s+/)[0])).toEqual(['BEGIN','INSERT','COMMIT']);
  query.mockClear();
  query.mockImplementation(async(sql:string):Promise<{rows:Record<string,unknown>[];rowCount:number}>=>({rows:sql.includes('RETURNING')?[]:sql.includes('SELECT')?[{content_id:native.publicId,source_post_id:null,source_url:native.sourceUrl,projection_sha256:'sha256:'+'a'.repeat(64)}]:[],rowCount:1}));
  await expect(catalog.import({version:1,records:[native]})).resolves.toEqual({inserted:0,replayed:1});
  expect(query.mock.calls.at(-1)?.[0]).toBe('COMMIT');
 });
 it('writes an atomic insert-only batch and refuses changed replays',async()=>{
  const query=vi.fn(async(sql:string):Promise<{rows:Record<string,unknown>[];rowCount:number}>=>({rows:sql.includes('RETURNING')?[{content_id:id,projection_sha256:'sha256:'+'a'.repeat(64)}]:[],rowCount:1}));
  const client={query,release:vi.fn()};
  const pool={connect:vi.fn(async()=>client)};
  const catalog=new PostgresLegacyContentCatalog(pool as never,()=> 'sha256:'+'a'.repeat(64));
  await expect(catalog.import(batch)).resolves.toEqual({inserted:1,replayed:0});
  expect(client.query.mock.calls.map(([sql])=>sql.trim().split(/\s+/)[0])).toEqual(['BEGIN','INSERT','COMMIT']);
  expect(client.query.mock.calls[1]?.[0]).toMatch(/ON CONFLICT DO NOTHING/);
  query.mockClear();
  query.mockImplementation(async(sql:string)=>({rows:sql.includes('RETURNING')?[]:sql.includes('SELECT')?[{content_id:id,source_post_id:row.sourcePostId,source_url:row.sourceUrl,projection_sha256:'sha256:'+'b'.repeat(64)}]:[],rowCount:1}));
  await expect(catalog.import(batch)).rejects.toMatchObject({code:'SOURCE_UNAVAILABLE'});
  expect(query.mock.calls.at(-1)?.[0]).toBe('ROLLBACK');
 });
 it('imports only complete authorized media grants bound to the content projection',async()=>{
  const media=publicMediaReference(),input={version:1,records:[{...row,mediaReferences:[media]}]};
  const query=vi.fn(async(sql:string,_values?:readonly unknown[]):Promise<{rows:Record<string,unknown>[];rowCount:number}>=>({rows:sql.includes('cms_legacy_public_content_media')?[{content_id:id}]:[{content_id:id,projection_sha256:'sha256:'+'a'.repeat(64)}],rowCount:1}));
  const client={query,release:vi.fn()},pool={connect:vi.fn(async()=>client)};
  const catalog=new PostgresLegacyContentCatalog(pool as never,()=> 'sha256:'+'a'.repeat(64));
  await expect(catalog.import(input)).resolves.toEqual({inserted:1,replayed:0});
  const mediaCall=query.mock.calls.find(([sql])=>sql.includes('INSERT INTO weact_cms.cms_legacy_public_content_media'));
  expect(mediaCall?.[0]).toMatch(/source_reference[\s\S]*document_version[\s\S]*rights_status[\s\S]*publication_status/);
  expect(mediaCall?.[1]).toContain(JSON.stringify(media));
  expect(query.mock.calls.map(([sql])=>sql.trim().split(/\s+/)[0])).toEqual(['BEGIN','INSERT','INSERT','COMMIT']);
 });
 it('reads only published, non-future canonical UUID content and preserves its legacy media keys',async()=>{
  const dbRow={content_id:id,source_post_id:row.sourcePostId,source_url:row.sourceUrl,slug:row.slug,kind:row.kind,category:row.category,source_status:row.sourceStatus,publication_status:row.publicationStatus,published_at_source:row.publishedAt,modified_at_source:row.modifiedAt,title:row.title,summary:row.summary,body_html:row.bodyHtml,media_references:row.mediaReferences,projection_sha256:'sha256:'+'a'.repeat(64),source_dates_consistent:true};
  const pool={query:vi.fn(async(_sql:string,_values?:readonly unknown[])=>({rows:[dbRow],rowCount:1})),connect:vi.fn()};
  const catalog=new PostgresLegacyContentCatalog(pool as never,()=> 'sha256:'+'a'.repeat(64));
  await expect(catalog.detail(id)).resolves.toEqual(parseLegacyContentBatch(batch).records[0]);
  expect(pool.query.mock.calls[0]?.[0]).toMatch(/publication_status\s*=\s*'published'[\s\S]*published_at\s*<=\s*statement_timestamp\(\)/);
 });
 it('projects legacy detail into the Next public article contract without HTML or unverified media',async()=>{
  const dbRow={content_id:id,source_post_id:row.sourcePostId,source_url:row.sourceUrl,slug:row.slug,kind:row.kind,category:row.category,source_status:row.sourceStatus,publication_status:row.publicationStatus,published_at_source:row.publishedAt,modified_at_source:row.modifiedAt,title:row.title,summary:row.summary,body_html:'<h2>현장 소식</h2><p><strong>안전하게</strong> 구조했습니다.</p>',media_references:[],projection_sha256:'sha256:'+'a'.repeat(64),source_dates_consistent:true};
  const pool={query:vi.fn(async(_sql:string,_values?:readonly unknown[])=>({rows:[dbRow],rowCount:1})),connect:vi.fn()};
  const catalog=new PostgresLegacyContentCatalog(pool as never,()=> 'sha256:'+'a'.repeat(64));
  const result=await catalog.publicArticle(id);
  expect(result).toMatchObject({publicId:id,version:'sha256:'+'a'.repeat(64),title:'기사',category:'press',document:{type:'doc',content:[{type:'heading',attrs:{level:2},content:[{type:'text',text:'현장 소식'}]},{type:'paragraph',content:[{type:'text',text:'안전하게',marks:[{type:'bold'}]},{type:'text',text:' 구조했습니다.'}]}]},omittedMedia:0,omittedLinks:0});
  expect(JSON.stringify(result)).not.toContain('<h2>');
  expect(pool.query.mock.calls[0]?.[0]).toMatch(/NOT EXISTS[\s\S]*cms_owned_publications[\s\S]*cms_owned_drafts/);
  expect(pool.query.mock.calls[0]?.[0]).toContain("draft.source='next'");
 });
 it('keeps legacy article text available while photo access remains an independent approved manifest',async()=>{
  const dbRow={content_id:id,source_post_id:row.sourcePostId,source_url:row.sourceUrl,slug:row.slug,kind:row.kind,category:row.category,source_status:row.sourceStatus,publication_status:row.publicationStatus,published_at_source:row.publishedAt,modified_at_source:row.modifiedAt,title:row.title,summary:row.summary,body_html:'<p>기록된 활동</p>',media_references:row.mediaReferences,projection_sha256:'sha256:'+'a'.repeat(64),source_dates_consistent:true};
  const pool={query:vi.fn(async(_sql:string,_values?:readonly unknown[])=>({rows:[dbRow],rowCount:1})),connect:vi.fn()};
  const catalog=new PostgresLegacyContentCatalog(pool as never,()=> 'sha256:'+'a'.repeat(64));
  const result=await catalog.publicArticle(id);
  expect(result).toMatchObject({publicId:id,document:{type:'doc',content:[{type:'paragraph',content:[{type:'text',text:'기록된 활동'}]}]}});
  expect(JSON.stringify(result)).not.toContain('cms/derivatives');
 });
 it.each([
  ['inline image in legacy HTML',{media_references:[],body_html:'<p>소식</p><img src="https://weactkorea.org/photo.jpg">'}],
 ])('keeps the readable article while omitting ungranted media from %s',async(_label,patch)=>{
  const dbRow={content_id:id,source_post_id:row.sourcePostId,source_url:row.sourceUrl,slug:row.slug,kind:row.kind,category:row.category,source_status:row.sourceStatus,publication_status:row.publicationStatus,published_at_source:row.publishedAt,modified_at_source:row.modifiedAt,title:row.title,summary:row.summary,body_html:'<p>원문</p>',media_references:[],projection_sha256:'sha256:'+'a'.repeat(64),source_dates_consistent:true,...(patch as Record<string,unknown>)};
  const pool={query:vi.fn(async(_sql:string,_values?:readonly unknown[])=>({rows:[dbRow],rowCount:1})),connect:vi.fn()};
  const catalog=new PostgresLegacyContentCatalog(pool as never,()=> 'sha256:'+'a'.repeat(64));
  await expect(catalog.publicArticle(id)).resolves.toMatchObject({
   publicId:id,
   document:{type:'doc',content:[{type:'paragraph',content:[{type:'text',text:'소식'}]}]},
   omittedMedia:1,
   omittedLinks:0,
  });
 });
 it('serves the existing public story list contract directly from PostgreSQL with stable order and layout',async()=>{
  const makeDbRow=(sourcePostId:number,category:'press'|'rescue'='press')=>{
   const sourceUrl=category==='press'?`https://weactkorea.org/base/board/press_read.php?com_board_basic=read_form&com_board_idx=${sourcePostId}&com_board_id=19`:`https://weactkorea.org/base/board/act_read.php?com_board_basic=read_form&com_board_idx=${sourcePostId}&com_board_id=16`;
   const content={...row,publicId:sourcePostId===812?id:`d1f25310-f478-4e61-9bc7-e3b120fd${String(sourcePostId).padStart(4,'0')}`,sourcePostId,sourceUrl,category,kind:'story' as const};
   return {content_id:content.publicId,source_post_id:sourcePostId,source_url:sourceUrl,slug:content.slug,kind:content.kind,category:content.category,source_status:content.sourceStatus,publication_status:content.publicationStatus,published_at_source:content.publishedAt,modified_at_source:content.modifiedAt,title:content.title+' '+sourcePostId,summary:content.summary,body_html:content.bodyHtml,media_references:content.mediaReferences,projection_sha256:'sha256:'+'a'.repeat(64),source_dates_consistent:true,source_type:'legacy'};
  };
  const first=makeDbRow(812),second=makeDbRow(813);
  const pool={query:vi.fn(async(sql:string,_values?:readonly unknown[])=>sql.includes('cms_owned_board_layouts')?({rows:[{layout:'feed'}],rowCount:1}):({rows:[first,second] as Record<string,unknown>[],rowCount:2})),connect:vi.fn()};
  const catalog=new PostgresLegacyContentCatalog(pool as never,()=> 'sha256:'+'a'.repeat(64));
  await expect(catalog.list({category:'press',page:2})).resolves.toEqual({category:'press',layout:'feed',page:2,perPage:24,hasMore:false,items:[first,second].map(item=>({publicId:item.content_id,version:item.projection_sha256,kind:'story',category:'press',title:item.title,summary:item.summary,publishedAt:'2026-08-01T15:00:00Z',modifiedAt:'2026-10-08T22:21:20Z',publication:'published',url:'/?content='+item.content_id,textOnly:true}))});
  expect(pool.query.mock.calls[0]?.[1]).toEqual(['stories.press']);
  expect(pool.query.mock.calls[0]?.[0]).toContain('cms_owned_board_layouts');
  expect(pool.query.mock.calls[1]?.[1]).toEqual(['press',24]);
  expect(pool.query.mock.calls[1]?.[0]).toContain('FROM weact_cms.cms_owned_publications');
  expect(pool.query.mock.calls[1]?.[0]).toContain("p.status='published'");
  expect(pool.query.mock.calls[1]?.[0]).toMatch(/NOT EXISTS\s*\(SELECT 1 FROM weact_cms\.cms_owned_publications owned WHERE owned\.content_id=c\.content_id\)/);
  expect(pool.query.mock.calls[1]?.[0]).toMatch(/ORDER BY published_at DESC NULLS LAST,\s*modified_at DESC,\s*content_id ASC[\s\S]*LIMIT 25 OFFSET \$2/);
  expect(pool.query.mock.calls[1]?.[0]).toMatch(/category=\$1[\s\S]*publication_status='published'[\s\S]*published_at<=statement_timestamp\(\)/);
 });
 it('lists a published owned override once under the same public UUID and excludes its legacy snapshot',async()=>{
  const version='sha256:'+'b'.repeat(64),published='2026-10-10T01:02:03.000Z',modified='2026-10-11T01:02:03.000Z';
  const owned={content_id:id,source_post_id:null,source_url:null,slug:null,kind:'story',category:'press',source_status:'publish',publication_status:'published',published_at_source:published,modified_at_source:modified,title:'수정된 기사',summary:'수정된 요약',body_html:null,media_references:[],projection_sha256:version,source_dates_consistent:true,source_type:'owned'};
  const pool={query:vi.fn(async(sql:string,_values?:readonly unknown[])=>sql.includes('cms_owned_board_layouts')?({rows:[{layout:'feed'}],rowCount:1}):({rows:[owned],rowCount:1})),connect:vi.fn()};
  const catalog=new PostgresLegacyContentCatalog(pool as never);
  await expect(catalog.list({category:'press',page:1})).resolves.toMatchObject({items:[{publicId:id,version,title:'수정된 기사',summary:'수정된 요약',category:'press',publication:'published'}]});
 });
 it('fails closed on a malformed row returned by the public story reader',async()=>{
  const pool={query:vi.fn(async(sql:string,_values?:readonly unknown[])=>sql.includes('cms_owned_board_layouts')?({rows:[{layout:'feed'}],rowCount:1}):({rows:[{content_id:id,source_post_id:812,source_url:row.sourceUrl,slug:row.slug,kind:'story',category:'press',source_status:'publish',publication_status:'published',published_at_source:row.publishedAt,modified_at_source:row.modifiedAt,title:row.title,summary:row.summary,body_html:row.bodyHtml,media_references:row.mediaReferences,projection_sha256:'sha256:'+'a'.repeat(64),source_dates_consistent:false}],rowCount:1})),connect:vi.fn()};
  const catalog=new PostgresLegacyContentCatalog(pool as never,()=> 'sha256:'+'a'.repeat(64));
  await expect(catalog.list({category:'press',page:1})).rejects.toMatchObject({code:'SOURCE_UNAVAILABLE'});
 });
 it('fails closed if the additive migration is absent or does not preserve UUID/source/media fields',()=>{
  const sql=readFileSync(resolve(process.cwd(),'../../db/migrations/20261011_006_legacy_content_catalog.sql'),'utf8');
  expect(sql).toMatch(/CREATE TABLE weact_cms\.cms_legacy_content_catalog/);
  for(const field of ['content_id uuid PRIMARY KEY','source_post_id bigint NOT NULL UNIQUE','source_url text NOT NULL UNIQUE','source_status text NOT NULL','published_at_source text','media_references jsonb NOT NULL','projection_sha256 text NOT NULL'])expect(sql).toContain(field);
  expect(sql).toMatch(/publication_status IN \('published','draft','private','pending','future','archived','hidden'\)/);
 });
 it('makes the source post id nullable only for unpublished native collection records',()=>{
  const sql=readFileSync(resolve(process.cwd(),'../../db/migrations/20261012_014_legacy_native_source_ids.sql'),'utf8');
  expect(sql).toMatch(/ALTER COLUMN source_post_id DROP NOT NULL/);
  expect(sql).toMatch(/source_post_id IS NOT NULL OR \(source_status = 'draft' AND publication_status = 'draft'\)/);
 });
});
