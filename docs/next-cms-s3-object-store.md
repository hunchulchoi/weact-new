# Next CMS S3 object adapter foundation

`apps/cms/src/infrastructure/s3-object-store.ts` is the WP-independent private object
adapter. It uses the pinned official AWS SDK for JavaScript v3 S3 client
(`@aws-sdk/client-s3` 3.1149.0), which speaks the S3 API used by the existing MinIO
service. A home-grown SigV4 implementation would duplicate signing, streaming, and
retry behavior and would be harder to maintain.

## Existing immutable media keys

The adapter accepts only a database-resolved object manifest and retains its exact
`objectKey`. It recognizes the existing CMS storage layout:

- `cms/originals/{asset_uuid}/v{asset_version}/source.{jpg|png|webp}`
- `cms/derivatives/{asset_uuid}/v{asset_version}/webp-v1/{variant}.webp`

It also recognizes the same key layouts without the legacy `cms/` component for
new domain-media records. The `weact-new/` Stage namespace is added exactly once at
request time. CMS attachment identities are checked against UUID, version, variant,
and SHA from the resolved manifest; the attachment id remains an authorization/DB
identity and is never used to invent an object key.

Read and write operations accept no URL. They enforce a 20 MiB limit, a 5 second
default deadline, allowed image MIME/signature, declared length, and SHA-256. Writes
use `If-None-Match: *` so an immutable key cannot be silently overwritten. Responses
and exceptions do not include the endpoint credentials or object key.

## Stage environment contract

The adapter fails closed unless endpoint, access/secret keys, all three bucket names,
path-style mode, and the namespace are configured. Plain HTTP is accepted only for
the explicitly enabled `stage.devfor.link` storage host or Stage's `minio:9000`
service, with `WEACT_DATA_SCOPE=weact-new`, `WEACT_ALLOW_STAGE_HTTP=1`, and
`WEACT_S3_KEY_PREFIX=weact-new/`. Stage stack environment already supplies these
values; this checkpoint does not change deployment configuration.

## Not connected yet

This is a storage primitive, not a complete media flow. The Next CMS still needs
WP-independent media manifest reads/writes, authorization and owner checks, upload
processing/variant generation, database migrations and adapters, media routes, and
public cache/revocation behavior. No Stage bucket was contacted and no schema,
route, or deployment was changed here. Fake transport tests exercise the adapter
contract only; the real Stage S3 endpoint, credentials, bucket permissions, and
preserved object inventory still require an approved external qualification window.
