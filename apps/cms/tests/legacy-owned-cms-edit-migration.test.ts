import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {describe,expect,it} from 'vitest';

describe('legacy owned article edit migration',()=>{
 it('permits legacy draft overlays with nullable source post IDs and immutable source/media provenance',()=>{
  const sql=readFileSync(resolve(process.cwd(),'../../db/migrations/20261012_013_legacy_owned_cms_edits.sql'),'utf8');
  expect(sql).toContain("CHECK (source IN ('next','legacy'))");
  expect(sql).toMatch(/legacy_source_post_id bigint CHECK \(legacy_source_post_id IS NULL OR legacy_source_post_id > 0\)/);
  expect(sql).toMatch(/legacy_source_url text/);
  expect(sql).toMatch(/legacy_media_references jsonb CHECK[\s\S]*jsonb_typeof\(legacy_media_references\) = 'array'/);
  expect(sql).toMatch(/source = 'legacy' AND legacy_source_id IS NOT NULL AND legacy_source_id = id AND legacy_source_url IS NOT NULL[\s\S]*legacy_media_references IS NOT NULL/);
 });
});
