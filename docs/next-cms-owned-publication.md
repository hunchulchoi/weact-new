# Next CMS owned draft publication checkpoint

This checkpoint adds a server-side first-publish/revoke service and a PostgreSQL transaction repository for content authored as new Next CMS UUID drafts. The public source remains `PostgresOwnedPublicContentReader`; neither the service nor its table resolves WordPress IDs, legacy board indices, `wp:` pseudo-IDs, or legacy URL aliases.

## Authorization policy

`CurrentSessionOwnedPublicationAuthority` resolves the supplied opaque 64-hex Next session through the current session resolver. The publication service rechecks that session and its identity version while the database transaction is open. It locks the current native draft and requires the request's resource, UUID, version, and author ID to match exactly.

The migrated account data contains roles, capability JSON, and optional CMS policy JSON, but this repository has no verified exact publish/revoke grant mapping. This checkpoint therefore uses a deliberately narrow **owner-only** policy: a user may first-publish or revoke only a draft whose `author_id` equals their current session actor ID. It does not infer permission from role names or WordPress capability labels. This policy is a scoped MVP decision, not proof of parity with WordPress permissions.

## Snapshot lifecycle

- Publish locks the current draft version, converts the stored body through the injected strict display renderer, validates the renderer output again with `publicRichBodyValue`, and inserts a structured snapshot. The snapshot digest covers its public content and timestamps. Raw editor HTML, executable markup, and media URLs are never stored in the public document.
- The publication table has one row per content UUID and no snapshot history key. The repository only inserts and never overwrites. A revoked UUID cannot be republished by this checkpoint; supporting later edits/republication requires an explicit versioned immutable snapshot schema.
- Revoke locks and checks the existing public receipt, then changes only `status` from `published` to `revoked` when the expected digest still matches. Content, timestamps, and digest remain unchanged.
- Publish time is PostgreSQL `transaction_timestamp()`. Scheduling is unsupported.
- No database migration is added or applied here; this uses the existing additive `20261011_004_owned_cms_publications.sql` schema. No Stage DB, MinIO, or deployment operation was performed.

## Integration boundary

These application and infrastructure ports are ready for a Next route/runtime composition, but this checkpoint does not create or wire an HTTP route. A future route must read the opaque session from the host-only Next cookie, pass the exact current draft UUID/version, and use this PostgreSQL repository plus the canonical renderer. Public rendering continues to read only rows with `status = 'published'` and a non-future `published_at`.
