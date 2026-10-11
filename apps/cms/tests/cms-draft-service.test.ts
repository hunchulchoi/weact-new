// @vitest-environment node
import {beforeEach,describe,expect,it,vi,type Mock} from 'vitest';
import {OwnedCmsDraftService,CmsDraftServiceError} from '@/application/cms-draft-service';
import type {OwnedCmsDraft,DraftAuthority,DraftAuthorityPort,DraftTransaction,DraftRevision,DraftMutationReceipt} from '@/contracts/owned-cms-draft';
const id='11111111-1111-4111-8111-111111111111',mutationId='22222222-2222-4222-8222-222222222222',nextMutation='33333333-3333-4333-8333-333333333333';
const frame:DraftAuthority={actorId:'actor-1',version:'sha256:'+'a'.repeat(64)};
const input=()=>({mutationId,resource:'stories.rescue' as const,title:'새 초안',body:'<p>원문 그대로</p>'});
const key=(actorId:string,mutationId:string)=>actorId===frame.actorId?mutationId:actorId+':'+mutationId;
const at='2026-10-11T00:00:00Z';
class Repository{
 drafts=new Map<string,OwnedCmsDraft>();revisions=new Map<string,DraftRevision>();receipts=new Map<string,DraftMutationReceipt>();
 transactions=0;commits=0;writes=0;reads=0;fail:string|null=null;rejectCAS=false;omitWrite:string|null=null;beforeCommit:(()=>void)|null=null;
 async transaction<T>(callback:(tx:DraftTransaction)=>Promise<T>):Promise<T>{
  this.transactions++;const drafts=structuredClone(this.drafts),revisions=structuredClone(this.revisions),receipts=structuredClone(this.receipts);
  const step=(name:string)=>{if(this.fail===name)throw new Error('PRIVATE sql credential');};
  const tx:DraftTransaction={
   read:async key=>{this.reads++;return structuredClone(drafts.get(key)??null);},readRevision:async(actor,id)=>structuredClone(revisions.get(key(actor,id))??null),readMutation:async(actor,id)=>structuredClone(receipts.get(key(actor,id))??null),
   insert:async draft=>{step('insert');if(drafts.has(draft.id))return false;this.writes++;drafts.set(draft.id,structuredClone(draft));return true;},
   compareAndSet:async(version,draft)=>{step('cas');if(this.rejectCAS)return false;if(drafts.get(draft.id)?.version!==version)return false;this.writes++;drafts.set(draft.id,structuredClone(draft));return true;},
   appendRevision:async row=>{step('revision');if(this.omitWrite==='revision')return;if(revisions.has(key(row.actorId,row.mutationId)))throw new Error('duplicate');this.writes++;revisions.set(key(row.actorId,row.mutationId),structuredClone(row));},
   recordMutation:async row=>{step('receipt');if(this.omitWrite==='receipt')return;if(receipts.has(key(row.actorId,row.mutationId)))throw new Error('duplicate');this.writes++;receipts.set(key(row.actorId,row.mutationId),structuredClone(row));},
  };
  const value=await callback(tx);this.beforeCommit?.();step('commit');this.drafts=drafts;this.revisions=revisions;this.receipts=receipts;this.commits++;return value;
 }
}
let newId:Mock<()=>string>,repository:Repository,authorize:Mock<DraftAuthorityPort['authorize']>,service:OwnedCmsDraftService;
beforeEach(()=>{repository=new Repository();newId=vi.fn(()=>id);authorize=vi.fn(async()=>structuredClone(frame));service=new OwnedCmsDraftService({repository,authority:{authorize},newId,now:()=>at});});
describe('WP-independent owned draft application transaction',()=>{
 it('creates a UUID draft, original private body, revision and receipt in one commit',async()=>{
  const result=await service.create(input());expect(result.replayed).toBe(false);expect(result.draft).toMatchObject({id,source:'next',status:'draft',version:1,authorId:frame.actorId,body:input().body});
  expect(newId).toHaveBeenCalledTimes(1);expect(repository.commits).toBe(1);expect(repository.revisions.get(mutationId)).toMatchObject({draftId:id,version:1,before:null,after:result.draft});expect(repository.receipts.size).toBe(1);
 });
 it('authorizes exact resource and UUID before, inside and after a read-only transaction',async()=>{
  await service.create(input());const stored=structuredClone(repository.drafts.get(id)!);const writes=repository.writes,reads=repository.reads;
  const result=await service.read({resource:stored.resource,id});
  expect(result).toEqual(stored);expect(authorize.mock.calls.slice(-4)).toEqual([
   ['read',stored.resource,id],['read',stored.resource,id],['read',stored.resource,id],['read',stored.resource,id],
  ]);expect(repository.transactions).toBe(2);expect(repository.commits).toBe(2);expect(repository.reads-reads).toBe(1);expect(repository.writes).toBe(writes);
 });
 it('returns null for an authorized absent row without exposing or writing anything',async()=>{
  const result=await service.read({resource:'stories.rescue',id});expect(result).toBeNull();expect(authorize).toHaveBeenCalledTimes(4);
  expect(repository.transactions).toBe(1);expect(repository.reads).toBe(1);expect(repository.writes).toBe(0);expect(repository.commits).toBe(1);
 });
 it('returns null when the stored UUID belongs to a different resource',async()=>{
  const row={id,source:'next' as const,status:'draft' as const,resource:'stories.press' as const,version:1,authorId:frame.actorId,title:'private press',body:'secret',createdAt:at,updatedAt:at};repository.drafts.set(id,row);
  expect(await service.read({resource:'stories.rescue',id})).toBeNull();expect(repository.reads).toBe(1);expect(repository.writes).toBe(0);
 });
 it('does not reveal or mutate another actor\'s draft when its UUID is known',async()=>{
  const created=await service.create(input()),writes=repository.writes;authorize.mockResolvedValue({...frame,actorId:'actor-2'});
  expect(await service.read({resource:'stories.rescue',id})).toBeNull();
  await expect(service.update({...input(),id,mutationId:nextMutation,version:created.draft.version,title:'탈취'})).rejects.toMatchObject({code:'FORBIDDEN'});
  expect(repository.drafts.get(id)).toEqual(created.draft);expect(repository.writes).toBe(writes);
 });
 it('rejects malformed read input before authority and repository access',async()=>{
  for(const bad of [null,{resource:'stories.rescue',id:'wp:1'},{resource:'about',id},{resource:'stories.rescue',id,mutationId},{resource:'stories.rescue'}])
   await expect(service.read(bad)).rejects.toMatchObject({code:'INVALID_REQUEST'});
  expect(authorize).not.toHaveBeenCalled();expect(repository.transactions).toBe(0);expect(repository.reads).toBe(0);
 });
 it('rejects read authority before opening a transaction',async()=>{
  authorize.mockResolvedValue(null);await expect(service.read({resource:'stories.rescue',id})).rejects.toMatchObject({code:'FORBIDDEN'});
  expect(authorize).toHaveBeenCalledTimes(1);expect(authorize).toHaveBeenCalledWith('read','stories.rescue',id);expect(repository.transactions).toBe(0);
 });
 it.each([2,3,4])('suppresses private read output if actor/session authority changes at check %i',async check=>{
  await service.create(input());const reads=repository.reads;authorize.mockReset();authorize.mockResolvedValueOnce(frame);
  for(let n=2;n<check;n++)authorize.mockResolvedValueOnce(structuredClone(frame));
  authorize.mockResolvedValueOnce(check===4?null:check===2?{...frame,actorId:'actor-2'}:{...frame,version:'sha256:'+'b'.repeat(64)});
  await expect(service.read({resource:'stories.rescue',id})).rejects.toMatchObject({code:'FORBIDDEN'});
  expect(authorize).toHaveBeenCalledTimes(check);expect(repository.reads-reads).toBe(check>=3?1:0);expect(repository.writes).toBe(3);
 });
 it('rejects a legacy or malformed stored row instead of returning it as an owned private draft',async()=>{
  repository.drafts.set(id,{id,source:'wordpress',status:'draft',resource:'stories.rescue',version:1,authorId:frame.actorId,title:'legacy',body:'private',createdAt:at,updatedAt:at} as unknown as OwnedCmsDraft);
  await expect(service.read({resource:'stories.rescue',id})).rejects.toMatchObject({code:'SOURCE_UNAVAILABLE'});expect(repository.writes).toBe(0);
 });
 it('atomically updates current version and preserves ownership and original creation time',async()=>{
  const first=await service.create(input());const saved=await service.update({...input(),id,mutationId:nextMutation,version:1,title:'수정',body:'새 원문'});
  expect(saved.draft).toMatchObject({id,version:2,createdAt:at,resource:input().resource,authorId:frame.actorId,title:'수정',body:'새 원문'});expect(repository.revisions.get(nextMutation)?.before).toEqual(first.draft);expect(repository.commits).toBe(2);
 });
 it.each(['create','update'] as const)('rejects %s authority before opening a transaction',async operation=>{
  authorize.mockResolvedValue(null);await expect(service[operation](operation==='create'?input():{...input(),id,version:1})).rejects.toMatchObject({code:'FORBIDDEN'});expect(repository.transactions).toBe(0);
 });
 it('rejects a stale version without changing any durable state',async()=>{
  await service.create(input());const before=structuredClone(repository.drafts);await expect(service.update({...input(),id,mutationId:nextMutation,version:2})).rejects.toMatchObject({code:'CONFLICT',status:409});expect(repository.drafts).toEqual(before);expect(repository.commits).toBe(1);
 });
 it.each(['create','update'] as const)('identical %s retry returns current receipt with zero writes',async operation=>{
  if(operation==='update')await service.create(input());const command=operation==='create'?input():{...input(),id,mutationId:nextMutation,version:1,title:'수정'};const first=await service[operation](command);const writes=repository.writes;
  const retry=await service[operation](command);expect(retry).toEqual({...first,replayed:true});expect(repository.writes).toBe(writes);expect(newId).toHaveBeenCalledTimes(1);expect(repository.revisions.size).toBe(operation==='create'?1:2);
 });
 it('does not use an old successful receipt to overwrite a newer version',async()=>{
  await service.create(input());await service.update({...input(),id,mutationId:nextMutation,version:1});await expect(service.create(input())).rejects.toMatchObject({code:'CONFLICT'});expect(repository.drafts.get(id)?.version).toBe(2);
 });
 it('rejects mutation identity reused with changed input or actor',async()=>{
  await service.create(input());await expect(service.create({...input(),title:'다른 요청'})).rejects.toMatchObject({code:'CONFLICT'});authorize.mockResolvedValue({...frame,actorId:'actor-2'});await expect(service.create(input())).rejects.toMatchObject({code:'FORBIDDEN'});
 });
 it.each(['insert','revision','receipt','commit'])('failure at %s rolls back the draft, revision and receipt together',async phase=>{
  repository.fail=phase;const error=await service.create(input()).catch(error=>error);expect(error).toBeInstanceOf(CmsDraftServiceError);expect(error).toMatchObject({code:'SOURCE_UNAVAILABLE',status:503});expect(error.message).not.toMatch(/PRIVATE|credential/);expect(repository.drafts.size+repository.revisions.size+repository.receipts.size).toBe(0);expect(repository.commits).toBe(0);
 });
 it('CAS failure and update revision failure preserve the entire prior generation',async()=>{
  await service.create(input());const before=structuredClone([repository.drafts,repository.revisions,repository.receipts]);repository.fail='revision';await expect(service.update({...input(),id,mutationId:nextMutation,version:1})).rejects.toMatchObject({code:'SOURCE_UNAVAILABLE'});expect([repository.drafts,repository.revisions,repository.receipts]).toEqual(before);
 });
 it('rejects a client-supplied creation identity before all ports',async()=>{
  await expect(service.create({...input(),id})).rejects.toMatchObject({code:'INVALID_REQUEST'});expect(authorize).not.toHaveBeenCalled();expect(repository.transactions).toBe(0);expect(newId).not.toHaveBeenCalled();
 });
 it('refuses WP-owned legacy identities before any authority or repository access',async()=>{
  await expect(service.update({...input(),id:'wp:42',version:1})).rejects.toMatchObject({code:'INVALID_REQUEST'});expect(authorize).not.toHaveBeenCalled();expect(repository.transactions).toBe(0);
 });
 it('revocation or policy drift inside transaction rolls back all pending writes',async()=>{
  authorize.mockResolvedValueOnce(frame).mockResolvedValueOnce(frame).mockResolvedValueOnce(null);await expect(service.create(input())).rejects.toMatchObject({code:'FORBIDDEN'});expect(repository.commits).toBe(0);expect(repository.drafts.size).toBe(0);
 });
 it('post-commit denial returns no draft and performs no compensating write',async()=>{
  repository.beforeCommit=()=>authorize.mockResolvedValue(null);await expect(service.create(input())).rejects.toMatchObject({code:'FORBIDDEN'});expect(repository.commits).toBe(1);expect(repository.drafts.size).toBe(1);expect(repository.writes).toBe(3);
 });
 it('stores fixed fingerprints instead of title/body or authority secrets in receipts',async()=>{
  const body='PRIVATE original body canary',title='PRIVATE title canary';await service.create({...input(),title,body});const saved=repository.receipts.get(mutationId)!;
  expect(Object.keys(saved)).toEqual(['mutationId','actorId','operation','resource','draftId','beforeVersion','afterVersion','requestHash','draftDigest']);expect(saved.requestHash).toMatch(/^sha256:[a-f0-9]{64}$/);expect(saved.draftDigest).toMatch(/^sha256:[a-f0-9]{64}$/);expect(JSON.stringify(saved)).not.toMatch(/PRIVATE|body|title|command/);expect(repository.revisions.get(mutationId)?.after.body).toBe(body);
  await expect(service.create({...input(),title,body:body+'changed'})).rejects.toMatchObject({code:'CONFLICT'});
 });
 it('copies input before awaiting authorization and isolates returned caller values',async()=>{
  const command=input();authorize.mockImplementation(async()=>{command.body='attacker';return frame;});const result=await service.create(command);expect(result.draft.body).toBe('<p>원문 그대로</p>');result.draft.title='caller change';expect(repository.drafts.get(id)?.title).toBe('새 초안');
 });

 it('scopes retries by authenticated actor, not globally by a client UUID',async()=>{
  await service.create(input());authorize.mockResolvedValue({...frame,actorId:'actor-2'});newId.mockReturnValue('44444444-4444-4444-8444-444444444444');
  const other=await service.create(input());expect(other.replayed).toBe(false);expect(other.draft.authorId).toBe('actor-2');expect(repository.receipts.size).toBe(2);
  const writes=repository.writes;expect((await service.create(input())).replayed).toBe(true);expect(repository.writes).toBe(writes);expect(newId).toHaveBeenCalledTimes(2);
 });
 it.each([{resource:'about'},{resource:'stories.unknown'},{mutationId:'AAAAAAAA-AAAA-4AAA-8AAA-AAAAAAAAAAAA'},{mutationId:'wp:1'},{title:' '},{title:'a'.repeat(301)},{title:'bad\nline'},{title:'\ud800'},{body:'\udc00'},{body:'bad\u0000body'},{actorId:'forged'},{intent:'publish'},{version:1}])('rejects unsupported or malformed creation input before all ports %j',async patch=>{
  await expect(service.create({...input(),...patch})).rejects.toMatchObject({code:'INVALID_REQUEST'});expect(authorize).not.toHaveBeenCalled();expect(repository.transactions).toBe(0);expect(newId).not.toHaveBeenCalled();
 });
 it.each([0,-1,1.5,Number.MAX_SAFE_INTEGER+1,'1',null,true])('rejects noncanonical update version %j before all ports',async version=>{
  await expect(service.update({...input(),id,version})).rejects.toMatchObject({code:'INVALID_REQUEST'});expect(authorize).not.toHaveBeenCalled();expect(repository.transactions).toBe(0);
 });
 it('guards UTF8 bytes without normalizing private title/body',async()=>{
  const body='가'.repeat(Math.floor(2097152/3)),title='😀'.repeat(300);const row=await service.create({...input(),title,body});expect(row.draft.title).toBe(title);expect(row.draft.body).toBe(body);
  await expect(service.create({...input(),mutationId:nextMutation,body:body+'가'})).rejects.toMatchObject({code:'INVALID_REQUEST'});
 });
 it.each(['wp:1','AAAAAAAA-AAAA-4AAA-8AAA-AAAAAAAAAAAA','11111111-1111-1111-8111-111111111111'])('refuses invalid trusted factory identity %s',async invalid=>{
  newId.mockReturnValue(invalid);await expect(service.create(input())).rejects.toMatchObject({code:'SOURCE_UNAVAILABLE'});expect(repository.commits).toBe(0);expect(repository.writes).toBe(0);
 });
 it('does not overwrite a colliding owned draft from the ID factory',async()=>{
  await service.create(input());await expect(service.create({...input(),mutationId:nextMutation})).rejects.toMatchObject({code:'CONFLICT'});expect(repository.commits).toBe(1);expect(repository.drafts.size).toBe(1);
 });
 it('keeps legacy source rows read-only even with a canonical UUID-shaped identity',async()=>{
  await service.create(input());const before=repository.drafts.get(id)!;repository.drafts.set(id,{...before,source:'wordpress'} as unknown as OwnedCmsDraft);const writes=repository.writes;
  await expect(service.update({...input(),id,mutationId:nextMutation,version:1})).rejects.toMatchObject({code:'SOURCE_UNAVAILABLE'});expect(repository.writes).toBe(writes);
 });
 it('does not infer elevated update authority from a valid session or matching resource',async()=>{
  await service.create(input());const saved=structuredClone(repository.drafts.get(id)!);authorize.mockResolvedValue({...frame,actorId:'actor-2'});
  await expect(service.update({...input(),id,version:1,mutationId:nextMutation})).rejects.toMatchObject({code:'FORBIDDEN'});
  expect(authorize).toHaveBeenLastCalledWith('update','stories.rescue',id);expect(repository.drafts.get(id)).toEqual(saved);expect(repository.revisions.has(key('actor-2',nextMutation))).toBe(false);
 });
 it('stops on authority version drift before committing',async()=>{
  authorize.mockResolvedValueOnce(frame).mockResolvedValueOnce({...frame,version:'sha256:'+'b'.repeat(64)});await expect(service.create(input())).rejects.toMatchObject({code:'FORBIDDEN'});expect(repository.commits).toBe(0);expect(repository.writes).toBe(0);
 });
 it('passes through a fixed authentication denial and hides all unknown port exceptions',async()=>{
  authorize.mockRejectedValueOnce(new CmsDraftServiceError('AUTH_REQUIRED'));await expect(service.create(input())).rejects.toMatchObject({status:401});
  authorize.mockRejectedValueOnce(new Error('PASSWORD raw secret'));const error=await service.create(input()).catch(error=>error);expect(error).toMatchObject({status:503});expect(error.message).not.toMatch(/PASSWORD|secret/);
 });
 it('checks current authority again for receipt retry before sending private body',async()=>{
  await service.create(input());const writes=repository.writes;authorize.mockResolvedValueOnce(frame).mockResolvedValueOnce(frame).mockResolvedValueOnce(null);
  await expect(service.create(input())).rejects.toMatchObject({code:'FORBIDDEN'});expect(repository.writes).toBe(writes);
 });
 it('rejects a missing or corrupted revision instead of trusting an old successful receipt',async()=>{
  await service.create(input());repository.revisions.delete(mutationId);await expect(service.create(input())).rejects.toMatchObject({status:503});expect(repository.commits).toBe(1);
 });

 it('requires an actual affected-row CAS and retains prior state when it loses a race',async()=>{
  await service.create(input());repository.rejectCAS=true;const writes=repository.writes;await expect(service.update({...input(),id,version:1,mutationId:nextMutation})).rejects.toMatchObject({code:'CONFLICT'});expect(repository.commits).toBe(1);expect(repository.writes).toBe(writes);expect(repository.drafts.get(id)?.version).toBe(1);
 });
 it.each(['revision','receipt'])('does not commit an adapter silently omitting %s',async field=>{
  repository.omitWrite=field;await expect(service.create(input())).rejects.toMatchObject({code:'SOURCE_UNAVAILABLE'});expect(repository.commits).toBe(0);expect(repository.drafts.size+repository.revisions.size+repository.receipts.size).toBe(0);
 });
 it('keeps same-version private body drift from replaying a receipt',async()=>{
  await service.create(input());repository.drafts.set(id,{...repository.drafts.get(id)!,body:'changed outside source'});const writes=repository.writes;await expect(service.create(input())).rejects.toMatchObject({code:'CONFLICT'});expect(repository.writes).toBe(writes);
 });
 it('fails closed on a malformed authority frame instead of granting by actor label',async()=>{
  authorize.mockResolvedValue({actorId:'actor-1',version:'bad'});await expect(service.create(input())).rejects.toMatchObject({code:'SOURCE_UNAVAILABLE'});expect(repository.transactions).toBe(0);
 });
 it('rejects category movement and unsupported source state without writing',async()=>{
  await service.create(input());const writes=repository.writes;await expect(service.update({...input(),id,version:1,mutationId:nextMutation,resource:'stories.press'})).rejects.toMatchObject({code:'CONFLICT'});expect(repository.writes).toBe(writes);
  repository.drafts.set(id,{...repository.drafts.get(id)!,status:'publish'} as unknown as OwnedCmsDraft);await expect(service.update({...input(),id,version:1,mutationId:nextMutation})).rejects.toMatchObject({code:'SOURCE_UNAVAILABLE'});expect(repository.writes).toBe(writes);
 });
 it('refuses version exhaustion without inventing a native CAS version',async()=>{
  await service.create(input());repository.drafts.set(id,{...repository.drafts.get(id)!,version:Number.MAX_SAFE_INTEGER});const writes=repository.writes;await expect(service.update({...input(),id,version:Number.MAX_SAFE_INTEGER,mutationId:nextMutation})).rejects.toMatchObject({code:'CONFLICT'});expect(repository.writes).toBe(writes);
 });
 it('does not automatically rerun an ambiguous commit, and explicit retry uses original receipt',async()=>{
  repository.beforeCommit=()=>{};const original=repository.transaction.bind(repository);let ambiguous=true;
  repository.transaction=async callback=>{const saved=await original(callback);if(ambiguous){ambiguous=false;throw new Error('uncertain COMMIT');}return saved;};
  await expect(service.create(input())).rejects.toMatchObject({code:'SOURCE_UNAVAILABLE'});expect(repository.transactions).toBe(1);expect(repository.commits).toBe(1);
  const writes=repository.writes;expect((await service.create(input())).replayed).toBe(true);expect(repository.writes).toBe(writes);expect(newId).toHaveBeenCalledTimes(1);
 });
});
