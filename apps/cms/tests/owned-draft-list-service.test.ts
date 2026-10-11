import {describe,expect,it,vi} from 'vitest';
import {OwnedCmsDraftListService} from '../src/application/owned-cms-draft-list-service';
import {CmsSessionError} from '../src/application/cms-session-resolver';
import type {OwnedCmsDraftListItem} from '../src/contracts/owned-cms-draft';

const token='a'.repeat(64),id='f2b0c801-5708-4e0d-a242-5ac30103f760';
const proof={actorId:'actor-17',sessionId:'11111111-1111-4111-8111-111111111111',expiresAt:Date.now()+60_000,identityVersion:'sha256:'+'c'.repeat(64)};
const item:OwnedCmsDraftListItem={id,resource:'stories.rescue',version:3,title:'구조 기록',updatedAt:'2026-10-10T01:00:00Z',status:'published'};
function setup(){
 const resolve=vi.fn(async()=>proof),listOwned=vi.fn(async()=>({items:[item],hasMore:false}));
 return {resolve,listOwned,service:new OwnedCmsDraftListService({sessions:{resolve},drafts:{listOwned}})};
}
describe('OwnedCmsDraftListService',()=>{
 it('lists metadata for the current actor and revalidates session identity after the read',async()=>{
  const {service,resolve,listOwned}=setup();
  await expect(service.list(token,10)).resolves.toEqual({items:[item],hasMore:false});
  expect(listOwned).toHaveBeenCalledExactlyOnceWith('actor-17',10);expect(resolve).toHaveBeenCalledTimes(2);expect(resolve).toHaveBeenCalledWith(token);
  expect(JSON.stringify(await service.list(token,1))).not.toMatch(/body|revision|authorId/i);
 });
 it('rejects malformed opaque sessions and page bounds before private reads',async()=>{
  const {service,resolve,listOwned}=setup();
  await expect(service.list('wp:42',10)).rejects.toMatchObject({code:'AUTH_REQUIRED'});
  await expect(service.list(token,0)).rejects.toMatchObject({code:'INVALID_REQUEST'});
  await expect(service.list(token,51)).rejects.toMatchObject({code:'INVALID_REQUEST'});
  expect(resolve).not.toHaveBeenCalled();expect(listOwned).not.toHaveBeenCalled();
 });
 it('discards list data if the actor, session, or identity version changes during the read',async()=>{
  const {service,resolve}=setup();resolve.mockResolvedValueOnce(proof).mockResolvedValueOnce({...proof,identityVersion:'sha256:'+'d'.repeat(64)});
  await expect(service.list(token,10)).rejects.toMatchObject({code:'FORBIDDEN'});
 });
 it('preserves current-session authentication failures and hides repository diagnostics',async()=>{
  const {service,resolve,listOwned}=setup();resolve.mockRejectedValueOnce(new CmsSessionError('AUTH_REQUIRED'));
  await expect(service.list(token,10)).rejects.toMatchObject({code:'AUTH_REQUIRED'});
  listOwned.mockRejectedValueOnce(new Error('private database URL'));
  await expect(service.list(token,10)).rejects.toMatchObject({code:'SOURCE_UNAVAILABLE'});
 });
});
