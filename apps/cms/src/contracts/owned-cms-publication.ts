import type {OwnedDraftResource,OwnedCmsDraft} from './owned-cms-draft';
import type {PublicRichDocument} from './public-rich-body';

/** Immutable first-publication receipt for a Next-owned UUID. */
export type OwnedPublicSnapshot={contentId:string;resource:OwnedDraftResource;version:string;title:string;summary:string;document:PublicRichDocument;omittedMedia:number;omittedLinks:number;publishedAt:string|null;modifiedAt:string;status:'published'|'revoked'};
export type OwnedPublicationRequest={resource:OwnedDraftResource;id:string;version:number};
export type OwnedPublicationAuthority={actorId:string;identityVersion:string};
export interface OwnedPublicationAuthorityPort{
 /** Re-resolves the opaque current Next session for this exact UUID/action.
  * No imported role/capability is interpreted here; the service's exact
  * authorId comparison is the deliberately narrow owner-only publish policy. */
 authorize(token:string,operation:'publish'|'revoke',resource:OwnedDraftResource,id:string):Promise<OwnedPublicationAuthority|null>;
}
export interface OwnedPublicationTransaction{
 /** Must take a row lock and return the current native Next draft. */
 lockDraft(id:string):Promise<OwnedCmsDraft|null>;
 readPublication(id:string):Promise<OwnedPublicSnapshot|null>;
 /** PostgreSQL transaction_timestamp; scheduling is deliberately unsupported. */
 transactionTime():Promise<string>;
 readMetadata?(id:string):Promise<{summary:string;publishAt:string|null}|null>;
 /** Insert only. Existing/revoked snapshots are never overwritten. */
 insertPublication(snapshot:OwnedPublicSnapshot):Promise<boolean>;
 /** Change only status; public snapshot fields remain immutable. */
 revokePublication(id:string,expectedVersion:string):Promise<boolean>;
}
export interface OwnedPublicationRepository{
 transaction<T>(callback:(transaction:OwnedPublicationTransaction)=>Promise<T>):Promise<T>;
}
