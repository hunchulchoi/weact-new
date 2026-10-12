import 'server-only';
import type {OwnedPublicationAuthority,OwnedPublicationAuthorityPort} from '../contracts/owned-cms-publication';
import type {OwnedDraftResource} from '../contracts/owned-cms-draft';
import type {OwnedSessionProof} from '../contracts/owned-cms-session';
import type {OwnedCmsAccessReader} from '../infrastructure/postgres-owned-cms-access-repository';

/** Authenticates a current opaque Next session. Ownership is checked against
 * the locked draft by OwnedCmsPublicationService. Current resource grants are
 * independent of ownership; role names never imply permission. */
export class CurrentSessionOwnedPublicationAuthority implements OwnedPublicationAuthorityPort{
 constructor(private readonly sessions:{resolve(opaqueToken:unknown):Promise<OwnedSessionProof>},private readonly access?:OwnedCmsAccessReader){}
 async authorize(token:string,operation:'publish'|'revoke',resource:OwnedDraftResource,id:string):Promise<OwnedPublicationAuthority|null>{
  if(!['publish','revoke'].includes(operation)||!/^[a-f0-9]{64}$/.test(token)||!['stories.rescue','stories.animal_updates','stories.press','stories.notice','stories.report'].includes(resource)||
   !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(id))return null;
  const proof=await this.sessions.resolve(token);
  if(!this.access)return null;
  const grant=await this.access.resolve(proof.actorId,resource);
  if(!grant||typeof grant!=='object'||Array.isArray(grant)||Object.getPrototypeOf(grant)!==Object.prototype)return null;
  const descriptors=Object.getOwnPropertyDescriptors(grant),keys=['actorId','resource','view','fullRead','create','edit','delete','publish'];
  if(Reflect.ownKeys(grant).length!==keys.length||keys.some(key=>!descriptors[key]||!descriptors[key]!.enumerable||!Object.hasOwn(descriptors[key]!,'value')))return null;
  if(grant.actorId!==proof.actorId||grant.resource!==resource||
   !['view','fullRead','create','edit','delete','publish'].every(key=>typeof descriptors[key]!.value==='boolean')||
   grant.view!==true||grant.edit!==true||(operation==='publish'&&grant.publish!==true))return null;
  return {actorId:proof.actorId,identityVersion:proof.identityVersion};
 }
}
