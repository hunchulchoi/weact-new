import 'server-only';
import type {OwnedDraftResource} from '../contracts/owned-cms-draft';
import type {LegacyCmsPublicationAuthority,LegacyCmsPublicationAuthorityPort} from './legacy-cms-publication-service';
import type {OwnedSessionProof} from '../contracts/owned-cms-session';
import type {OwnedCmsAccessReader} from '../infrastructure/postgres-owned-cms-access-repository';

/** Requires a currently valid Next session and the exact per-resource edit and publish grants. */
export class CurrentSessionLegacyCmsPublicationAuthority implements LegacyCmsPublicationAuthorityPort{
 constructor(private readonly sessions:{resolve(token:unknown):Promise<OwnedSessionProof>},private readonly access:OwnedCmsAccessReader){}
 async authorize(token:string,resource:OwnedDraftResource,id:string):Promise<LegacyCmsPublicationAuthority|null>{
  if(!/^[a-f0-9]{64}$/.test(token)||!['stories.rescue','stories.animal_updates','stories.press','stories.notice','stories.report'].includes(resource)||
   !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(id))return null;
  const proof=await this.sessions.resolve(token),grant=await this.access.resolve(proof.actorId,resource);
  if(!grant||grant.actorId!==proof.actorId||grant.resource!==resource||grant.edit!==true||grant.publish!==true)return null;
  return {actorId:proof.actorId,identityVersion:proof.identityVersion,edit:true,publish:true};
 }
}
