# Postgres repository for owned CMS drafts

This checkpoint supplies a database adapter for `OwnedCmsDraftService`; it does
not wire a route, activate a writer, migrate WordPress records, or switch CMS
traffic. The adapter uses an injected `DraftSqlPool`/`DraftSqlClient` surface,
so the CMS package has no `pg` dependency and this work does not create a local
database service.

## Schema and transaction contract

`db/migrations/20261011_001_owned_cms_drafts.sql` adds three tables under the
new `weact_cms` schema: owned draft rows, private before/after revision
snapshots, and actor-scoped mutation receipts. Draft UUID is the primary key;
revision identity is `(draft_id, version)` with actor+mutation uniqueness;
receipt identity is `(actor_id, mutation_id)` with a second unique constraint
on `(draft_id, after_version)`. The schema has no WordPress IDs or legacy
identity conversion. It is an unapplied, additive migration and is not connected
to app startup.

`PostgresDraftRepository` opens one `READ COMMITTED` transaction and invokes
the service callback once. It takes transaction-scoped advisory locks before
each draft key and actor/mutation key read, including absent keys; each locked
read is then a fresh statement snapshot. Keys use PostgreSQL `hashtext` advisory
locks. A hash collision can serialize unrelated keys but cannot grant access
or merge their rows. Database uniqueness remains the final constraint. Insert
and CAS report success only for exactly one returned/affected row; CAS matches
the draft UUID, expected version, `source=next`, and `status=draft`. Callback or
write failure rolls back the transaction. A failed/ambiguous `COMMIT` is not
followed by rollback and is never retried automatically; callers must use the
same mutation ID for an explicit service-level replay check.

All values are parameterized. Receipt rows contain only service-approved
metadata and hashes; revision snapshots preserve the private original contract
shape. The adapter returns stored data only to the service callback and has no
HTTP or public read path.

## Offline evidence and limits

`apps/cms/tests/postgres-draft-repository.test.ts` uses an in-memory fake query
client to check parameter placement, locked reads for absent keys, row mapping,
zero/one affected-row behavior, unique-key mapping, rollback after partial
writes, one commit/no callback replay, and no rollback after an ambiguous
commit response. A service+repository fake-client case confirms an authenticated
detail read executes only `BEGIN`, advisory lock, parameterized `SELECT`, and
`COMMIT`, with no write statement. The versioned migration is checked for UUID,
revision, and actor-scoped idempotency constraints. The first implementation
run recorded the missing repository import as RED (0 tests collected); after
implementation, the repository and application-service suites pass together
(81 tests), and `tsc --noEmit` passes. No Postgres server was used, so the DDL,
Postgres syntax, isolation/advisory-lock behavior, driver row representations,
commit uncertainty, and integration performance remain unqualified. The
existing service design notes that the read-only Stage investigation found no
`weact` database in the default PostgreSQL environment. No Stage or other live
database was queried or changed for this checkpoint; credentials were not
used.

Before any route can use this adapter, the owning environment must approve a
Postgres target, review and apply the migration, qualify it against the actual
Postgres version/driver, and establish session/authority locking and retention
policy. This change does not create a live route or claim WordPress cutover.
