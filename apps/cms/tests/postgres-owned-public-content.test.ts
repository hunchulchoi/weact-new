import {describe,expect,it,vi} from 'vitest';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {PostgresOwnedPublicContentReader} from '@/infrastructure/postgres-owned-public-content-reader';

const id='f2b0c801-5708-4e0d-a242-5ac30103f760';
const doc={type:'doc',content:[{type:'paragraph',attrs:{textAlign:null},content:[{type:'text',text:'새 UUID로 작성한 공개 소식'}]}]};
const row={public_id:id,resource:'stories.rescue',version:'sha256:'+'a'.repeat(64),title:'새 공개 소식',summary:'요약',document:doc,omitted_media:0,omitted_links:0,published_at:'2026-10-10T12:00:00Z',modified_at:'2026-10-10T13:00:00Z',status:'published'};
const pool={query:vi.fn(async(_sql:string,_values?:readonly unknown[])=>({rows:[row],rowCount:1}))};

describe('PostgresOwnedPublicContentReader',()=>{
 it('reads only published, non-future owned UUID snapshots and maps the public rich contract',async()=>{
  const reader=new PostgresOwnedPublicContentReader(pool as never);
  await expect(reader.detail(id)).resolves.toEqual({publicId:id,version:row.version,kind:'story',category:'rescue',title:row.title,summary:row.summary,document:doc,omittedMedia:0,omittedLinks:0,publishedAt:row.published_at,modifiedAt:row.modified_at,publication:'published'});
  const [sql,values]=pool.query.mock.calls[0]!;
  expect(sql).toMatch(/weact_cms\.cms_owned_publications/);
  expect(sql).toMatch(/status\s*=\s*'published'/i);
  expect(sql).toMatch(/published_at\s*<=\s*statement_timestamp\(\)/i);
  expect(values).toEqual([id]);
  expect(sql).not.toMatch(/wordpress|wp_posts|legacy/i);
 });
 it('does no query for malformed or legacy-shaped ids',async()=>{
  const reader=new PostgresOwnedPublicContentReader(pool as never);
  await expect(reader.detail('wp:42')).rejects.toMatchObject({code:'INVALID_REQUEST'});
  expect(pool.query).not.toHaveBeenCalled();
 });
 it('returns null for missing, revoked, or future publication rows',async()=>{
  pool.query.mockResolvedValueOnce({rows:[],rowCount:0} as never);
  const reader=new PostgresOwnedPublicContentReader(pool as never);
  await expect(reader.detail(id)).resolves.toBeNull();
 });
 it('fails closed on invalid database receipts and hides driver errors',async()=>{
  pool.query.mockResolvedValueOnce({rows:[{...row,status:'draft'}],rowCount:1} as never);
  const reader=new PostgresOwnedPublicContentReader(pool as never);
  await expect(reader.detail(id)).rejects.toMatchObject({code:'SOURCE_UNAVAILABLE'});
  pool.query.mockRejectedValueOnce(new Error('private db host and password'));
  await expect(reader.detail(id)).rejects.toMatchObject({code:'SOURCE_UNAVAILABLE'});
 });
 it('declares an additive UUID-owned publication snapshot schema with revocation and bounds',()=>{
  const migration=readFileSync(resolve(process.cwd(),'../../db/migrations/20261011_004_owned_cms_publications.sql'),'utf8');
  expect(migration).toMatch(/CREATE TABLE weact_cms\.cms_owned_publications/);
  expect(migration).toMatch(/FOREIGN KEY \(content_id, resource\)[\s\S]*cms_owned_drafts\(id, resource\)/);
  expect(migration).toMatch(/status IN \('published', 'revoked'\)/);
  expect(migration).toMatch(/published_at timestamptz/);
  expect(migration).toMatch(/pg_column_size\(document\) <= 2097152/);
  expect(migration).not.toMatch(/wp_posts|com_board_idx|source_url|source_id/i);
 });
});
