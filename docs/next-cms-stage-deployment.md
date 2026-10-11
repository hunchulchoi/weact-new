# Next-only Stage deployment contract

`compose.deploy.yaml` is the canonical Portainer stack. It builds and serves the full `weact-new.devfor.link` host with the Next.js CMS service. The canonical file has no WordPress, PHP-FPM, nginx proxy, WP-CLI, MariaDB connection, or legacy path router. Existing shared infrastructure remains external to this stack.

This is the desired Compose configuration; it is **not the current Stage deployment**. The 2026-10-12 Portainer audit found Stack #38 pinned to `next-cms-cp497-stage-readonly`; its stored Compose file defines `wordpress`, `nginx`, and `wpcli`. The live `next-cms` container is path-routed separately and has neither a PostgreSQL URL nor MinIO credentials or network attachment. An HTTP check returned HTML from `/` and `/public/stories`, HTML instead of the Next JSON readiness response at `/api/health/ready`, and 404 from `/admin/login`; the Next router labels only cover selected paths, not the full host. Devin created the empty `weact` database on 2026-10-12 through the `staging` Infisical environment. On 2026-10-12, after rechecking Portainer access using the Infisical `dev` credentials, we applied the checked-in 16 additive migrations to that database through the existing `postgres_default` Docker network. All 16 remote migration checksums match the local files. The resulting `weact_cms` schema has 23 tables, including five seeded board layouts. Its owner role is `NOLOGIN`, `NOSUPERUSER`, and `NOCREATEROLE`. No customer content, identity, account, or media data has been imported, and the Next-only stack has not been deployed.

An earlier recheck on 2026-10-12 returned HTTP 401 from Portainer because it used the wrong Infisical environment context; a subsequent retry using the existing Infisical `dev` Portainer credentials succeeded. The shared PostgreSQL service does not support TLS. The app therefore permits plaintext only for service host `postgres` on `postgres_default` with the explicit `WEACT_CMS_PG_INTERNAL_PLAINTEXT=1` opt-in. Unauthenticated GETs from this execution environment to `/`, `/admin/login`, `/api/health/ready`, and `/public/stories` returned HTTP 403 at the time of that check, so they are not browser acceptance evidence. The migration checkpoint is complete, but application connectivity, imports, and deployment remain unverified.

The Next application has PostgreSQL-backed account/permission management, login/session/logout, animal list/detail/history/name/state management, and save-only editing for imported legacy articles. Its editor supports Next-owned draft media uploads. Public animal photos use the existing PostgreSQL/MinIO catalog only after session, `animals.view`, animal-version, and publication-rights checks. Private or pending animal-photo review is not represented by the current source schema. Legacy article-photo URLs remain pending references until exact object keys, asset versions, and publication rights are imported. Stage now has the additive `weact_cms` schema, but the deployed application has not received these code changes or connection settings. Do not cut over the host until the database access, MinIO, import, and public/admin qualification gates below are complete.

### Content migration evidence

The latest read-only comparison against the Stage WordPress identity metadata found 655 existing article identities matched to the Agy collection, preserving their current UUIDs and URLs. There are 26 title differences to reconcile. Another 200 Agy collection records have no matching WordPress identity row (81 board 16, 21 board 7, and 98 board 8). These unmatched rows are prepared with UUIDv5 identifiers derived from their canonical source URLs, no WordPress post ID, and draft status. An offline validation of the 855 prepared collection records found 7,071 media URLs; it retained 6,662 article photo URLs as pending references and ignored 409 known shared board UI icons/placeholders. No WordPress post IDs, MinIO keys, or media rights are invented. The current manifest schema requires affirmative media rights and existing derivative object keys before an image can be published.

## Required Portainer stack environment

