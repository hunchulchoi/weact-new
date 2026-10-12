# Next CMS owned draft publication checkpoint

This checkpoint adds a server-side first-publish/revoke service and a PostgreSQL transaction repository for content authored as new Next CMS UUID drafts. The public source remains `PostgresOwnedPublicContentReader`; neither the service nor its table resolves WordPress IDs, legacy board indices, `wp:` pseudo-IDs, or legacy URL aliases.

## Authorization policy

`CurrentSessionOwnedPublicationAuthority` resolves the supplied opaque 64-hex Next session through the current session resolver. The publication service rechecks that session and its identity version while the database transaction is open. It locks the current native draft and requires the request's resource, UUID, version, and author ID to match exactly.

Ownership is necessary but does not grant publication. The runtime now supplies `db.access` to `CurrentSessionOwnedPublicationAuthority`. Each authorization reads the existing `PostgresOwnedCmsAccessRepository` for the current actor and exact resource: both operations require `view: true` and `edit: true`; publication additionally requires `publish: true`. Hiding does not require `publish`, `delete`, `create`, or `fullRead`, so an editor can remove public access without gaining publication rights. Missing or mismatched access receipts and absent adapters deny. Roles and caller-supplied permissions never grant access. The existing access repository retains its reviewed v1 policy/default-deny and explicit-denial precedence; its existing no-policy capability mapping is unchanged.

## Snapshot lifecycle

- Publish locks the current draft version, converts the stored body through the injected strict display renderer, validates the renderer output again with `publicRichBodyValue`, and inserts a structured snapshot. The snapshot digest covers its public content and timestamps. Raw editor HTML, executable markup, and media URLs are never stored in the public document.
- The publication table has one row per content UUID and no snapshot history key. The repository only inserts and never overwrites. A revoked UUID cannot be republished by this checkpoint; supporting later edits/republication requires an explicit versioned immutable snapshot schema.
- Revoke locks and checks the existing public receipt, then changes only `status` from `published` to `revoked` when the expected digest still matches. Content, timestamps, and digest remain unchanged.
- Publish time is PostgreSQL `transaction_timestamp()`. Scheduling is unsupported.
- No database migration is added or applied here; this uses the existing additive `20261011_004_owned_cms_publications.sql` schema. No Stage DB, MinIO, or deployment operation was performed.

## Next HTTP integration

- `POST /api/cms/owned-drafts/{uuid}/publish` and `DELETE /api/cms/owned-drafts/{uuid}/publish` require exact same-origin requests, the `__Host-weact-cms` opaque cookie, and JSON containing only `resource` and the current draft `version`. They return fixed private/no-store receipts; the caller cannot submit a public body or actor identity.
- `GET /api/cms/owned-drafts?limit=N` returns at most 50 metadata records (`id`, `resource`, `version`, `title`, `updatedAt`, `status`) for the current session actor. It never selects draft bodies, publication documents, or revision data. `status` is `published` only for a current, non-future public snapshot; otherwise it is `draft`.
- All routes use the existing lazy single-pool `cmsPostgresRuntime()` and the same dedicated TLS `weact` database. No WordPress fallback is in these routes.
- Public rendering continues to read only rows with `status = 'published'` and a non-future `published_at`.


## Menu-grant regression evidence (#48)

The prior owned-publication authority checked only session validity. A current owner with an explicit `publish: false` resource policy could publish, and a late menu grant withdrawal was invisible to the service's repeated authority checks. The new offline suite reproduced those failures before the change (22 failures / 5 passes). The final ten related suites pass all 92 tests, and TypeScript checking passes. It now composes the actual authority, publication service, and current access reader, tests the real runtime wiring, and verifies initial denial before private-body rendering or transaction creation and late withdrawal at the second/final check with fake-transaction rollback.

Access receipts must be plain exact actor/resource plus six boolean fields, without accessors or extra fields. Only actor/security-version proof leaves this internal boundary. The service still locks the exact owner/UUID/resource/draft version and rechecks authority three times; this change adds no menu grant, ownership override, mutation endpoint, schema or write-gate activation.

These are offline fake-client tests, not Stage publication or PostgreSQL concurrency proof. Source policy/security writers still need to rotate identity versions atomically and obey the session/identity locking contract. Repeated current reads do not prove a global atomic policy snapshot through COMMIT, and later public serving must continue checking current publication. Real reviewed administrator/client account mappings, database migrations/privileges, permission revocation races and two-account HTTP/browser acceptance remain deployment gates. No Stage account or data was changed.
