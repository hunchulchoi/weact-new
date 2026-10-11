import {describe,expect,it,vi} from 'vitest';
import {publishLegacyDocument} from '../src/lib/legacy-publication-client';
import type {EditorDocument} from '../src/contracts/cms';

const id='legacy:01234567-89ab-4cde-8abc-0123456789ab';
const version='sha256:'+'a'.repeat(64);
const document={id,source:'domain',resource:'stories.rescue',version,legacyDraftSaved:true,lifecycle:{publish:true}} as unknown as EditorDocument;

describe('legacy publication client',()=>{
 it('publishes only the saved legacy CAS version through the Next route',async()=>{
  const fetcher=vi.fn().mockResolvedValue(Response.json({contentId:id.slice(7),version,status:'published'}));
  await expect(publishLegacyDocument(document,fetcher)).resolves.toBeUndefined();
  expect(fetcher).toHaveBeenCalledWith('/api/cms/legacy-drafts/'+id.slice(7)+'/publish',{
   method:'POST',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify({resource:'stories.rescue',version}),
  });
 });
 it.each([
  {...document,legacyDraftSaved:false},
  {...document,lifecycle:{publish:false}},
  {...document,id:'wp:12'},
  {...document,version:'sha256:bad'},
 ])('rejects a stale or unauthorized legacy document before sending a request',async candidate=>{
  const fetcher=vi.fn();await expect(publishLegacyDocument(candidate as unknown as EditorDocument,fetcher)).rejects.toThrow();expect(fetcher).not.toHaveBeenCalled();
 });
 it('accepts a distinct immutable snapshot version but rejects a receipt for another UUID',async()=>{
  const fetcher=vi.fn().mockResolvedValue(Response.json({contentId:'11234567-89ab-4cde-8abc-0123456789ab',version:'sha256:'+'b'.repeat(64),status:'published'}));
  await expect(publishLegacyDocument(document,fetcher)).rejects.toThrow();
 });
 it('rejects an invalid publication version receipt',async()=>{
  const fetcher=vi.fn().mockResolvedValue(Response.json({contentId:id.slice(7),version:'invalid',status:'published'}));
  await expect(publishLegacyDocument(document,fetcher)).rejects.toThrow();
 });
 it('rejects a non-success API response',async()=>{
  const fetcher=vi.fn().mockResolvedValue(new Response(null,{status:409}));
  await expect(publishLegacyDocument(document,fetcher)).rejects.toThrow();
 });
});
