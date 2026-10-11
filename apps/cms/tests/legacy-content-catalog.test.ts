import {describe,expect,it,vi} from 'vitest';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {parseLegacyContentBatch,PostgresLegacyContentCatalog} from '@/infrastructure/postgres-legacy-content-catalog';

const id='c1f25310-f478-4e61-9bc7-e3b120f153fd';
const row={publicId:id,sourcePostId:812,sourceUrl:'https://weactkorea.org/base/board/press_read.php?com_board_basic=read_form&com_board_idx=70&com_board_id=19',slug:'hope',kind:'story',category:'press',sourceStatus:'publish',publicationStatus:'published',publishedAt:'2026-08-02T00:00:00+09:00',modifiedAt:'2026-10-08T22:21:20.314596+00:00',title:'기사',summary:'요약',bodyHtml:'<p>원문</p>',mediaReferences:[{attachmentId:91,uuid:'b2607a80-41aa-4f00-a6f5-9d9dc864c972',originalKey:'cms/originals/91/legacy-source.jpg',variants:{card_320:'cms/derivatives/91/card_320.webp'}}]};
const batch={version:1,records:[row]};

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
 it('reads only published, non-future canonical UUID content and preserves its legacy media keys',async()=>{
  const dbRow={content_id:id,source_post_id:row.sourcePostId,source_url:row.sourceUrl,slug:row.slug,kind:row.kind,category:row.category,source_status:row.sourceStatus,publication_status:row.publicationStatus,published_at_source:row.publishedAt,modified_at_source:row.modifiedAt,title:row.title,summary:row.summary,body_html:row.bodyHtml,media_references:row.mediaReferences,projection_sha256:'sha256:'+'a'.repeat(64),source_dates_consistent:true};
  const pool={query:vi.fn(async(_sql:string,_values?:readonly unknown[])=>({rows:[dbRow],rowCount:1})),connect:vi.fn()};
  const catalog=new PostgresLegacyContentCatalog(pool as never,()=> 'sha256:'+'a'.repeat(64));
  await expect(catalog.detail(id)).resolves.toEqual(parseLegacyContentBatch(batch).records[0]);
  expect(pool.query.mock.calls[0]?.[0]).toMatch(/publication_status\s*=\s*'published'[\s\S]*published_at\s*<=\s*statement_timestamp\(\)/);
 });
 it('fails closed if the additive migration is absent or does not preserve UUID/source/media fields',()=>{
  const sql=readFileSync(resolve(process.cwd(),'../../db/migrations/20261011_006_legacy_content_catalog.sql'),'utf8');
  expect(sql).toMatch(/CREATE TABLE weact_cms\.cms_legacy_content_catalog/);
  for(const field of ['content_id uuid PRIMARY KEY','source_post_id bigint NOT NULL UNIQUE','source_url text NOT NULL UNIQUE','source_status text NOT NULL','published_at_source text','media_references jsonb NOT NULL','projection_sha256 text NOT NULL'])expect(sql).toContain(field);
  expect(sql).toMatch(/publication_status IN \('published','draft','private','pending','future','archived','hidden'\)/);
 });
});
