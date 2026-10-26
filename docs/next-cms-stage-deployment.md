# Next-only Stage deployment contract

`compose.deploy.yaml` is the canonical Portainer stack. It builds and serves the full `weact-new.devfor.link` host with the Next.js CMS service. The canonical file has no WordPress, PHP-FPM, nginx proxy, WP-CLI, MariaDB connection, or legacy path router. Existing shared infrastructure remains external to this stack.

## Current Stage status (2026-10-12 cutover)

Canonical stack is Portainer **#48** `weact-new`, Git ref `refs/heads/agent/native-client-management-writes`, Compose `compose.deploy.yaml`, service `next-cms` only. Live containers: `/weact-new-next-cms-1` (healthy). WordPress/nginx/wpcli services removed. Volume `weact-new_wp_data` retained for rollback (not deleted).

HTTPS smoke after cutover: `/`, `/public/stories`, `/public/animals`, `/admin/login`, `/api/health/ready` → 200 Next (no `wp-content`). Candidate host `weact-next.devfor.link` may remain until DNS/stack cleanup.

Public read models in PostgreSQL `weact` (counts at cutover): catalog 855 (published 629), animals 155 published, pages 4 published, content_media 1194 (`rights_status=pending`, text-only public), animal_media 0.

## Required Portainer stack environment

| Variable | Value/requirement |
| --- | --- |
| `WEACT_CMS_DATABASE_URL` | URL for database `weact`; Stage shared postgres uses `sslmode=disable` + host `postgres` |
| `WEACT_CMS_PG_INTERNAL_PLAINTEXT` | `1` when using Stage internal `sslmode=disable` (required; dynamic env key) |
| `WEACT_CMS_PUBLIC_ORIGIN` | `https://weact-new.devfor.link` |
| `WEACT_S3_ACCESS_KEY`, `WEACT_S3_SECRET_KEY` | Stage MinIO credentials scoped to WEACT storage |
| `WEACT_S3_BUCKET_STAGING` | Stage upload staging bucket |
| `WEACT_S3_BUCKET_ORIGINALS` | Existing originals bucket |
| `WEACT_S3_BUCKET_DERIVATIVES` | Existing derivatives bucket |

The app receives the in-network MinIO endpoint `http://minio:9000`, path style, `weact-new/` key prefix, and the explicit Stage HTTP allowance. PostgreSQL uses the externally supplied connection URL. The Compose file creates no databases, buckets, volumes, or Docker bridges. Search uses the shared OpenSearch network and defaults to `http://opensearch-nori:9200`.

The app's generic write gate is literal `WEACT_CMS_WRITE_ENABLED=0` and `WEACT_CMS_WRITE_SCOPE=disabled`; these values do not follow Portainer overrides. No DB or MinIO credentials are exposed to the browser.

## Routing and runtime

Traefik sends the configured host to Next on port `3000`, with the existing TLS resolver, CrowdSec/rate-limit/Sablier middleware, shared networks, and Sablier group. Image and Compose healthchecks call `/api/health/ready` (dedicated `weact` database + checked-in migration tables).

Compose verification uses synthetic values only and creates no infrastructure:

```sh
.venv/bin/python -m unittest tests.test_deployment_contract tests.test_next_cms_deployment_contract
docker compose --env-file /path/to/controlled-stack.env -f compose.deploy.yaml config --quiet
```

Do not publish the expanded `config` output: it includes injected secrets.

## Migration artifacts / archives

`compose.deploy.yaml` is the canonical application stack file; the current Git deployment uses `compose.candidate.yaml`. The application image contains only the standalone Next runtime. Retired PHP runtime, exporters and harnesses have been removed from main; historical versions remain in Git.


## 2026-10-26 Node.js 보안 패치

빌드와 실행 이미지를 `node:24.22.1-bookworm-slim` 및 공식 다이제스트 `sha256:55fb5f5a527ea2c5c4a95f963e48ef90aa38c7b346054fdc8ee9957a2b55d205`로 함께 갱신했다. 기존 `npm ci --ignore-scripts`, 실행 사용자, 헬스체크와 애플리케이션 코드는 유지한다. 운영 대상은 Portainer `weact-next-git`의 `compose.candidate.yaml`이다.


### 2026-10-26 추가 의존성 보안 패치

Next.js 16.4.3, sanitize-html 2.18.1 및 호환 범위의 undici 보안 패치를 잠금 파일에 반영했다. npm audit 전체(개발 의존성 포함) 0건을 확인했다. 실제 배포 빌드·기동 확인은 Portainer 재배포 후 기록한다.
