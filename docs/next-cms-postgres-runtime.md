# Next CMS PostgreSQL runtime

`apps/cms/src/infrastructure/postgres-runtime.ts` is the server-only connection
factory for the owned Next CMS repositories. It constructs one concrete
`node-postgres` (`pg`) pool and adapts that pool to the owned-draft, owned-session,
owned-identity, and session-lifecycle repositories. Callers must retain the
returned runtime for the process lifetime and call `close()` only during process
shutdown.

## Environment contract

- `WEACT_CMS_DATABASE_URL` is required and must name the dedicated `weact`
  PostgreSQL database with a username, password, and `sslmode=require`,
  `verify-ca`, or `verify-full`.
- Loopback/localhost targets are rejected. The URL is parsed at runtime and is
  never included in configuration errors or logged by this module.
- Optional pool bounds: `WEACT_CMS_PG_POOL_MAX` (default `8`),
  `WEACT_CMS_PG_CONNECT_TIMEOUT_MS` (default `5000`), and
  `WEACT_CMS_PG_IDLE_TIMEOUT_MS` (default `30000`). Each must be a positive
  integer no larger than `60000`.
- `DATABASE_URL` is deliberately not read: it is shared with the existing
  WordPress deployment and does not identify an approved Next CMS database.

## Qualification boundary

Offline tests cover parsing, fail-closed behavior, construction of the actual
`pg.Pool`, repository wiring, and release/rollback behavior using a mocked
checked-out client. No database connection, local PostgreSQL/MinIO, Stage DDL,
or deployment is performed here. The `weact_cms` schema is still additive and
unapplied; a deployed secret, grants, schema application, live driver/SQL
qualification, and route integration remain external work.
