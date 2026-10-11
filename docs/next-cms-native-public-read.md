# Next CMS native public detail reads

`/public/content/{uuid}` can read a Next-owned publication directly from the
dedicated PostgreSQL store. Set the server-only
`WEACT_CMS_PUBLIC_CONTENT_BACKEND=postgres` to select
`PostgresOwnedPublicContentReader`. It returns published UUID snapshots only;
draft, revoked, scheduled-future and absent UUIDs are not rendered. Database or
schema errors return the fixed unavailable page and never fall back to
WordPress.

The default remains the temporary `wordpress` backend while existing published
content is not yet migrated. Unknown backend values fail closed. A Next-only
deployment must select `postgres` only after the publication table, grants and
existing-content migration are qualified. This change adds no migration, Stage
database write, deployment or environment change.

Focused tests exercise the PostgreSQL detail selection, unpublished/absent
receipts, source failures, unknown configuration, and verify that native mode
never calls `WordPressSource`.
