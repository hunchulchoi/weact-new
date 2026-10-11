/** WP-free internal session contracts. No role/menu permission is inferred. */
export type OwnedSessionRecord={source:'next';tokenDigest:string;sessionId:string;actorId:string;identityVersion:string;issuedAt:number;expiresAt:number;revokedAt:number|null};
export type OwnedIdentityRecord={actorId:string;identityVersion:string;disabled:boolean};
/** Server-only current witness, never a durable authority grant/browser DTO. */
export type OwnedSessionProof={actorId:string;sessionId:string;expiresAt:number;identityVersion:string};
export interface OwnedSessionRepository{
 /** Fresh exact single-row lookup by SHA256 digest. Missing => null; duplicate,
  * malformed/failed queries => throw. No cache or raw-token/password persistence. */
 read(tokenDigest:string):Promise<OwnedSessionRecord|null>;
}
export interface OwnedIdentityRepository{
 /** Current independently-owned principal/security frame. No administrator
  * role fallback, implicit migration, or fabricated enabled account. */
 read(actorId:string):Promise<OwnedIdentityRecord|null>;
}
