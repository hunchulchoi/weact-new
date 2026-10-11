import 'server-only';
import {OwnedCmsDraftListService} from '../application/owned-cms-draft-list-service';
import {OwnedCmsSessionResolver} from '../application/cms-session-resolver';
import {cmsPostgresRuntime} from './cms-postgres-runtime';

/** Current-session actor and read-only metadata repository composition. */
export const ownedCmsDraftListRuntime={
 async list(token:string,limit:number){
  const db=cmsPostgresRuntime(),sessions=new OwnedCmsSessionResolver({sessions:db.sessions,identities:db.identities});
  const service=new OwnedCmsDraftListService({sessions,drafts:db.ownedDraftList});
  return service.list(token,limit);
 },
};
