import {beforeEach,describe,expect,it,vi} from 'vitest';
import {LegacyCmsPublicationService} from '@/application/legacy-cms-publication-service';
import type {LegacyCmsPublicationAuthority} from '@/application/legacy-cms-publication-service';
import type {OwnedPublicSnapshot} from '@/contracts/owned-cms-publication';
import type {PublicRichBodyValue} from '@/contracts/public-rich-body';

const token='a'.repeat(64),id='f2b0c801-5708-4e0d-a242-5ac30103f760';
const version='sha256:'+'a'.repeat(64);
const sourceUrl='https://weact.org/?com_board_id=13&com_board_idx=42';
const draft={id,source:'legacy',status:'draft',resource:'stories.rescue',version:4,authorId:'actor-17',title:'구조 기록',body:'<p>안전하게 구조했습니다.</p>',createdAt:'2026-10-10T00:00:00Z',updatedAt:'2026-10-11T00:00:00Z',legacySourceId:id,legacySourcePostId:42,legacySourceUrl:sourceUrl,legacyProjectionSha256:'sha256:'+'d'.repeat(64),catalogProjectionSha256:'sha256:'+'d'.repeat(64),catalogStatus:'published',catalogSourcePostId:42,catalogSourceUrl:sourceUrl,currentVersion:version};
const display:PublicRichBodyValue={document:{type:'doc',content:[{type:'paragraph',attrs:{textAlign:null},content:[{type:'text',text:'안전하게 구조했습니다.'}]}]},omittedMedia:0,omittedLinks:0};
const grant:LegacyCmsPublicationAuthority={actorId:'actor-17',identityVersion:'sha256:'+'c'.repeat(64),edit:true,publish:true};
const tx={lockLegacyDraft:vi.fn(async(_id:string,_resource:string)=>draft),readPublication:vi.fn(async(_id:string):Promise<OwnedPublicSnapshot|null>=>null),transactionTime:vi.fn(async()=> '2026-10-11T03:00:00Z'),insertPublication:vi.fn(async(_snapshot:OwnedPublicSnapshot)=>true)};
const repository={transaction:vi.fn(async<T>(callback:(value:typeof tx)=>Promise<T>):Promise<T>=>callback(tx))};
const authority={authorize:vi.fn(async(_token:string,_resource:string,_id:string):Promise<LegacyCmsPublicationAuthority|null>=>grant)};
const renderer={render:vi.fn(async(_body:string)=>display)};
function service(){return new LegacyCmsPublicationService({repository:repository as never,authority,renderer});}

beforeEach(()=>{vi.clearAllMocks();tx.lockLegacyDraft.mockResolvedValue(draft);tx.readPublication.mockResolvedValue(null);tx.insertPublication.mockResolvedValue(true);authority.authorize.mockResolvedValue(grant);});

describe('LegacyCmsPublicationService',()=>{
 it('publishes the edited imported UUID only with a live session and explicit edit plus publish grants',async()=>{
  const result=await service().publish(token,{resource:'stories.rescue',id,version});
  expect(result).toEqual({contentId:id,version:expect.stringMatching(/^sha256:[a-f0-9]{64}$/),status:'published'});
  expect(authority.authorize).toHaveBeenCalledTimes(3);
  expect(authority.authorize).toHaveBeenNthCalledWith(1,token,'stories.rescue',id);
  expect(tx.lockLegacyDraft).toHaveBeenCalledWith(id,'stories.rescue');
  expect(renderer.render).toHaveBeenCalledWith(draft.body);
  expect(tx.insertPublication.mock.calls[0]![0]).toMatchObject({contentId:id,resource:'stories.rescue',title:'구조 기록',summary:'안전하게 구조했습니다.',document:display.document,status:'published'});
 });
 it('fails closed without either explicit grant and when the session identity changes',async()=>{
  authority.authorize.mockResolvedValueOnce({...grant,publish:false});
  await expect(service().publish(token,{resource:'stories.rescue',id,version})).rejects.toMatchObject({code:'FORBIDDEN'});
  expect(repository.transaction).not.toHaveBeenCalled();
  authority.authorize.mockResolvedValueOnce({...grant,edit:false});
  await expect(service().publish(token,{resource:'stories.rescue',id,version})).rejects.toMatchObject({code:'FORBIDDEN'});
  authority.authorize.mockResolvedValueOnce(grant).mockResolvedValueOnce({...grant,identityVersion:'sha256:'+'e'.repeat(64)});
  await expect(service().publish(token,{resource:'stories.rescue',id,version})).rejects.toMatchObject({code:'FORBIDDEN'});
  expect(tx.insertPublication).not.toHaveBeenCalled();
 });
 it('preserves the legacy UUID/resource and refuses mismatched drafts, stale versions, media omissions, or existing publications',async()=>{
  tx.lockLegacyDraft.mockResolvedValueOnce({...draft,legacySourceId:'0f89a8fd-8e70-4604-9934-5f4ec53c36a8'});
  await expect(service().publish(token,{resource:'stories.rescue',id,version})).rejects.toMatchObject({code:'SOURCE_UNAVAILABLE'});
  await expect(service().publish(token,{resource:'stories.rescue',id,version:'sha256:'+'b'.repeat(64)})).rejects.toMatchObject({code:'CONFLICT'});
  renderer.render.mockResolvedValueOnce({...display,omittedMedia:1});
  await expect(service().publish(token,{resource:'stories.rescue',id,version})).rejects.toMatchObject({code:'SOURCE_UNAVAILABLE'});
  expect(tx.insertPublication).not.toHaveBeenCalled();
 });
 it('rejects malformed identifiers and never overwrites an existing snapshot',async()=>{
  await expect(service().publish(token,{resource:'stories.rescue',id:'wp:42',version:4})).rejects.toMatchObject({code:'INVALID_REQUEST'});
  tx.readPublication.mockResolvedValueOnce({} as OwnedPublicSnapshot);
  await expect(service().publish(token,{resource:'stories.rescue',id,version})).rejects.toMatchObject({code:'CONFLICT'});
  expect(tx.insertPublication).not.toHaveBeenCalled();
 });
});
