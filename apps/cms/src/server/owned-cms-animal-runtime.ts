import 'server-only';
import {OwnedAnimalService} from '../application/owned-animal-service';
import {OwnedCmsSessionResolver} from '../application/cms-session-resolver';
import {cmsPostgresRuntime} from './cms-postgres-runtime';
function service(){const db=cmsPostgresRuntime(),sessions=new OwnedCmsSessionResolver({sessions:db.sessions,identities:db.identities});return new OwnedAnimalService({sessions,access:db.access,repository:db.animals});}
export const ownedCmsAnimalRuntime={list(token:string){return service().list(token);},detail(token:string,id:string){return service().detail(token,id);},save(token:string,input:unknown){return service().save(token,input);}};
