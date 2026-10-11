import type {OwnedIdentityRecord,OwnedSessionRecord,OwnedSessionProof} from './owned-cms-session';

/** Trusted verifier implementation must authenticate the supplied credential.
 * Return the exact current security version against which credentials were
 * checked. Actor-only receipts cannot bind verification to the commit lock.
 * Returning caller-provided identity without verification violates this port. */
export interface OwnedCredentialVerifier{
 verify(credential:unknown):Promise<{actorId:string;identityVersion:string}|null>;
}
/** Explicit operator-approved policy, epoch milliseconds; no implicit TTL. */
export interface OwnedSessionExpiryPolicy{
 expiresAt(frame:Readonly<{actorId:string;identityVersion:string;issuedAt:number}>):number;
}
export interface SessionLifecycleTransaction{
 /** Lock current identity/security frame, held through commit. Identity writers
  * must share the lock protocol; missing/duplicate/error must fail closed. */
 readIdentity(actorId:string):Promise<OwnedIdentityRecord|null>;
 /** Current locked exact digest row, without cache. */
 readSession(tokenDigest:string):Promise<OwnedSessionRecord|null>;
 /** Atomic uniqueness of digest AND sessionId, including absence races.
  * False means no insert; raw bearer/credential is never passed here. */
 insertSession(record:OwnedSessionRecord):Promise<boolean>;
 /** CAS every expected field, exact digest/actor/session; revokedAt must still
  * be null. Change only this row's revokedAt, never all actor sessions. */
 compareAndRevoke(expected:OwnedSessionRecord,revokedAt:number):Promise<boolean>;
}
export interface SessionLifecycleRepository{
 /** Commit once after callback success and final locked identity/session checks;
  * failure rolls back all writes. No automatic callback/COMMIT retry. Must own
  * transaction, connection/lock ordering, release, rollback and ambiguity guards.
  * Do not return success before commit, cache reads or allow identity writers
  * to modify the locked frame between the final check and commit. */
 transaction<T>(callback:(transaction:SessionLifecycleTransaction)=>Promise<T>):Promise<T>;
}
/** Sensitive one-time delivery to trusted server caller; never log/persist token. */
export type IssuedOwnedSession={token:string;proof:OwnedSessionProof};
export type RevokedOwnedSession={actorId:string;sessionId:string;revokedAt:number};