| Variable | Value/requirement |
| --- | --- |
| `WEACT_CMS_DATABASE_URL` | URL for database `weact`; use `sslmode=verify-full`, or use `sslmode=disable` only with host `postgres`, the existing `postgres_default` Docker network, and the explicit opt-in below |
| `WEACT_CMS_PG_INTERNAL_PLAINTEXT` | Keep `0` by default; set to `1` only when the database URL uses host `postgres` on `postgres_default` because the Stage PostgreSQL service has TLS disabled |
| `WEACT_CMS_PUBLIC_ORIGIN` | `https://weact-new.devfor.link` |
| `WEACT_CMS_NATIVE_CLIENT_WRITES_ENABLED` | `0` by default; set to `1` only after the reviewed account import and native admin acceptance |
| `WEACT_S3_ACCESS_KEY`, `WEACT_S3_SECRET_KEY` | Stage MinIO credentials scoped to WEACT storage |
| `WEACT_S3_BUCKET_STAGING` | Stage upload staging bucket |
| `WEACT_S3_BUCKET_ORIGINALS` | Existing originals bucket |
| `WEACT_S3_BUCKET_DERIVATIVES` | Existing derivatives bucket |

The app receives the in-network MinIO endpoint `http://minio:9000`, path style, `weact-new/` key prefix, and the explicit Stage HTTP allowance. PostgreSQL uses the externally supplied connection URL and the existing `postgres_default` network. The runtime accepts plaintext PostgreSQL only for the exact service host `postgres` and only when the Portainer variable is explicitly set to `1`; all other non-TLS database URLs remain rejected. Prefer verified TLS when the Stage service supports it. The Compose file creates no databases, roles, buckets, volumes, or Docker bridges. Search uses the shared OpenSearch network and defaults to `http://opensearch-nori:9200`.

The app's generic write gate is literal `WEACT_CMS_WRITE_ENABLED=0` and `WEACT_CMS_WRITE_SCOPE=disabled`; these values do not follow Portainer overrides. Native client-account mutations have a separate `WEACT_CMS_NATIVE_CLIENT_WRITES_ENABLED` gate, which defaults to `0` and remains disabled until the reviewed account import and admin acceptance are complete. No DB or MinIO credentials are exposed to the browser.

## Routing and runtime

In the canonical file, Traefik sends the complete configured host to Next on port `3000`, with the existing TLS resolver, CrowdSec/rate-limit/Sablier middleware, shared networks, and Sablier group. Both the image and Compose healthchecks now call `/api/health/ready`; this requires the dedicated `weact` database and every checked-in migration table. It does not establish MinIO permissions, account import correctness, rights approval, or content completeness. The current Stage Next container still uses its old liveness healthcheck, so this change is not active there until the canonical stack is deployed.

Compose verification uses synthetic values only and creates no infrastructure. The Stage database migrations were applied separately through Portainer's existing PostgreSQL container after checksum verification; Compose itself remains free of DDL and infrastructure creation:

```sh
.venv/bin/python -m unittest tests.test_deployment_contract tests.test_next_cms_deployment_contract
docker compose --env-file /path/to/controlled-stack.env -f compose.deploy.yaml config --quiet
```

Do not publish the expanded `config` output: it includes injected secrets. Before cutover, create a least-privilege login role for the CMS app, grant only the required table and sequence access, attach Next to the shared PostgreSQL and existing MinIO services, and run reviewed account plus UUID/source-identity/media-rights imports. Use PostgreSQL TLS with full certificate verification if enabled; while the Stage PostgreSQL service has TLS off, plaintext is permitted only over the exact shared Docker network and internal `postgres` service name via the explicit opt-in above. The existing `weact_cms` owner role remains `NOLOGIN`; it is not the runtime account. Resolve the 26 matched-title differences and keep the 200 unmatched collected rows as drafts until reviewed. Then qualify native login, account/permission changes, animal workflows and approved photo reads, legacy-article draft saves, owned-draft media upload/read, public article and search routes, readiness healthcheck, and the full-host Traefik route on Stage. The 2026-10-12 audit confirmed the live Next container has none of the required database or MinIO settings. Retain the existing WordPress data volume and services through qualification; remove the WordPress/PHP/nginx services only after the Next-only stack is serving and passes these checks.

## Migration artifacts

`compose.deploy.yaml` is the only supported WEACT application stack file. Configure the existing Portainer stack from this file alone, with no additional Compose files. The former WordPress-plus-Next transition overlays and Portainer planners have been removed so they cannot restore the retired PHP/nginx path or route traffic through the old service.
