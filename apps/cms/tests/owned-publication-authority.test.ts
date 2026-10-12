import {describe,expect,it,vi} from 'vitest';
import {CurrentSessionOwnedPublicationAuthority} from '@/application/owned-cms-publication-authority';
import {OwnedCmsPublicationService} from '@/application/owned-cms-publication-service';
import type {OwnedCmsAccessGrant} from '@/infrastructure/postgres-owned-cms-access-repository';
const token='a'.repeat(64),id='f2b0c801-5708-4e0d-a242-5ac30103f760',version='sha256:'+'c'.repeat(64);
const proof={actorId:'actor-17',sessionId:'acb0c801-5708-4e0d-a242-5ac30103f760',expiresAt:1900000000000,identityVersion:version};
const grant:OwnedCmsAccessGrant={actorId:proof.actorId,resource:'stories.rescue',view:true,fullRead:false,create:false,edit:true,delete:false,publish:true};
function fixture(value:unknown=grant){
 const sessions={resolve:vi.fn(async()=>proof)},access={resolve:vi.fn(async(_actor:string,_resource:string)=>value as OwnedCmsAccessGrant|null)};
 return {sessions,access,authority:new CurrentSessionOwnedPublicationAuthority(sessions,access)};
}
describe('CurrentSessionOwnedPublicationAuthority',()=>{
 it('returns only current actor/version after reading exact resource grants',async()=>{
  const f=fixture();await expect(f.authority.authorize(token,'publish','stories.rescue',id)).resolves.toEqual({actorId:proof.actorId,identityVersion:version});
  expect(f.sessions.resolve).toHaveBeenCalledWith(token);expect(f.access.resolve).toHaveBeenCalledWith(proof.actorId,'stories.rescue');
 });
 it.each(['view','edit','publish'] as const)('denies publish without independent %s',async bit=>{
  await expect(fixture({...grant,[bit]:false}).authority.authorize(token,'publish','stories.rescue',id)).resolves.toBeNull();
 });
 it('allows hiding without publish/create/delete/fullRead',async()=>{
  await expect(fixture({...grant,publish:false}).authority.authorize(token,'revoke','stories.rescue',id)).resolves.toEqual({actorId:proof.actorId,identityVersion:version});
 });
 it.each(['view','edit'] as const)('denies hiding without %s',async bit=>{
  await expect(fixture({...grant,[bit]:false}).authority.authorize(token,'revoke','stories.rescue',id)).resolves.toBeNull();
 });
 it.each([null,{}, {...grant,actorId:'other'}, {...grant,resource:'stories.press'}, {...grant,publish:'true'}, {...grant,edit:1}, {...grant,extra:true}, Object.assign(Object.create(grant),{})])('denies malformed/mismatched receipts %#',async value=>{
  await expect(fixture(value).authority.authorize(token,'publish','stories.rescue',id)).resolves.toBeNull();
 });
 it('never invokes access getters',async()=>{
  const getter=vi.fn(()=>true),value={...grant};Object.defineProperty(value,'edit',{get:getter,enumerable:true});
  await expect(fixture(value).authority.authorize(token,'publish','stories.rescue',id)).resolves.toBeNull();expect(getter).not.toHaveBeenCalled();
 });
 it('absent access adapter denies instead of restoring owner-only publication',async()=>{
  await expect(new CurrentSessionOwnedPublicationAuthority(fixture().sessions).authorize(token,'publish','stories.rescue',id)).resolves.toBeNull();
 });
 it.each([['wp:42','publish','stories.rescue',id],[token,'revoke','stories.rescue','wp:42'],[token,'delete','stories.rescue',id],[token,'publish','about',id]])('invalid arguments perform zero reads %#',async args=>{
  const f=fixture();await expect(f.authority.authorize(args[0]!,args[1] as 'publish',args[2] as 'stories.rescue',args[3]!)).resolves.toBeNull();expect(f.sessions.resolve).not.toHaveBeenCalled();expect(f.access.resolve).not.toHaveBeenCalled();
 });
 it('does not cache a grant',async()=>{
  const f=fixture();await f.authority.authorize(token,'publish','stories.rescue',id);f.access.resolve.mockResolvedValue({...grant,publish:false});
  await expect(f.authority.authorize(token,'publish','stories.rescue',id)).resolves.toBeNull();expect(f.access.resolve).toHaveBeenCalledTimes(2);
 });
});
function composed(){
 const f=fixture();let saved:unknown=null;
 const tx={lockDraft:vi.fn(async()=>({id,source:'next',status:'draft',resource:'stories.rescue',version:1,authorId:proof.actorId,title:'구조 소식',body:'<p>구조</p>',createdAt:'2026-10-10T00:00:00Z',updatedAt:'2026-10-10T00:00:00Z'})),readPublication:vi.fn(async()=>null),transactionTime:async()=> '2026-10-11T00:00:00Z',insertPublication:vi.fn(async(value:unknown)=>{saved=value;return true;}),revokePublication:vi.fn(async()=>true)};
 const repository={transaction:vi.fn(async<T>(callback:(transaction:typeof tx)=>Promise<T>)=>{const before=saved;try{return await callback(tx);}catch(error){saved=before;throw error;}})};
 const renderer={render:vi.fn(async()=>({document:{type:'doc' as const,content:[]},omittedMedia:0,omittedLinks:0}))};
 return {...f,tx,repository,renderer,saved:()=>saved,service:new OwnedCmsPublicationService({repository:repository as never,authority:f.authority,renderer})};
}
describe('Actual authority → publication transaction',()=>{
 it('owner without publish cannot start writes or render private body',async()=>{
  const f=composed();f.access.resolve.mockResolvedValue({...grant,publish:false});
  await expect(f.service.publish(token,{resource:'stories.rescue',id,version:1})).rejects.toMatchObject({code:'FORBIDDEN'});
  expect(f.repository.transaction).not.toHaveBeenCalled();expect(f.renderer.render).not.toHaveBeenCalled();expect(f.saved()).toBeNull();
 });
 it.each([2,3])('late revocation at check %i rolls back all changes',async check=>{
  const f=composed();let calls=0;f.access.resolve.mockImplementation(async()=>++calls===check?{...grant,publish:false}:grant);
  await expect(f.service.publish(token,{resource:'stories.rescue',id,version:1})).rejects.toMatchObject({code:'FORBIDDEN'});expect(f.saved()).toBeNull();
  expect(f.tx.insertPublication).toHaveBeenCalledTimes(check===3?1:0);
 });
 it('publishes after three current grant reads',async()=>{
  const f=composed();await expect(f.service.publish(token,{resource:'stories.rescue',id,version:1})).resolves.toEqual({contentId:id,status:'published',version:expect.stringMatching(/^sha256:[a-f0-9]{64}$/)});
  expect(f.access.resolve).toHaveBeenCalledTimes(3);expect(f.saved()).not.toBeNull();
 });
 it('late withdrawal of edit prevents hiding even with a publish grant',async()=>{
  const f=composed();f.tx.readPublication.mockResolvedValue({contentId:id,resource:'stories.rescue',version,status:'published'} as never);
  f.access.resolve.mockResolvedValueOnce(grant).mockResolvedValueOnce({...grant,edit:false});
  await expect(f.service.revoke(token,{resource:'stories.rescue',id,version:1})).rejects.toMatchObject({code:'FORBIDDEN'});
  expect(f.tx.revokePublication).not.toHaveBeenCalled();
 });
 it('owning another resource never changes the service owner fence',async()=>{
  const f=composed();f.tx.lockDraft.mockResolvedValue({...await f.tx.lockDraft(),authorId:'someone-else'});
  await expect(f.service.publish(token,{resource:'stories.rescue',id,version:1})).rejects.toMatchObject({code:'FORBIDDEN'});expect(f.saved()).toBeNull();
 });
 it('masks failed access reads and performs no writes',async()=>{
  const f=composed();f.access.resolve.mockRejectedValue(new Error('private query/password'));
  await expect(f.service.publish(token,{resource:'stories.rescue',id,version:1})).rejects.toMatchObject({code:'SOURCE_UNAVAILABLE',message:'CMS publication operation failed'});expect(f.repository.transaction).not.toHaveBeenCalled();
 });
});

