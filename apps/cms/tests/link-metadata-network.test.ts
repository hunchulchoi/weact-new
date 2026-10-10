// @vitest-environment node
import {describe,expect,it} from 'vitest';
import {fetchPublicHtml} from '../src/server/link-metadata-fetch';
import {extractLinkMetadata} from '../src/server/link-metadata-parse';
const enabled=process.env.WEACT_LINK_METADATA_NETWORK_ALLOW==='1';
describe('explicit public metadata transport integration',()=>{
 it.skipIf(!enabled)('uses real DNS/TLS and extracts public example metadata without credentials',async()=>{
  const result=await fetchPublicHtml('https://example.com/');
  expect(result.url).toBe('https://example.com/');
  const metadata=extractLinkMetadata(result.html,result.url,new Date().toISOString());
  expect(metadata.title).toBe('Example Domain');expect(metadata.source).toBe('example.com');
  expect(Object.keys(metadata).sort()).toEqual(['description','fetchedAt','provider','source','title','url','videoId']);
 },10000);
});
