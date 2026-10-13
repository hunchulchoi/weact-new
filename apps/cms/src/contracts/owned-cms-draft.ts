/** New UUID drafts only. These contracts do not convert WordPress identities. */
export const OWNED_DRAFT_RESOURCES=['stories.rescue','stories.animal_updates','stories.press','stories.notice','stories.report'] as const;
export type OwnedDraftResource=typeof OWNED_DRAFT_RESOURCES[number];
export type OwnedDraftInput={mutationId:string;resource:OwnedDraftResource;title:string;body:string};
export type OwnedDraftUpdateInput=OwnedDraftInput&{id:string;version:number};
export type OwnedDraftReadInput={resource:OwnedDraftResource;id:string};
export type OwnedDraftCommand=({operation:'create'}&OwnedDraftInput)|({operation:'update'}&OwnedDraftUpdateInput);
export type OwnedDraftOperation='create'|'update'|'read'|'delete';
/** body is private, allowlisted editor HTML. It never grants public media access. */
export type OwnedCmsDraft={id:string;source:'next';status:'draft';resource:OwnedDraftResource;version:number;authorId:string;title:string;body:string;createdAt:string;updatedAt:string};
/** Fresh authorization frame; version is not an object CAS or reusable grant. */
export type DraftAuthority={actorId:string;version:string};
export type DraftRevision={mutationId:string;draftId:string;version:number;actorId:string;before:OwnedCmsDraft|null;after:OwnedCmsDraft};
export type DraftMutationReceipt={mutationId:string;actorId:string;operation:'create'|'update';resource:OwnedDraftResource;draftId:string;beforeVersion:number|null;afterVersion:number;requestHash:string;draftDigest:string};
export type OwnedDraftResult={draft:OwnedCmsDraft;replayed:boolean};
/** Bounded owner-only list metadata. This shape intentionally has no body or revision fields. */
export type OwnedCmsDraftListItem=Pick<OwnedCmsDraft,'id'|'resource'|'version'|'title'|'updatedAt'>&{status:'draft'|'published'|'revoked'|'scheduled'};
export type OwnedCmsDraftList={items:OwnedCmsDraftListItem[];hasMore:boolean};
export interface OwnedCmsDraftListReader{listOwned(actorId:string,limit:number):Promise<OwnedCmsDraftList>}
export interface DraftAuthorityPort{
 /** Must authenticate the CURRENT principal and authorize this exact action/resource; create uses null ID, read/update use the supplied object UUID. */
 authorize(operation:OwnedDraftOperation,resource:OwnedDraftResource,id:string|null):Promise<DraftAuthority|null>;
}
export interface DraftTransaction{
 /** Fresh locked rows, no cached identity/receipt. Absent keys must be serialized. */
 read(id:string):Promise<OwnedCmsDraft|null>;
 readRevision(actorId:string,mutationId:string):Promise<DraftRevision|null>;
 readMutation(actorId:string,mutationId:string):Promise<DraftMutationReceipt|null>;
 insert(draft:OwnedCmsDraft):Promise<boolean>;
 /** Exactly one row, on this ID AND current version; no blind update/upsert. */
 compareAndSet(expectedVersion:number,draft:OwnedCmsDraft):Promise<boolean>;
 appendRevision(revision:DraftRevision):Promise<void>;
 recordMutation(receipt:DraftMutationReceipt):Promise<void>;
}
export interface DraftRepositoryPort{
 /** Commit once only after callback success; throw rolls back ALL three records.
  * Must enforce unique IDs/receipts, isolation/absence races, live connection and
  * ambiguous commit handling. A callback must never be automatically replayed. */
 transaction<T>(callback:(transaction:DraftTransaction)=>Promise<T>):Promise<T>;
}
