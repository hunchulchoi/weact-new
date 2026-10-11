import {describe,expect,it,vi} from 'vitest';
import {CurrentSessionOwnedPublicationAuthority} from '@/application/owned-cms-publication-authority';

const token='a'.repeat(64),id='f2b0c801-5708-4e0d-a242-5ac30103f760';
describe('CurrentSessionOwnedPublicationAuthority',()=>{
 it('resolves the current opaque session and returns only its actor/version proof',async()=>{
  const resolve=vi.fn(async()=>({actorId:'actor-17',sessionId:'acb0c801-5708-4e0d-a242-5ac30103f760',expiresAt:1900000000000,identityVersion:'sha256:'+'c'.repeat(64)}));
  const authority=new CurrentSessionOwnedPublicationAuthority({resolve});
  await expect(authority.authorize(token,'publish','stories.rescue',id)).resolves.toEqual({actorId:'actor-17',identityVersion:'sha256:'+'c'.repeat(64)});
  expect(resolve).toHaveBeenCalledWith(token);
 });
 it('rejects malformed session tokens and identities before touching the session resolver',async()=>{
  const resolve=vi.fn(async()=>({actorId:'actor-17',sessionId:'acb0c801-5708-4e0d-a242-5ac30103f760',expiresAt:1900000000000,identityVersion:'sha256:'+'c'.repeat(64)}));
  const authority=new CurrentSessionOwnedPublicationAuthority({resolve});
  await expect(authority.authorize('wp:42','publish','stories.rescue',id)).resolves.toBeNull();
  await expect(authority.authorize(token,'revoke','stories.rescue','wp:42')).resolves.toBeNull();
  expect(resolve).not.toHaveBeenCalled();
 });
});
