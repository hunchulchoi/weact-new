# Independently-owned CMS session lifecycle

This framework-independent application service issues new owned sessions and revokes exactly one current owned session. It uses fake transactional repositories in tests, not PostgreSQL or WordPress. No route, cookie, credential verifier implementation, account mapping, role grant or deployed authentication is added.

## Trusted ports and API

`new OwnedCmsSessionLifecycle({verifier, repository, expiry, now?})` exposes:

- `issue(credential: unknown): Promise<{token, proof}>`: passes the credential only to the trusted verifier. The verifier must authenticate it and return exactly `{actorId}` or null. Client actor IDs are never authority. The locked current independently-owned identity must exist, be enabled and have a canonical security digest.
- `revoke(bearer: unknown): Promise<{actorId, sessionId, revokedAt}>`: accepts only the current 64-character lowercase hexadecimal bearer. Actor/session come from its exact digest row; no caller target ID or actor-wide revoke is available. Missing, expired, future-issued, already-revoked, disabled or security-version-invalid sessions fail authentication.

`expiry.expiresAt({actorId, identityVersion, issuedAt})` is **required** and returns an explicitly approved epoch-millisecond expiry. There is no guessed TTL or fallback. The clock defaults to `Date.now()` and is injectable for tests; all epochs must be nonnegative safe integers and expiry must exceed issuance. Current validity is checked again immediately before callback completion.

The service uses Web Crypto `getRandomValues(new Uint8Array(32))` for a new 256-bit bearer, encoded as lowercase 64-character hex, and `crypto.randomUUID()` for session identity. It hashes the canonical hexadecimal representation as UTF8 with SHA256, matching the existing resolver. **Only the digest** is passed to repository writes/readbacks. Credentials are never passed to repository or expiry policy. The returned token is sensitive one-time delivery for a trusted server caller: it must not be logged, cached, serialized to proofs or persisted. JavaScript strings cannot be reliably zeroized; transport and delivery are outside this slice.

There is no issue idempotency key or automatic token recovery. A repeated successful issue authenticates again and generates an independent session. A lost issue response may leave an unusable digest row; ambiguous commit errors return no bearer and never retry or compensate. Revocation retry after a committed revoke fails current authentication rather than granting a reusable revocation authority.

## Transaction contract and existing schema

The existing `cms_owned_identities` and `cms_owned_sessions` columns represent this lifecycle without a migration change. No schema is applied here. A future writer adapter must implement `SessionLifecycleRepository.transaction` and its transaction ports:

1. Read and lock the current identity and current session rows; identity security/disabled writers must obey the same locking protocol through commit. Prevent duplicate rows, stale cached reads and absence races.
2. Atomically enforce both digest and session UUID uniqueness for insertion. Insert only the exact eight owned session fields. False must not leave a write; any later failure rolls the transaction back.
3. Revoke with a compare-and-set against **all expected session fields**, including exact digest, actor, session ID, source, captured identity version, issuance, expiry and null revocation. Set only that row's revocation epoch.
4. Perform exact write readback and final locked identity comparison before committing once. The service rejects repeated callback invocation. A live adapter must never automatically replay callbacks or ambiguous COMMITs, return before commit, or compensate a possible commit.

The service performs issue identity→insert→session readback→identity recheck and revoke session→identity→CAS→session readback→identity recheck. The adapter must coordinate a consistent lock order/serialization across both flows and identity writers, including session lookup and absent keys; naively mixing opposite row lock orders can deadlock. Transaction ownership, connection validity/reconnect prevention, rollback/release, isolation and query timeouts remain adapter responsibilities. No database query writer is implemented or live-qualified. The read-only PostgreSQL repositories alone cannot implement this transaction contract.

Final locked reads protect the commit boundary only when the adapter and identity writers meet that contract. They do not create a global forever-valid authorization witness: identity/security/session changes after commit are handled by subsequent current-session resolution and actual object authorization. Session proof has no role or menu rights. Revocation prevents future current resolution; existing in-flight writes still require their own current authority checks.

## Failure and deployment limits

Unauthenticated current state yields fixed `AUTH_REQUIRED`; malformed frames, unsafe clock/expiry, insert/CAS/readback failures and unknown dependency exceptions yield fixed `SOURCE_UNAVAILABLE`. Raw credential/token/error/SQL/configuration causes are not attached. There is no partial success response after transaction failure.

Remaining inputs include approved identity/account provisioning and security-version policy, password/passkey verification, token issuance/delivery policy approval, a real transactional PostgreSQL writer, migration application, minimal privileges, connection/lock/deadline verification, cookie/logout transport, HTTP CSRF and CMS object authorization. There is no local database, Stage access, WP account conversion, credential/secrets acquisition, live runtime activation or cutover proof. Trusted verifier/policy/repository calls are asynchronous application ports: this service does not hard-preempt a hung dependency; transport adapters must supply bounded execution.

The verifier's actor-only result is trusted authentication evidence, not a claim that a password/passkey was checked against a particular stored identity version. Verification happens before the owned identity transaction. A future verifier and identity/security-update implementation must define that credential-to-identity binding and its revocation semantics; these fake ports do not prove credential freshness across that boundary or reauthenticate at COMMIT. The service fences the captured owned identity from its first transaction read through the final check, under the lock contract above.

## Offline evidence

The missing service module produced the initial RED. Fake transaction tests cover digest-only storage, caller identity forgery, mandatory expiry, current identity/security changes, malformed rows, late expiry, readback/CAS failures, full rollback, ambiguous commit/no-retry, precise actor/session revocation and real resolver composition. Tests use only synthetic credentials/rows and in-memory storage. No database atomicity, password/passkey authentication or deployed session acceptance is claimed.
