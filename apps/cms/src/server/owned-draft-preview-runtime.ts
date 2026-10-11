import 'server-only';
import {OwnedCmsDraftPreviewService} from '../application/cms-draft-preview-service';
import {OwnedCmsDraftService} from '../application/cms-draft-service';
import {OwnedCmsSessionResolver} from '../application/cms-session-resolver';
import {OwnedDraftHtmlPreviewRenderer} from '../infrastructure/owned-draft-html-preview-renderer';
import {createCmsPostgresRuntime} from '../infrastructure/postgres-runtime';
import type {OwnedDraftPreviewInput} from '../contracts/owned-cms-draft-preview';

type Runtime={preview(input:OwnedDraftPreviewInput,token:string):Promise<unknown|null>};
const KEY=Symbol.for('weact.cms.next.postgres.runtime');
function postgres(){
 const root=globalThis as typeof globalThis&{[KEY]?:ReturnType<typeof createCmsPostgresRuntime>};
 return root[KEY]??(root[KEY]=createCmsPostgresRuntime());
}
/** A fresh verifier chain per request; each service operation re-resolves the opaque token. */
export const ownedDraftPreviewRuntime:Runtime={
 async preview(input,token){
  const db=postgres(),sessions=new OwnedCmsSessionResolver({sessions:db.sessions,identities:db.identities});
  const authority={async authorize(){const proof=await sessions.resolve(token);return {actorId:proof.actorId,version:proof.identityVersion};}};
  const drafts=new OwnedCmsDraftService({authority,repository:db.drafts});
  const service=new OwnedCmsDraftPreviewService({drafts,authority,renderer:new OwnedDraftHtmlPreviewRenderer()});
  return service.preview(input);
 },
};
