import 'server-only';
import {CmsSessionError} from '../application/cms-session-resolver';
import {CmsScheduleServiceError} from '../application/owned-cms-schedule-service';
import {cmsPostgresRuntime} from './cms-postgres-runtime';
import {ownedCmsSessionRuntime} from './owned-cms-session-runtime';
import {ownedCmsScheduleRuntime} from './owned-cms-schedule-runtime';
import {readOwnedCmsSessionToken} from './owned-cms-session-http';

/** Compatibility adapter for schedule menu discovery; it uses only Next sessions and PostgreSQL. */
export class ScheduleSource{
 async authenticate(cookieHeader:string|null){
  const token=readOwnedCmsSessionToken(new Request('https://weact.invalid/admin',{headers:{cookie:cookieHeader??''}}));if(!token)throw new CmsSessionError('AUTH_REQUIRED');
  const proof=await ownedCmsSessionRuntime.resolve(token),grant=await cmsPostgresRuntime().access.resolve(proof.actorId,'schedules');
  if(!grant||grant.actorId!==proof.actorId||grant.resource!=='schedules'||grant.view!==true)throw new CmsScheduleServiceError('FORBIDDEN');
  return {session:{token},actorLabel:'CMS 담당자'};
 }
 async list(session:{token:string}){return ownedCmsScheduleRuntime.list(session.token);}
}
