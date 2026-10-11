import 'server-only';
import {OwnedCmsScheduleService} from '../application/owned-cms-schedule-service';
import {OwnedCmsSessionResolver} from '../application/cms-session-resolver';
import {cmsPostgresRuntime} from './cms-postgres-runtime';

function service(){
 const db=cmsPostgresRuntime(),sessions=new OwnedCmsSessionResolver({sessions:db.sessions,identities:db.identities});
 return new OwnedCmsScheduleService({sessions,access:db.access,repository:db.schedules});
}
export const ownedCmsScheduleRuntime={list(token:string){return service().list(token);},save(token:string,input:unknown){return service().save(token,input);}};
