import 'server-only';
import {OwnedCmsPopupService} from '../application/owned-cms-popup-service';
import {OwnedCmsSessionResolver} from '../application/cms-session-resolver';
import {cmsPostgresRuntime} from './cms-postgres-runtime';

function service(){
 const db=cmsPostgresRuntime(),sessions=new OwnedCmsSessionResolver({sessions:db.sessions,identities:db.identities});
 return new OwnedCmsPopupService({sessions,access:db.access,repository:db.popups});
}
export const ownedCmsPopupRuntime={list(token:string){return service().list(token);},save(token:string,input:unknown){return service().save(token,input);},listActivePublic(){return cmsPostgresRuntime().popups.listActivePublic();}};
