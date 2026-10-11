# Independently-owned CMS session PostgreSQL reads

This slice adds schema and read adapters for `owned-cms-session.ts`. It has no WordPress bootstrap, identifier conversion, role fallback or route. The migration **has not been applied** and the adapters **have not been qualified against a live PostgreSQL database**. All execution evidence uses injected fake query clients; migration assertions inspect SQL text only.

## API and schema

`PostgresOwnedSessionRepository(client)` implements `OwnedSessionRepository.read(tokenDigest)`. `PostgresOwnedIdentityRepository(client)` implements `OwnedIdentityRepository.read(actorId)`. Both use the trusted injected `SessionSqlClient.query(sql, values)` interface. It is structurally compatible with the existing draft query client. The caller supplies and owns the connection, credentials, transaction, timeout and release; these repositories neither connect nor mutate or close a client.

The additive migration `20261011_002_owned_cms_sessions.sql` uses the existing `weact_cms` namespace:

| Table | Fields |
| --- | --- |
| `cms_owned_identities` | opaque `actor_id`, SHA256 `identity_version`, explicit boolean `disabled` |
| `cms_owned_sessions` | `source='next'`, SHA256 `token_digest`, UUID4 `session_id`, `actor_id`, captured `identity_version`, `issued_at`, `expires_at`, nullable `revoked_at` |

Time columns are **integer epoch milliseconds**, matching the resolver, rather than SQL timestamps or seconds. Safe range is 0 through 9007199254740991; expiry must exceed issuance. PostgreSQL BIGINT's ordinary canonical decimal strings and explicitly configured lossless safe numbers are accepted. Leading zeroes, floats, exponent strings, whitespace, bigint JavaScript values and unsafe numbers fail closed. The UUID column must represent version 4. The actor foreign key prevents sessions referring to absent independently-owned identities. The captured session security version deliberately need not equal the current identity version in storage: the resolver rejects that drift, permitting an identity security change to invalidate existing sessions without rewriting them.

Actor keys preserve exact input, including spaces and Unicode. They are not usernames or native numeric IDs: 1–128 Unicode scalars, at most 512 UTF8 bytes, no ASCII controls/DEL. The database requires UTF8 encoding and uses deterministic `COLLATE "C"` keys. PostgreSQL cannot store NUL in text. SHA fields are exactly lowercase `sha256:` plus 64 hexadecimal digits; no raw token is stored. The existing resolver hashes the canonical hexadecimal token representation, not decoded token bytes. There is no default enabled identity, synthesized security version or account provisioning.

## Current reads and failures

Every call validates its key before querying, executes one fixed bound `$1` SELECT with `LIMIT 2`, and verifies the result count and exact selected row columns. Missing means a valid empty result only. Duplicate rows, mismatched digest/actor, unexpected/missing columns, malformed values, inconsistent `rowCount`, or driver errors produce the fixed `CmsSessionError('SOURCE_UNAVAILABLE')`, with no raw SQL, driver message, password, cause or connection data exposed. SQL cannot be supplied by callers. Results are reconstructed value objects, and no cache or retry is used.

Revoked, expired and disabled rows are returned faithfully: **the repository alone does not authenticate**. `OwnedCmsSessionResolver` applies current session/identity decisions, using these adapters for its two session reads and two identity reads. Tests compose the real resolver and adapters to verify disable/revocation denial. These sequential reads are not a global atomic authorization snapshot. A later write must revalidate current session, identity and actual menu/object policy inside its own transaction; a resolver witness is never a permanent grant.

## Deployment gaps

An approved migration runner, database provisioning, minimal SELECT grants, TLS/credential management, real driver configuration, liveness/deadline handling and live PostgreSQL qualification are still required. The previously inspected Stage PostgreSQL has no approved CMS application schema; this change creates none there. Identity/account mapping and provisioning, identity-version rotation policy, token issuance/entropy/TTL, login/password/passkey verification, cookie transport, logout/revocation writes, HTTP CSRF and CMS authorization remain unresolved or unconnected. Existing `wp:*` users/drafts are not imported or claimed to be owned identities. No schema application, local database/service, Stage access, login/issuer, route, gate activation, production write or cutover is part of this implementation.

## Offline evidence

The missing adapter produced the initial RED. The final fake-client suite has 91 cases for strict row mapping, canonical epoch boundaries, opaque keys, fixed binding, missing/duplicate/error handling, fresh values and real resolver composition. With the existing resolver and draft service/repository regressions, four suites have 221 passing tests; TypeScript typecheck passes. This proves application and generated SQL contracts against fake ports, not PostgreSQL syntax execution, deployed indexes, database privileges or live authentication.
