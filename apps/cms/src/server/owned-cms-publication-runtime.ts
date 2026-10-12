import 'server-only';
import {OwnedCmsPublicationService} from '../application/owned-cms-publication-service';
import {CurrentSessionOwnedPublicationAuthority} from '../application/owned-cms-publication-authority';
import {OwnedCmsSessionResolver} from '../application/cms-session-resolver';
import {OwnedDraftHtmlPreviewRenderer} from '../infrastructure/owned-draft-html-preview-renderer';
import {cmsPostgresRuntime} from './cms-postgres-runtime';
import type {OwnedPublicationRequest} from '../contracts/owned-cms-publication';

type Runtime={publish(token:string,input:OwnedPublicationRequest):Promise<unknown>;revoke(token:string,input:OwnedPublicationRequest):Promise<unknown>};
/** Each mutation re-resolves the supplied opaque Next session and exact resource grants before commit. */
export const ownedCmsPublicationRuntime:Runtime={
 async publish(token,input){
  const db=cmsPostgresRuntime(),sessions=new OwnedCmsSessionResolver({sessions:db.sessions,identities:db.identities});
  const authority=new CurrentSessionOwnedPublicationAuthority(sessions,db.access);
  const service=new OwnedCmsPublicationService({repository:db.publications,authority,renderer:new OwnedDraftHtmlPreviewRenderer()});
  return service.publish(token,input);
 },
 async revoke(token,input){
  const db=cmsPostgresRuntime(),sessions=new OwnedCmsSessionResolver({sessions:db.sessions,identities:db.identities});
  const authority=new CurrentSessionOwnedPublicationAuthority(sessions,db.access);
  const service=new OwnedCmsPublicationService({repository:db.publications,authority,renderer:new OwnedDraftHtmlPreviewRenderer()});
  return service.revoke(token,input);
 },
};
