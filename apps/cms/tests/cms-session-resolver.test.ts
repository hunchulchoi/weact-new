// @vitest-environment node
import {beforeEach,describe,expect,it,vi,type Mock} from 'vitest';
import {OwnedCmsSessionResolver,CmsSessionError} from '@/application/cms-session-resolver';
import type {OwnedSessionRecord,OwnedIdentityRecord,OwnedSessionRepository,OwnedIdentityRepository} from '@/contracts/owned-cms-session';
const token='ab'.repeat(32),sessionId='11111111-1111-4111-8111-111111111111',identityVersion='sha256:'+'a'.repeat(64),now=1791676800000;
const tokenDigest='sha256:271a413bd339c5709fdceaec41f14f11e9fbfb5042d72d331c65f32b284cd09a';
const stored=():OwnedSessionRecord=>({source:'next',tokenDigest,sessionId,actorId:'account-opaque-1',identityVersion,issuedAt:now-1000,expiresAt:now+1000,revokedAt:null});
const identity=():OwnedIdentityRecord=>({actorId:'account-opaque-1',identityVersion,disabled:false});
let read:Mock<OwnedSessionRepository['read']>,readIdentity:Mock<OwnedIdentityRepository['read']>,clock:Mock<()=>number>,resolver:OwnedCmsSessionResolver;
beforeEach(()=>{read=vi.fn(async()=>stored());readIdentity=vi.fn(async()=>identity());clock=vi.fn(()=>now);resolver=new OwnedCmsSessionResolver({sessions:{read},identities:{read:readIdentity},now:clock});});
describe('WP-independent current session resolution',()=>{
 it('hashes a new opaque credential, checks both current rows twice, returns a minimal private proof',async()=>{
  const result=await resolver.resolve(token);expect(result).toEqual({actorId:'account-opaque-1',sessionId,expiresAt:now+1000,identityVersion});expect(read.mock.calls).toEqual([[tokenDigest],[tokenDigest]]);expect(readIdentity.mock.calls).toEqual([['account-opaque-1'],['account-opaque-1']]);expect(JSON.stringify(result)).not.toContain(token);expect(Object.keys(result)).not.toContain('tokenDigest');
 });
 it.each([null,undefined,'',token.toUpperCase(),token+' ',token+'\n','a'.repeat(63),'a'.repeat(65),'wordpress_logged_in_ab=value','https://example/token',{token},123])('rejects malformed credentials before repository access %j',async input=>{
  await expect(resolver.resolve(input)).rejects.toMatchObject({code:'AUTH_REQUIRED',status:401});expect(read).not.toHaveBeenCalled();expect(readIdentity).not.toHaveBeenCalled();
 });
 it('does not use a successful resolution as a permanent grant or request cache',async()=>{
  await resolver.resolve(token);read.mockResolvedValue(null);await expect(resolver.resolve(token)).rejects.toMatchObject({status:401});expect(read).toHaveBeenCalledTimes(3);
 });
 it('refuses unknown sessions or deleted principals',async()=>{
  read.mockResolvedValue(null);await expect(resolver.resolve(token)).rejects.toMatchObject({status:401});expect(readIdentity).not.toHaveBeenCalled();read.mockResolvedValue(stored());readIdentity.mockResolvedValue(null);await expect(resolver.resolve(token)).rejects.toMatchObject({status:401});
 });
 it.each([{expiresAt:now},{issuedAt:now+1,expiresAt:now+1000},{revokedAt:now-500}])('refuses expired, future or revoked sessions %j',async patch=>{
  read.mockResolvedValue({...stored(),...patch});await expect(resolver.resolve(token)).rejects.toMatchObject({status:401});expect(readIdentity).not.toHaveBeenCalled();
 });
 it('refuses disabled principals and changed security frames without inferring a role',async()=>{
  readIdentity.mockResolvedValue({...identity(),disabled:true});await expect(resolver.resolve(token)).rejects.toMatchObject({status:401});readIdentity.mockResolvedValue({...identity(),identityVersion:'sha256:'+'b'.repeat(64)});await expect(resolver.resolve(token)).rejects.toMatchObject({status:401});
 });
 it.each([{source:'wordpress'},{tokenDigest:'sha256:'+'b'.repeat(64)},{sessionId:'wp:12'},{actorId:''},{identityVersion:'native:1'},{expiresAt:'2030'},{revokedAt:false},{issuedAt:now+1000,expiresAt:now+500},{cookie:token}])('fails closed on malformed/legacy session rows %j',async patch=>{
  read.mockResolvedValue({...stored(),...patch} as unknown as OwnedSessionRecord);const error=await resolver.resolve(token).catch(error=>error);expect(error).toBeInstanceOf(CmsSessionError);expect(error).toMatchObject({status:503,code:'SOURCE_UNAVAILABLE'});expect(error.message).not.toContain(token);
 });
 it.each([{disabled:'0'},{disabled:null},{actorId:'other'},{passwordHash:'PRIVATE'},{identityVersion:'1'}])('fails closed on mismatched or malformed identity rows %j',async patch=>{
  readIdentity.mockResolvedValue({...identity(),...patch} as unknown as OwnedIdentityRecord);await expect(resolver.resolve(token)).rejects.toMatchObject({status:503});
 });
 it.each(['session','identity'])('hides unexpected %s repository exceptions',async port=>{
  (port==='session'?read:readIdentity).mockRejectedValue(new Error('PASSWORD/DSN/raw query'));const error=await resolver.resolve(token).catch(error=>error);expect(error).toMatchObject({status:503});expect(error.message).not.toMatch(/PASSWORD|DSN|query/);
 });
 it.each([{revokedAt:now},{expiresAt:now+2000},{actorId:'other'},{sessionId:'22222222-2222-4222-8222-222222222222'},{identityVersion:'sha256:'+'b'.repeat(64)}])('discards a session that changes while resolving %j',async patch=>{
  read.mockResolvedValueOnce(stored()).mockResolvedValueOnce({...stored(),...patch});await expect(resolver.resolve(token)).rejects.toMatchObject({status:401});
 });
 it.each([{disabled:true},{identityVersion:'sha256:'+'b'.repeat(64)}])('discards a principal revoked during the second read %j',async patch=>{
  readIdentity.mockResolvedValueOnce(identity()).mockResolvedValueOnce({...identity(),...patch});await expect(resolver.resolve(token)).rejects.toMatchObject({status:401});
 });
 it('checks expiration again after both fresh row reads',async()=>{
  readIdentity.mockImplementation(async()=>{if(readIdentity.mock.calls.length===2)clock.mockReturnValue(now+1000);return identity();});await expect(resolver.resolve(token)).rejects.toMatchObject({status:401});
 });
 it('rejects a missing current row instead of using the initial private frame',async()=>{
  read.mockResolvedValueOnce(stored()).mockResolvedValueOnce(null);await expect(resolver.resolve(token)).rejects.toMatchObject({status:401});
 });
 it('never passes raw credentials to either port and copies the returned proof',async()=>{
  const result=await resolver.resolve(token);result.actorId='caller change';expect(JSON.stringify(read.mock.calls)).not.toContain(token);expect(JSON.stringify(readIdentity.mock.calls)).not.toContain(token);expect((await resolver.resolve(token)).actorId).toBe(identity().actorId);
 });

 it.each([[],{...stored(),source:undefined},{...stored(),issuedAt:-1},{...stored(),expiresAt:Number.MAX_SAFE_INTEGER+1},{...stored(),actorId:'bad\nidentity'},{...stored(),identityVersion:identityVersion.toUpperCase()}])('rejects ambiguous/current malformed repository data %j',async row=>{
  read.mockResolvedValue(row as unknown as OwnedSessionRecord);await expect(resolver.resolve(token)).rejects.toMatchObject({status:503});
 });
 it('copies fresh rows before subsequent port callbacks can mutate prior frames',async()=>{
  const row=stored(),user=identity();read.mockResolvedValue(row);readIdentity.mockImplementation(async()=>{if(readIdentity.mock.calls.length===1)row.expiresAt=now+2000;return user;});await expect(resolver.resolve(token)).rejects.toMatchObject({status:401});
 });
 it('refuses principal deletion after a previously valid read',async()=>{
  readIdentity.mockResolvedValueOnce(identity()).mockResolvedValueOnce(null);await expect(resolver.resolve(token)).rejects.toMatchObject({status:401});
 });
 it('never includes identity/source causes or private fields in fixed failures',async()=>{
  read.mockRejectedValue(new Error(token+' PASSWORD_CANARY'));const failure=await resolver.resolve(token).catch(error=>error);expect(failure.message).toBe('CMS session could not be verified');expect(Object.keys(failure)).not.toContain('cause');
 });
 it.each([-1,NaN,Infinity,1.5,'now'])('fails closed on a malformed trusted clock %j',async value=>{
  clock.mockReturnValue(value as number);await expect(resolver.resolve(token)).rejects.toMatchObject({status:503});
 });
});
