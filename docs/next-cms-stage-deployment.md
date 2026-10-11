# Next-only Stage deployment contract

`compose.deploy.yaml` is the canonical Portainer stack. It builds and serves the full `weact-new.devfor.link` host with the Next.js CMS service. The canonical file has no WordPress, PHP-FPM, nginx proxy, WP-CLI, MariaDB connection, or legacy path router. Existing shared infrastructure remains external to this stack.

This is the desired Compose configuration; it is **not the current Stage deployment**. The 2026-10-12 read-only Portainer audit found Stack #38 pinned to `next-cms-cp497-stage-readonly`; its stored Compose file defines `wordpress`, `nginx`, and `wpcli`. The live `next-cms` container is path-routed separately and has neither a PostgreSQL URL nor MinIO credentials or network attachment. An HTTP check returned HTML from `/` and `/public/stories`, HTML instead of the Next JSON readiness response at `/api/health/ready`, and 404 from `/admin/login`; the Next router labels only cover selected paths, not the full host. The shared PostgreSQL 18 service initially had no `weact` database. Devin created the empty `weact` database on 2026-10-12 through the `staging` Infisical environment; it is owned by `postgres`, has UTF-8 encoding, contains no user schemas, and has no dedicated CMS role yet. No Stage migration or data import has been applied.

An additional read-only recheck on 2026-10-12 could not refresh the Portainer inventory: the available Portainer token returned HTTP 401 from the attempted endpoint, and the `stage` environment slug was not the correct Infisical environment. Devin confirmed the database creation using the `staging` environment. A verified PostgreSQL TLS connection to the shared Stage host failed because the server does not support SSL. Unauthenticated GETs from this execution environment to `/`, `/admin/login`, `/api/health/ready`, and `/public/stories` all returned HTTP 403, so they are not browser acceptance evidence. No migration, data write, or deployment has been attempted. Before continuing the Stage cutover, verify current Portainer access and provide a certificate-verified PostgreSQL endpoint (or approve a narrowly scoped internal-network transport policy).

The Next application has PostgreSQL-backed account/permission management, login/session/logout, animal list/detail/history/name/state management, and save-only editing for imported legacy articles. Its editor supports Next-owned draft media uploads. Public animal photos use the existing PostgreSQL/MinIO catalog only after session, `animals.view`, animal-version, and publication-rights checks. Private or pending animal-photo review is not represented by the current source schema. Legacy article-photo URLs remain pending references until exact object keys, asset versions, and publication rights are imported. Stage has not received these changes or any migrations. Do not cut over the host until the database/TLS/access, MinIO, import, and public/admin qualification gates below are complete.

### Content migration evidence

The latest read-only comparison against the Stage WordPress identity metadata found 655 existing article identities matched to the Agy collection, preserving their current UUIDs and URLs. There are 26 title differences to reconcile. Another 200 Agy collection records have no matching WordPress identity row (81 board 16, 21 board 7, and 98 board 8). These unmatched rows are prepared with UUIDv5 identifiers derived from their canonical source URLs, no WordPress post ID, and draft status. An offline validation of the 855 prepared collection records found 7,071 media URLs; it retained 6,662 article photo URLs as pending references and ignored 409 known shared board UI icons/placeholders. No WordPress post IDs, MinIO keys, or media rights are invented. The current manifest schema requires affirmative media rights and existing derivative object keys before an image can be published.

## Required Portainer stack environment

| Variable | Value/requirement |
| --- | --- |
| `WEACT_CMS_DATABASE_URL` | URL for database `weact`; use `sslmode=verify-full`, or use `sslmode=disable` only with host `postgres`, the `postgres-shared` Docker network, and the explicit opt-in below |
| `WEACT_CMS_PG_INTERNAL_PLAINTEXT` | Keep `0` by default; set to `1` only when the database URL uses host `postgres` on the trusted shared Docker network because the Stage PostgreSQL service has TLS disabled |
| `WEACT_CMS_PUBLIC_ORIGIN` | `https://weact-new.devfor.link` |
| `WEACT_CMS_NATIVE_CLIENT_WRITES_ENABLED` | `0` by default; set to `1` only after the reviewed account import and native admin acceptance |
| `WEACT_S3_ACCESS_KEY`, `WEACT_S3_SECRET_KEY` | Stage MinIO credentials scoped to WEACT storage |
| `WEACT_S3_BUCKET_STAGING` | Stage upload staging bucket |
| `WEACT_S3_BUCKET_ORIGINALS` | Existing originals bucket |
| `WEACT_S3_BUCKET_DERIVATIVES` | Existing derivatives bucket |

The app receives the in-network MinIO endpoint `http://minio:9000`, path style, `weact-new/` key prefix, and the explicit Stage HTTP allowance. PostgreSQL uses the externally supplied connection URL and the existing `postgres-shared` network. The runtime accepts plaintext PostgreSQL only for the exact service host `postgres` and only when the Portainer variable is explicitly set to `1`; all other non-TLS database URLs remain rejected. Prefer verified TLS when the Stage service supports it. The Compose file creates no databases, roles, buckets, volumes, or Docker bridges. Search uses the shared OpenSearch network and defaults to `http://opensearch-nori:9200`.

The app's generic write gate is literal `WEACT_CMS_WRITE_ENABLED=0` and `WEACT_CMS_WRITE_SCOPE=disabled`; these values do not follow Portainer overrides. Native client-account mutations have a separate `WEACT_CMS_NATIVE_CLIENT_WRITES_ENABLED` gate, which defaults to `0` and remains disabled until the reviewed account import and admin acceptance are complete. No DB or MinIO credentials are exposed to the browser.

## Routing and runtime

In the canonical file, Traefik sends the complete configured host to Next on port `3000`, with the existing TLS resolver, CrowdSec/rate-limit/Sablier middleware, shared networks, and Sablier group. Both the image and Compose healthchecks now call `/api/health/ready`; this requires the dedicated `weact` database and every checked-in migration table. It does not establish MinIO permissions, account import correctness, rights approval, or content completeness. The current Stage Next container still uses its old liveness healthcheck, so this change is not active there until the canonical stack is deployed.

Compose verification uses synthetic values only and creates no infrastructure:

```sh
.venv/bin/python -m unittest tests.test_deployment_contract tests.test_next_cms_deployment_contract
docker compose --env-file /path/to/controlled-stack.env -f compose.deploy.yaml config --quiet
```

Do not publish the expanded `config` output: it includes injected secrets. Before cutover, create the least-privilege CMS account, attach Next to the shared PostgreSQL and existing MinIO services, apply the guarded migrations, and run reviewed account plus UUID/source-identity/media-rights imports. Use PostgreSQL TLS with full certificate verification when enabled; while the Stage PostgreSQL service has TLS off, plaintext is permitted only over the exact shared Docker network and internal `postgres` service name via the explicit opt-in above. Resolve the 26 matched-title differences and keep the 200 unmatched collected rows as drafts until reviewed. Then qualify native login, account/permission changes, animal workflows and approved photo reads, legacy-article draft saves, owned-draft media upload/read, public article and search routes, readiness healthcheck, and the full-host Traefik route on Stage. The 2026-10-12 audit confirmed the live Next container has none of the required database or MinIO settings. Retain the existing WordPress data volume and services through qualification; remove the WordPress/PHP/nginx services only after the Next-only stack is serving and passes these checks.

## Migration artifacts

`compose.deploy.yaml` is the only supported WEACT application stack file. Configure the existing Portainer stack from this file alone, with no additional Compose files. The former WordPress-plus-Next transition overlays and Portainer planners have been removed so they cannot restore the retired PHP/nginx path or route traffic through the old service.
