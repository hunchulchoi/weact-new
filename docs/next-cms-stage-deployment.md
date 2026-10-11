# Next-only Stage deployment contract

`compose.deploy.yaml` is the canonical Portainer stack. It builds and serves the full `weact-new.devfor.link` host with the Next.js CMS service. The canonical file has no WordPress, PHP-FPM, nginx proxy, WP-CLI, MariaDB connection, or legacy path router. Existing shared infrastructure remains external to this stack.

This is the desired Compose configuration; it is **not the current Stage deployment**. The 2026-10-12 read-only Portainer audit found that Stack #38's stored file still defines `wordpress`, `nginx`, and `wpcli`; the live `next-cms` container is path-routed separately and has neither a PostgreSQL URL nor MinIO credentials or network attachment. The shared `/postgres` PostgreSQL 18 instance reports SSL off and has no `weact` database. No Stage migration or data import has been applied.

The Next application already has PostgreSQL-backed sessions, owned drafts/publication/media, public content readers, and Nori-based search. Client account and permission screens are still disconnected from the new store; legacy attachment routes fail closed until identity and rights manifests exist. Content import and publication remain gated on source identity and explicit media-rights evidence. Do not cut over the host until the database/TLS/access, MinIO, import, and public/admin qualification gates below are complete.

## Required Portainer stack environment

| Variable | Value/requirement |
| --- | --- |
| `WEACT_CMS_DATABASE_URL` | URL for database `weact` with `sslmode=verify-full` |
| `WEACT_CMS_PUBLIC_ORIGIN` | `https://weact-new.devfor.link` |
| `WEACT_S3_ACCESS_KEY`, `WEACT_S3_SECRET_KEY` | Stage MinIO credentials scoped to WEACT storage |
| `WEACT_S3_BUCKET_STAGING` | Stage upload staging bucket |
| `WEACT_S3_BUCKET_ORIGINALS` | Existing originals bucket |
| `WEACT_S3_BUCKET_DERIVATIVES` | Existing derivatives bucket |

The app receives the in-network MinIO endpoint `http://minio:9000`, path style, `weact-new/` key prefix, and the explicit Stage HTTP allowance. PostgreSQL uses the externally supplied connection URL. The Compose file creates no databases, buckets, volumes, or Docker bridges. Search uses the shared OpenSearch network and defaults to `http://opensearch-nori:9200`.

The app's generic write gate is literal `WEACT_CMS_WRITE_ENABLED=0` and `WEACT_CMS_WRITE_SCOPE=disabled`; these values do not follow Portainer overrides. No DB or MinIO credentials are exposed to the browser.

## Routing and runtime

In the canonical file, Traefik sends the complete configured host to Next on port `3000`, with the existing TLS resolver, CrowdSec/rate-limit/Sablier middleware, shared networks, and Sablier group. Both the image and Compose healthchecks now call `/api/health/ready`; this requires the dedicated `weact` database and every checked-in migration table. It does not establish MinIO permissions, account import correctness, rights approval, or content completeness. The current Stage Next container still uses its old liveness healthcheck, so this change is not active there until the canonical stack is deployed.

Compose verification uses synthetic values only and creates no infrastructure:

```sh
.venv/bin/python -m unittest tests.test_deployment_contract tests.test_next_cms_deployment_contract
docker compose --env-file /path/to/controlled-stack.env -f compose.deploy.yaml config --quiet
```

Do not publish the expanded `config` output: it includes injected secrets. Before cutover, provide a PostgreSQL TLS endpoint with full certificate verification, create the dedicated database and least-privilege CMS account, attach Next to that database and the existing MinIO service, apply the guarded migrations, and run approved UUID/source-identity/media-rights imports. Then qualify login, draft editing, image upload/read, public article and search routes, and the full-host Traefik route on Stage. The 2026-10-12 audit confirmed that the current Next container has none of the required DB or MinIO settings; existing WordPress data volumes must be retained through qualification.

## Migration artifacts

`compose.deploy.yaml` is the only supported WEACT application stack file. Configure the existing Portainer stack from this file alone, with no additional Compose files. The former WordPress-plus-Next transition overlays and Portainer planners have been removed so they cannot restore the retired PHP/nginx path or route traffic through the old service.
