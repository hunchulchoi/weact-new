# Next-only Stage deployment contract

`compose.deploy.yaml` is the canonical Portainer stack. It builds and serves the full `weact-new.devfor.link` host with the Next.js CMS service. The canonical file has no WordPress, PHP-FPM, nginx proxy, WP-CLI, MariaDB connection, or legacy path router. Existing shared infrastructure remains external to this stack.

This configuration is **not authorization to deploy or cut over Stage**. The app still has unported admin/public readers that call the legacy source adapter, and the imported content/media identity map is incomplete. A Next-only route could therefore return errors or omit content. Preserve the current Stage deployment until those migrations and the data import are qualified. This work only changes the desired Compose definition; it does not contact or modify Stage.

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

Traefik sends the complete configured host to the Next service on port `3000`, with the existing TLS resolver, CrowdSec/rate-limit/Sablier middleware, shared network, and Sablier group. The local `/api/health/live` check verifies only that Node responds. It does not establish PostgreSQL TLS, database schema readiness, MinIO permissions, authentication, or data completeness.

Compose verification uses synthetic values only and creates no infrastructure:

```sh
.venv/bin/python -m unittest tests.test_deployment_contract tests.test_next_cms_deployment_contract
docker compose --env-file /path/to/controlled-stack.env -f compose.deploy.yaml config --quiet
```

Do not publish the expanded `config` output: it includes injected secrets. Before any cutover, separately complete native replacements for remaining legacy-backed routes, verify PostgreSQL TLS connectivity/schema, prove the UUID/source-identity/media-rights import mapping, and qualify public/admin flows against a Stage copy. Current recorded blockers include Stage PostgreSQL TLS availability and the missing trusted import map.

## Migration artifacts

`compose.deploy.yaml` is the only supported WEACT application stack file. Configure the existing Portainer stack from this file alone, with no additional Compose files. The former WordPress-plus-Next transition overlays and Portainer planners have been removed so they cannot restore the retired PHP/nginx path or route traffic through the old service.
