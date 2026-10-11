import {describe,expect,it,vi} from 'vitest';
import {CurrentSessionLegacyCmsPublicationAuthority} from '@/application/legacy-cms-publication-authority';
import type {OwnedCmsAccessGrant} from '@/infrastructure/postgres-owned-cms-access-repository';

const token='a'.repeat(64),id='f2b0c801-5708-4e0d-a242-5ac30103f760',resource='stories.rescue';
const proof={actorId:'actor-17',sessionId:'acb0c801-5708-4e0d-a242-5ac30103f760',expiresAt:1900000000000,identityVersion:'sha256:'+'c'.repeat(64)};
describe('CurrentSessionLegacyCmsPublicationAuthority',()=>{
 it('requires the current session and both exact resource grants',async()=>{
  const resolveSession=vi.fn(async()=>proof),resolveAccess=vi.fn(async():Promise<OwnedCmsAccessGrant>=>({actorId:'actor-17',resource,view:true,fullRead:false,create:false,edit:true,delete:false,publish:true}));
  const authority=new CurrentSessionLegacyCmsPublicationAuthority({resolve:resolveSession},{resolve:resolveAccess});
  await expect(authority.authorize(token,resource,id)).resolves.toEqual({actorId:'actor-17',identityVersion:proof.identityVersion,edit:true,publish:true});
  expect(resolveSession).toHaveBeenCalledWith(token);expect(resolveAccess).toHaveBeenCalledWith('actor-17',resource);
 });
 it.each([
  {actorId:'actor-17',resource,view:true,fullRead:false,create:false,edit:true,delete:false,publish:false},
  {actorId:'actor-17',resource,view:true,fullRead:false,create:false,edit:false,delete:false,publish:true},
  {actorId:'other',resource,view:true,fullRead:false,create:false,edit:true,delete:false,publish:true},
 ])('denies missing or mismatched grant proofs',async grant=>{
  const resolveSession=vi.fn(async()=>proof),resolveAccess=vi.fn(async():Promise<OwnedCmsAccessGrant>=>grant as OwnedCmsAccessGrant);
  const authority=new CurrentSessionLegacyCmsPublicationAuthority({resolve:resolveSession},{resolve:resolveAccess});
  await expect(authority.authorize(token,resource,id)).resolves.toBeNull();
 });
 it('rejects malformed IDs before consulting either authority source',async()=>{
  const resolveSession=vi.fn(async()=>proof),resolveAccess=vi.fn(async()=>null);
  const authority=new CurrentSessionLegacyCmsPublicationAuthority({resolve:resolveSession},{resolve:resolveAccess});
  await expect(authority.authorize(token,resource,'legacy:'+id)).resolves.toBeNull();
  expect(resolveSession).not.toHaveBeenCalled();expect(resolveAccess).not.toHaveBeenCalled();
 });
});
