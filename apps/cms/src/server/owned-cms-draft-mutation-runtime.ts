import 'server-only';
import {OwnedCmsDraftService} from '../application/cms-draft-service';
import {OwnedCmsSessionResolver} from '../application/cms-session-resolver';
import {OwnedCmsDraftAuthority} from '../application/owned-cms-draft-authority';
import type {OwnedDraftMutationInput} from './owned-cms-draft-mutation-http';
import {cmsPostgresRuntime} from './cms-postgres-runtime';

/** Every read/write authority call resolves the current opaque session again. */
export const ownedCmsDraftMutationRuntime={
 async read(id:string,resource:import('../contracts/owned-cms-draft').OwnedDraftResource,token:string){
  const db=cmsPostgresRuntime(),sessions=new OwnedCmsSessionResolver({sessions:db.sessions,identities:db.identities});
  const authority=new OwnedCmsDraftAuthority({sessions:{resolve:()=>sessions.resolve(token)},access:db.access});
  const drafts=new OwnedCmsDraftService({authority,repository:db.drafts});
  return drafts.read({id,resource});
 },
 async mutate(operation:'create'|'update',id:string|null,input:OwnedDraftMutationInput,token:string){
  const db=cmsPostgresRuntime(),sessions=new OwnedCmsSessionResolver({sessions:db.sessions,identities:db.identities});
  const authority=new OwnedCmsDraftAuthority({sessions:{resolve:()=>sessions.resolve(token)},access:db.access});
  const drafts=new OwnedCmsDraftService({authority,repository:db.drafts});
  return operation==='create'?drafts.create(input):id&&input.version!==undefined?drafts.update({...input,id}):null;
 },
};
