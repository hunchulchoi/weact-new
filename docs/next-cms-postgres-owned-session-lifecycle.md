# PostgreSQL owned-session lifecycle repository

`PostgresSessionLifecycleRepository` implements the existing issue/revoke transaction port using an injected pool with `connect()`, a parameterized query client and `release()`. It adds no route, cookie transport, verifier, identity provisioning, WordPress mapping, startup wiring or schema change. It uses the already committed `weact_cms.cms_owned_identities` and `weact_cms.cms_owned_sessions` migration; the migration has not been applied.

## Transaction and lock sequence

Each operation checks out one connection, starts exactly one `READ COMMITTED` transaction, calls the callback once, then commits once. Callback failures attempt rollback and preserve the original application error. Fixed storage errors map to `CmsSessionError('SOURCE_UNAVAILABLE')`. A rejected `COMMIT` is ambiguous: the adapter returns a fixed failure, does not roll back or retry, and always releases the connection.

Identity reads use `SELECT ... FOR UPDATE` and keep the lock until transaction end. A digest session read first takes a transaction-scoped `pg_advisory_xact_lock` for the exact digest, then performs a fresh parameterized SELECT without a session row lock. Issue therefore follows identity lock → unique insert → advisory-locked readback → final identity read. Revoke follows digest advisory lock → plain session read → identity row lock → digest read → exact compare-and-revoke → readback → final identity read. The initial revoke lookup does not hold a session row lock while waiting for the identity lock, avoiding the opposite row-lock order against issue and identity writers.

Issue uses `INSERT ... ON CONFLICT DO NOTHING RETURNING` with both the digest primary key and session UUID unique constraint as final collision fences. Revoke compares source, digest, UUID, actor, captured identity version, issue time, expiry and `revoked_at IS NULL` in one parameterized UPDATE. A zero-row CAS is a conflict result; malformed result counts and unexpected return frames fail closed.

Identity writers and any other session writer must coordinate with this same lock protocol. The session adapter is not a global authorization system: application service checks and later current-session/object authorization remain required. No retries or cached reads are used.

## Offline evidence and limits

Fake query-client tests cover issue/revoke query and lock ordering, bound values, both unique-key fences, full-field CAS, callback rollback, fixed query failures, ambiguous COMMIT behavior and connection release. Focused lifecycle tests and TypeScript checks are the only verification performed here. The adapter has not been run against PostgreSQL, so SQL syntax, actual driver row-count/result behavior, advisory lock behavior, transaction concurrency/deadlocks, grants, timeouts and deployment wiring remain unqualified. No local database or Stage database was used or modified.
