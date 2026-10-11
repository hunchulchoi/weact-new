# Owned UUID public content read adapter

`20261011_004_owned_cms_publications.sql` adds a snapshot table for publications whose identity is a Next-owned UUID in `cms_owned_drafts`. It does not import or alias WordPress IDs, source indices, slugs, or old URLs. The table stores the public rich document snapshot so later draft edits do not silently change a previously published version. A later publish/revoke transaction must maintain this table; this checkpoint adds no writer and applies no migration.

`PostgresOwnedPublicContentReader` is a read-only, parameterized detail adapter. It returns only rows explicitly marked published whose publication time is null or not in the future, validates the public rich-content contract, and maps malformed rows or database errors to a fixed unavailable error. Invalid and legacy-shaped identifiers are rejected before database access. It is not connected to the anonymous page route because existing URLs and imported legacy identities have not been proven equivalent.

Tests use an offline fake pool. No Stage database, MinIO, migration runner, WordPress, or PHP runtime is contacted.
