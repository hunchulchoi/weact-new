import 'server-only';
import {OwnedBoardLayoutService} from '../application/owned-board-layout-service';
import {OwnedCmsSessionResolver} from '../application/cms-session-resolver';
import {cmsPostgresRuntime} from './cms-postgres-runtime';
function service(){const db=cmsPostgresRuntime(),sessions=new OwnedCmsSessionResolver({sessions:db.sessions,identities:db.identities});return new OwnedBoardLayoutService({sessions,access:db.access,repository:db.boardLayouts});}
export const ownedBoardLayoutRuntime={list(token:string){return service().list(token);},save(token:string,input:unknown){return service().save(token,input);}};
