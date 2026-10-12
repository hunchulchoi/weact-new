import {describe,expect,it,vi} from 'vitest';
import {OwnedCmsDraftAuthority} from '../src/application/owned-cms-draft-authority';

const actorId='staff:author',version='sha256:'+'a'.repeat(64),resource='stories.rescue' as const,id='123e4567-e89b-42d3-a456-426614174000';
const proof={actorId,identityVersion:version},authorityProof={actorId,version};
function setup(grant:Record<string,unknown>|null={actorId,resource,view:true,fullRead:true,create:true,edit:true,delete:false,publish:false}){
 const sessions={resolve:vi.fn(async()=>proof)},access={resolve:vi.fn(async()=>grant)};
 return {authority:new OwnedCmsDraftAuthority({sessions,access}),sessions,access};
}

describe('OwnedCmsDraftAuthority',()=>{
 it('requires a fresh session and explicit create grant',async()=>{
  const {authority,sessions,access}=setup();
  await expect(authority.authorize('create',resource,null)).resolves.toEqual(authorityProof);
  expect(sessions.resolve).toHaveBeenCalledTimes(1);
  expect(access.resolve).toHaveBeenCalledWith(actorId,resource);
 });
 it.each([
  ['create',null,'create'],['update',id,'edit'],['read',id,'fullRead'],
 ] as const)('maps %s to its explicit resource grant',async(operation,id,permission)=>{
  const grant={actorId,resource,view:true,fullRead:false,create:false,edit:false,delete:false,publish:false,[permission]:true};
  const {authority}=setup(grant);
  await expect(authority.authorize(operation,resource,id)).resolves.toEqual(authorityProof);
 });
 it.each(['edit','create'] as const)('allows draft read when the actor has %s without private fullRead',async(permission)=>{
  const grant={actorId,resource,view:true,fullRead:false,create:false,edit:false,delete:false,publish:false,[permission]:true};
  const {authority}=setup(grant);
  await expect(authority.authorize('read',resource,id)).resolves.toEqual(authorityProof);
 });
 it('denies draft read when the actor only has bare view',async()=>{
  const {authority}=setup({actorId,resource,view:true,fullRead:false,create:false,edit:false,delete:false,publish:false});
  await expect(authority.authorize('read',resource,id)).resolves.toBeNull();
 });
 it.each([
  null,
  {actorId,resource,view:true,fullRead:true,create:false,edit:false,delete:false,publish:false},
  {actorId:'someone-else',resource,view:true,fullRead:true,create:true,edit:true,delete:false,publish:false},
  {actorId,resource:'stories.press',view:true,fullRead:true,create:true,edit:true,delete:false,publish:false},
  {actorId,resource,view:true,fullRead:'yes',create:true,edit:true,delete:false,publish:false},
 ])('denies missing or malformed grant %j',async grant=>{
  const {authority}=setup(grant);
  await expect(authority.authorize('create',resource,null)).resolves.toBeNull();
 });
 it('does not turn storage or session failures into grants',async()=>{
  const {authority,sessions,access}=setup();sessions.resolve.mockRejectedValueOnce(new Error('session unavailable'));
  await expect(authority.authorize('create',resource,null)).rejects.toThrow('session unavailable');
  sessions.resolve.mockResolvedValue(proof);access.resolve.mockRejectedValueOnce(new Error('policy unavailable'));
  await expect(authority.authorize('create',resource,null)).rejects.toThrow('policy unavailable');
 });
 it('rejects object IDs for create and missing object IDs for read/update',async()=>{
  const {authority}=setup();
  await expect(authority.authorize('create',resource,id)).resolves.toBeNull();
  await expect(authority.authorize('update',resource,null)).resolves.toBeNull();
  await expect(authority.authorize('read',resource,null)).resolves.toBeNull();
 });
});
