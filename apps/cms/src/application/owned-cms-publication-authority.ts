import 'server-only';
import type {OwnedPublicationAuthority,OwnedPublicationAuthorityPort} from '../contracts/owned-cms-publication';
import type {OwnedDraftResource} from '../contracts/owned-cms-draft';
import type {OwnedSessionProof} from '../contracts/owned-cms-session';

/** Authenticates a current opaque Next session. Ownership is checked against
 * the locked draft by OwnedCmsPublicationService, not inferred from roles. */
export class CurrentSessionOwnedPublicationAuthority implements OwnedPublicationAuthorityPort{
 constructor(private readonly sessions:{resolve(opaqueToken:unknown):Promise<OwnedSessionProof>}){}
 async authorize(token:string,_operation:'publish'|'revoke',resource:OwnedDraftResource,id:string):Promise<OwnedPublicationAuthority|null>{
  if(!/^[a-f0-9]{64}$/.test(token)||!['stories.rescue','stories.animal_updates','stories.press','stories.notice','stories.report'].includes(resource)||
   !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(id))return null;
  const proof=await this.sessions.resolve(token);
  return {actorId:proof.actorId,identityVersion:proof.identityVersion};
 }
}
