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

Objects are written without a public ACL or public URL. Deployment bucket policies
must keep originals and derivatives private; the public CMS photo handlers proxy only
published, authorized derivative manifests. Anonymous object-store GETs are not part of
the application delivery path.

## Endpoint environment contract

The adapter fails closed unless endpoint, access/secret keys, all three bucket names,
path-style mode, and the namespace are configured. Plain HTTP is accepted only for
the explicitly enabled `stage.devfor.link` storage host or Stage's `minio:9000`
service, with `WEACT_DATA_SCOPE=weact-new`, `WEACT_ALLOW_STAGE_HTTP=1`, and
`WEACT_S3_KEY_PREFIX=weact-new/`. Stage stack environment already supplies these
values; this checkpoint does not change deployment configuration. HTTPS endpoints are
limited to the Stage host, AWS S3 service endpoints (`s3.amazonaws.com`, regional,
legacy regional, or dual-stack), and Cloudflare R2 account endpoints
(`<32-character-hex-account-id>.r2.cloudflarestorage.com`). Non-default ports,
credentials in the URL, paths, query strings, and fragments are rejected. AWS S3 and R2
therefore use TLS without enabling the Stage-only HTTP exception; R2's `auto` region is
valid. Path-style requests remain enabled for both providers.

## Not connected yet

This is a storage primitive, not a complete media flow. Fake transport tests exercise
the adapter contract only; they do not establish AWS S3 or R2 connectivity, credentials,
bucket permissions, CORS, multipart behavior, CDN behavior, or object inventory. Those
require a separate approved external qualification window.
