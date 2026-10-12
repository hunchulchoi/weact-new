import {describe,expect,it,vi} from 'vitest';
import {createPublicSearchSource} from '@/server/public-search-runtime';
import {NextPublicSearchSource} from '@/server/next-public-search-source';
import {OpenSearchPublicSearchSource} from '@/server/opensearch-public-search-source';

const pool={query:vi.fn()};
const index='weact-cms-search-'+'a'.repeat(64);
describe('public search runtime selection',()=>{
 it('keeps the PostgreSQL/Nori source until read cutover is explicitly enabled',()=>{
  expect(createPublicSearchSource(pool,{})).toBeInstanceOf(NextPublicSearchSource);
  expect(createPublicSearchSource(pool,{WEACT_CMS_SEARCH_READ_ENABLED:'false'})).toBeInstanceOf(NextPublicSearchSource);
 });
 it('selects OpenSearch only with an explicit read flag, index and internal endpoint',()=>{
  expect(createPublicSearchSource(pool,{WEACT_CMS_SEARCH_READ_ENABLED:'true',WEACT_CMS_SEARCH_READ_ENDPOINT:'http://opensearch:9200',WEACT_CMS_SEARCH_READ_INDEX:index})).toBeInstanceOf(OpenSearchPublicSearchSource);
 });
 it.each([
  {WEACT_CMS_SEARCH_READ_ENABLED:'yes'},
  {WEACT_CMS_SEARCH_READ_ENABLED:'true'},
  {WEACT_CMS_SEARCH_READ_ENABLED:'true',WEACT_CMS_SEARCH_READ_ENDPOINT:'http://attacker.example:9200',WEACT_CMS_SEARCH_READ_INDEX:index},
  {WEACT_CMS_SEARCH_READ_ENABLED:'true',WEACT_CMS_SEARCH_READ_ENDPOINT:'http://opensearch:9200',WEACT_CMS_SEARCH_READ_INDEX:'weact-public-v1'},
 ])('fails closed on invalid or incomplete OpenSearch cutover config %j',env=>{expect(()=>createPublicSearchSource(pool,env)).toThrow();});
});
