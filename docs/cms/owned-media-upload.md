# Next CMS private media uploads

`POST /api/cms/owned-drafts/{draftId}/media` accepts raw JPEG, PNG, or WebP bytes. It requires the current `__Host-weact-cms` session cookie, same-origin `Origin`, `X-CMS-Mutation-Id` UUID, and a bounded request body. Only the actor recorded as the current draft author can upload. The route does not accept URLs, object keys, or user supplied storage identity.

The application re-encodes source images with Sharp, removes source metadata, stores one normalized original and four WebP variants through the private S3-compatible adapter, and writes the immutable manifest and idempotency receipt to PostgreSQL. Object keys are generated from an asset UUID and version. The API response includes variant dimensions and hashes but no owner IDs, storage keys, or URLs. Rights remain `pending`; publication must omit these assets until a separately verified rights and public-delivery flow exists.

`GET /api/cms/owned-media/{assetId}?variant={variant}&sha={sha256}` serves a verified WebP derivative inside an authenticated draft. It resolves ownership from the current session and stored manifest, requires the exact variant and hash, reads only the private S3 object, and returns `private, no-store` with same-origin resource policy headers. A foreign or missing asset is reported as not found. This path does not make pending-rights media public.

## Database prerequisites

Apply `db/migrations/20261011_005_owned_cms_media.sql` after migrations `001` through `004` using the approved schema migration process. The migration adds a composite draft-owner key and three tables: `cms_owned_media_assets`, `cms_owned_media_variants`, and `cms_owned_media_mutation_receipts`. The runtime database role needs `USAGE` on `weact_cms`, `SELECT` on owner drafts, and `SELECT`/`INSERT` on the three new tables; it does not need schema-owner privileges. Do not apply this migration during application startup.

Configure the existing `WEACT_S3_*` and `WEACT_DATA_SCOPE` variables for the approved private originals and derivatives buckets. The runtime fails closed when database or storage configuration is missing or outside the configured Stage contract. No local Postgres/MinIO, Stage reads/writes, or deployment is part of this checkpoint.

## Follow-up work

- Add an editor upload control and store asset references in editor documents.
- Add owner-scoped media listing and deletion/retention policy.
- Add a public photo delivery path that checks publication state and rights, verifies object hashes, and handles revocation and cache invalidation. No public photo route exists yet.
- Clean up private S3 objects left behind if PostgreSQL finalization fails after object upload; the immutable random keys prevent overwrite, but orphan garbage collection is not implemented.
