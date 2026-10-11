import 'server-only';
import {LegacyCmsPublicationService} from '../application/legacy-cms-publication-service';
import {CurrentSessionLegacyCmsPublicationAuthority} from '../application/legacy-cms-publication-authority';
import {OwnedCmsSessionResolver} from '../application/cms-session-resolver';
import {OwnedDraftHtmlPreviewRenderer} from '../infrastructure/owned-draft-html-preview-renderer';
import {cmsPostgresRuntime} from './cms-postgres-runtime';
import type {LegacyCmsPublicationRequest} from '../application/legacy-cms-publication-service';

/** Each request re-resolves the live session and current resource grants. */
export const legacyCmsPublicationRuntime={
 async publish(token:string,input:LegacyCmsPublicationRequest):Promise<unknown>{
  const db=cmsPostgresRuntime(),sessions=new OwnedCmsSessionResolver({sessions:db.sessions,identities:db.identities});
  const authority=new CurrentSessionLegacyCmsPublicationAuthority(sessions,db.access);
  const service=new LegacyCmsPublicationService({repository:db.legacyCmsPublications,authority,renderer:new OwnedDraftHtmlPreviewRenderer()});
  return service.publish(token,input);
 },
};
