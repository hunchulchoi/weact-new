import 'server-only';
import {AnimalManagementService} from '../application/animal-management-service';
import {OwnedCmsSessionResolver} from '../application/cms-session-resolver';
import {PostgresAnimalManagementRepository,type AnimalManagementSqlPool} from '../infrastructure/postgres-animal-management-repository';
import {cmsPostgresRuntime} from './cms-postgres-runtime';

function service(){
 const db=cmsPostgresRuntime();
 const sessions=new OwnedCmsSessionResolver({sessions:db.sessions,identities:db.identities});
 const repository=new PostgresAnimalManagementRepository(db.pool as unknown as AnimalManagementSqlPool);
 return new AnimalManagementService({sessions,access:db.access,repository});
}
export const animalManagementRuntime={
 dashboardSummary(){const db=cmsPostgresRuntime();return new PostgresAnimalManagementRepository(db.pool as unknown as AnimalManagementSqlPool).dashboardSummary();},
 list(token:string,filters:unknown){return service().list(token,filters);},
 detail(token:string,id:string){return service().detail(token,id);},
 history(token:string,id:string,version:number){return service().history(token,id,version);},
 saveName(token:string,id:string,input:unknown){return service().saveName(token,id,input);},
 saveState(token:string,id:string,input:unknown){return service().saveState(token,id,input);},
};