const runtimeDb=vi.hoisted(()=>({access:{resolve:vi.fn()},sessions:{read:vi.fn()},identities:{read:vi.fn()},publications:{transaction:vi.fn()}}));
const runtimeSessions=vi.hoisted(()=>({resolve:vi.fn()}));
vi.mock('@/server/cms-postgres-runtime',()=>({cmsPostgresRuntime:()=>runtimeDb}));
vi.mock('@/application/cms-session-resolver',async importOriginal=>({...await importOriginal<Record<string,unknown>>(),OwnedCmsSessionResolver:class{resolve=runtimeSessions.resolve;}}));
import {ownedCmsPublicationRuntime} from '@/server/owned-cms-publication-runtime';
import {PostgresOwnedCmsAccessRepository} from '@/infrastructure/postgres-owned-cms-access-repository';
describe('Publication runtime current access wiring',()=>{
 it.each(['publish','revoke'] as const)('passes db.access and denies %s before any repository write',async operation=>{
  runtimeSessions.resolve.mockResolvedValue(proof);runtimeDb.access.resolve.mockResolvedValue({...grant,edit:false});runtimeDb.publications.transaction.mockClear();
  await expect(ownedCmsPublicationRuntime[operation](token,{resource:'stories.rescue',id,version:1})).rejects.toMatchObject({code:'FORBIDDEN'});
  expect(runtimeDb.access.resolve).toHaveBeenCalledWith(proof.actorId,'stories.rescue');expect(runtimeDb.publications.transaction).not.toHaveBeenCalled();
 });
 it('reads the actual migrated v1 policy, preserving explicit publish denial over capabilities',async()=>{
  const query=vi.fn(async()=>({rows:[{actor_id:proof.actorId,identity_version:version,disabled:false,capabilities:{read:true,edit_weact_contents:true,publish_weact_contents:true},cms_policy:{version:1,resources:{'stories.rescue':{view:true,edit:true,publish:false}}}}],rowCount:1}));
  const access=new PostgresOwnedCmsAccessRepository({query}),authority=new CurrentSessionOwnedPublicationAuthority(fixture().sessions,access);
  await expect(authority.authorize(token,'publish','stories.rescue',id)).resolves.toBeNull();
  await expect(authority.authorize(token,'revoke','stories.rescue',id)).resolves.toEqual({actorId:proof.actorId,identityVersion:version});expect(query).toHaveBeenCalledTimes(2);
 });
 it('missing resource policy cannot gain rights from ownership or a different resource',async()=>{
  const access=new PostgresOwnedCmsAccessRepository({query:async()=>({rows:[{actor_id:proof.actorId,identity_version:version,disabled:false,capabilities:{read:true,publish_weact_contents:true},cms_policy:{version:1,resources:{'stories.press':{view:true,edit:true,publish:true}}}}],rowCount:1})});
  await expect(new CurrentSessionOwnedPublicationAuthority(fixture().sessions,access).authorize(token,'publish','stories.rescue',id)).resolves.toBeNull();
 });
});
