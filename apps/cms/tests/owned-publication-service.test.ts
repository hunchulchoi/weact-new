import {beforeEach,describe,expect,it,vi} from 'vitest';
import {OwnedCmsPublicationService} from '@/application/owned-cms-publication-service';
import type {OwnedCmsDraft} from '@/contracts/owned-cms-draft';
import type {OwnedPublicationAuthority,OwnedPublicSnapshot} from '@/contracts/owned-cms-publication';
import type {PublicRichBodyValue} from '@/contracts/public-rich-body';

const token='a'.repeat(64),id='f2b0c801-5708-4e0d-a242-5ac30103f760';
const draft:OwnedCmsDraft={id,source:'next',status:'draft',resource:'stories.rescue',version:4,authorId:'actor-17',title:'  구조 현장 기록  ',body:'<p>안전하게 구조했습니다.</p><script>window.bad=1</script><img src="/private">',createdAt:'2026-10-10T00:00:00Z',updatedAt:'2026-10-10T01:00:00Z'};
const display:PublicRichBodyValue={document:{type:'doc',content:[{type:'paragraph',attrs:{textAlign:null},content:[{type:'text',text:'안전하게 구조했습니다.'}]}]},omittedMedia:1,omittedLinks:0};
const publication:OwnedPublicSnapshot={contentId:id,resource:'stories.rescue',version:'sha256:'+'b'.repeat(64),title:'구조 현장 기록',summary:'안전하게 구조했습니다.',document:display.document,omittedMedia:1,omittedLinks:0,publishedAt:'2026-10-11T03:00:00Z',modifiedAt:'2026-10-11T03:00:00Z',status:'published'};
const authority:OwnedPublicationAuthority={actorId:'actor-17',identityVersion:'sha256:'+'c'.repeat(64)};
const tx={lockDraft:vi.fn(async(_id:string):Promise<OwnedCmsDraft|null>=>draft),readPublication:vi.fn(async(_id:string):Promise<OwnedPublicSnapshot|null>=>null),transactionTime:vi.fn(async()=> '2026-10-11T03:00:00Z'),insertPublication:vi.fn(async(_snapshot:OwnedPublicSnapshot)=>true),revokePublication:vi.fn(async(_id:string,_version:string)=>true)};
const repository={transaction:vi.fn(async<T>(callback:(value:typeof tx)=>Promise<T>):Promise<T>=>callback(tx))};
const auth={authorize:vi.fn(async(_token:string,_operation:'publish'|'revoke',_resource:string,_id:string):Promise<OwnedPublicationAuthority|null>=>authority)};
const renderer={render:vi.fn(async(_body:string)=>display)};
function service(){return new OwnedCmsPublicationService({repository:repository as never,authority:auth,renderer});}

beforeEach(()=>{vi.clearAllMocks();tx.lockDraft.mockResolvedValue(draft);tx.readPublication.mockResolvedValue(null);tx.insertPublication.mockResolvedValue(true);tx.revokePublication.mockResolvedValue(true);auth.authorize.mockResolvedValue(authority);});

describe('OwnedCmsPublicationService',()=>{
 it('publishes one safe immutable UUID snapshot after current-session owner and version checks',async()=>{
  const result=await service().publish(token,{resource:'stories.rescue',id,version:4});
  expect(result).toEqual({contentId:id,version:expect.stringMatching(/^sha256:[a-f0-9]{64}$/),status:'published'});
  expect(auth.authorize).toHaveBeenCalledTimes(3);
  expect(auth.authorize).toHaveBeenNthCalledWith(1,token,'publish','stories.rescue',id);
  expect(tx.lockDraft).toHaveBeenCalledWith(id);
  expect(renderer.render).toHaveBeenCalledWith(draft.body);
  const saved=tx.insertPublication.mock.calls[0]![0];
  expect(saved).toMatchObject({contentId:id,resource:'stories.rescue',title:'구조 현장 기록',summary:'안전하게 구조했습니다.',document:display.document,omittedMedia:1,omittedLinks:0,publishedAt:'2026-10-11T03:00:00Z',modifiedAt:'2026-10-11T03:00:00Z',status:'published'});
  expect(saved.version).toMatch(/^sha256:[a-f0-9]{64}$/);
  expect(JSON.stringify(saved)).not.toMatch(/window\.bad|private|<script|<img/i);
  expect(tx.readPublication).toHaveBeenCalledWith(id);
 });
 it('requires an opaque current session and exact owner; actor or draft version drift aborts before write',async()=>{
  auth.authorize.mockResolvedValueOnce(null);
  await expect(service().publish(token,{resource:'stories.rescue',id,version:4})).rejects.toMatchObject({code:'FORBIDDEN'});
  expect(repository.transaction).not.toHaveBeenCalled();
  auth.authorize.mockResolvedValue(authority);
  tx.lockDraft.mockResolvedValueOnce({...draft,authorId:'someone-else'});
  await expect(service().publish(token,{resource:'stories.rescue',id,version:4})).rejects.toMatchObject({code:'FORBIDDEN'});
  tx.lockDraft.mockResolvedValueOnce({...draft,version:5});
  await expect(service().publish(token,{resource:'stories.rescue',id,version:4})).rejects.toMatchObject({code:'CONFLICT'});
  expect(tx.insertPublication).not.toHaveBeenCalled();
 });
 it('never overwrites an existing or revoked snapshot on publish',async()=>{
  tx.readPublication.mockResolvedValueOnce(publication);
  await expect(service().publish(token,{resource:'stories.rescue',id,version:4})).rejects.toMatchObject({code:'CONFLICT'});
  expect(tx.insertPublication).not.toHaveBeenCalled();
 });
 it('rejects renderer projections containing non-display HTML or unsupported nodes',async()=>{
  renderer.render.mockResolvedValueOnce({document:{type:'doc',content:[{type:'html',attrs:{html:'<script>run()</script>'}}]},omittedMedia:0,omittedLinks:0} as never);
  await expect(service().publish(token,{resource:'stories.rescue',id,version:4})).rejects.toMatchObject({code:'SOURCE_UNAVAILABLE'});
  expect(tx.insertPublication).not.toHaveBeenCalled();
 });
 it('revokes only the existing published state and leaves snapshot fields unchanged',async()=>{
  tx.readPublication.mockResolvedValueOnce(publication);
  await expect(service().revoke(token,{resource:'stories.rescue',id,version:4})).resolves.toEqual({contentId:id,status:'revoked'});
  expect(auth.authorize).toHaveBeenCalledTimes(3);
  expect(tx.revokePublication).toHaveBeenCalledWith(id,publication.version);
  expect(tx.insertPublication).not.toHaveBeenCalled();
 });
 it('rejects malformed IDs and versions without opening a transaction',async()=>{
  await expect(service().publish(token,{resource:'stories.rescue',id:'wp:42',version:4})).rejects.toMatchObject({code:'INVALID_REQUEST'});
  await expect(service().revoke(token,{resource:'stories.rescue',id,version:0})).rejects.toMatchObject({code:'INVALID_REQUEST'});
  expect(repository.transaction).not.toHaveBeenCalled();
 });
 it('rolls back when fresh authorization changes before commit',async()=>{
  auth.authorize.mockResolvedValueOnce(authority).mockResolvedValueOnce({...authority,identityVersion:'sha256:'+'d'.repeat(64)});
  await expect(service().publish(token,{resource:'stories.rescue',id,version:4})).rejects.toMatchObject({code:'FORBIDDEN'});
  expect(tx.insertPublication).not.toHaveBeenCalled();
 });
});
