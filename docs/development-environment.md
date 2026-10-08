# 로컬 재현 환경 (WK158999-2)

작성 2026-10-08 · 담당 Devin c344. Docker Compose 기반 WordPress + MariaDB +
Nginx + MinIO 재현 환경. 외부 계정 없이 localhost에서만 동작한다.

## 구성

| 서비스 | 이미지(digest 고정) | 역할 |
|---|---|---|
| db | `mariadb@sha256:70cc072b…c1338b` (11.4.13) | utf8mb4 DB, root 비밀번호는 무작위 생성 |
| wordpress | `wordpress@sha256:6fcaca60…b933309` (7.1.3, PHP 8.2-fpm) | CMS, FPM 9000(비공개) |
| nginx | `nginx@sha256:a8b39bd9…c87d236` (1.28-alpine) | `127.0.0.1:${WEACT_HTTP_PORT}` → 80 |
| minio | `bitnamilegacy/minio@sha256:451fe685…1a349c` (MinIO 2025.5.24) | `127.0.0.1:${WEACT_S3_PORT}` → 9000, console → 9001 |
| minio-init | `bitnamilegacy/minio-client@sha256:00dcc4e5…a87b511` (mc 2025.05.21) | 버킷·정책·앱 키 1회성 초기화 |
| wpcli | `wordpress@sha256:b99fac44…e06ef775` (WP-CLI 2.12.0, PHP 8.2) | `wp` 실행용 1회성 컨테이너 |

- named volumes: `db_data`, `wp_data`, `minio_data`
- wordpress·wpcli는 repo 전체를 `/workspace:ro`로 mount한다. 플러그인은
  `WEACT_SCHEMA_PATH=/workspace/db/schema.sql`의 후보 DDL을 읽어
  `{wp_prefix}weact_` 테이블을 설치하고, fixture는 `/workspace/fixtures/`에서 읽는다.
- 공개 포트는 모두 `127.0.0.1`에만 바인딩. db/wordpress는 포트 미공개.
- 기본 포트 18080/19000/19001 (호스트의 8080·9000·9001이 다른 스택이 점유 중이라 변경 가능하게 env화).
- MinIO는 개발/테스트 전용. 운영 S3/R2 검증은 별도이며 운영에 MinIO를 두지 않는다.

## 명령

```sh
bash scripts/dev/up.sh                 # 한 번에 기동+초기화+WP 설치 (멱등)
.venv/bin/python -m unittest discover -s tests -p 'test_environment.py' -v
docker compose --env-file .env.local -f compose.yaml ps
docker compose --env-file .env.local -f compose.yaml down      # 중지
docker compose --env-file .env.local -f compose.yaml down -v   # 데이터까지 초기화
docker compose --env-file .env.local -f compose.yaml run --rm -T wpcli <wp args>
```

반드시 `--env-file .env.local`을 지정한다. compose의 변수는 `${VAR:?}` 필수
표기라 지정하지 않으면 실패하며, 기존 `.env`를 읽지 않는다.

## 환경 변수 명세 (.env.local, Git 제외)

`up.sh`가 없으면 umask 077로 생성한다. 값은 출력하지 않는다.

| 키 | 용도 |
|---|---|
| MARIADB_USER / MARIADB_PASSWORD | wordpress DB 계정 (DB `wordpress`에 full grant) |
| MINIO_ROOT_USER / MINIO_ROOT_PASSWORD | MinIO 관리자 (init/테스트 전용, 앱 미사용) |
| MINIO_APP_ACCESS_KEY / MINIO_APP_SECRET_KEY | 3개 버킷 한정 RW 정책의 앱 자격증명 |
| WP_ADMIN_USER / WP_ADMIN_PASSWORD / WP_ADMIN_EMAIL | wp core install 관리자 |
| S3_BUCKET_STAGING / _ORIGINALS / _DERIVATIVES | 비공개 버킷 `weact-staging`·`weact-originals`·`weact-derivatives` |
| WEACT_HTTP_PORT / WEACT_S3_PORT / WEACT_S3_CONSOLE_PORT | 루프백 바인딩 포트 |

wordpress·wpcli 컨테이너는 플러그인용으로 `WEACT_S3_ENDPOINT=http://minio:9000`,
`WEACT_S3_ACCESS_KEY/SECRET_KEY`(앱 키), `WEACT_S3_BUCKET_*`,
`WEACT_SCHEMA_PATH=/workspace/db/schema.sql`, `WEACT_HTTP_PORT`를 환경변수로 받는다.
두 서비스 모두 `WP_ENVIRONMENT_TYPE=local`과 동일한 `WORDPRESS_CONFIG_EXTRA`
(`local`/`WP_HOME`/`WP_SITEURL`)를 받는다. wp-config.php는 env를 eval하는
docker 템플릿이라 wpcli env가 없으면 `wp_get_environment_type()`이
`production`으로 떨어지므로 두 서비스 env를 항상 동일하게 유지한다.

## Red → Green 기록

- Red (2026-10-08): `tests/test_environment.py` 작성 후 실행 → `scripts/dev/up.sh`
  부재로 `FAILED (errors=1)`.
- 구현 후 최초 기동: (1) 호스트 9000 포트 충돌(classaction-minio) → 포트 env화,
  (2) Docker 디스크 부족으로 MariaDB 초기화 실패 → 미사용 이미지 정리 후 재생성,
  (3) nginx healthcheck가 WP의 302→localhost:18080 리다이렉트를 따라가 실패 →
  전용 `/healthz` 엔드포인트로 교체, (4) plain permalink라 `/wp-json/`이 테마
  HTML을 반환 → `wp rewrite structure '/%postname%/'` 추가, (5) `compose ps
  --format json`이 NDJSON → 파서 보정, (6) `mc anonymous get` 출력이 `private`
  → 단어 허용.
- Green (2026-10-08): 8 tests OK, 24.404s.
  - test_01 루프백 바인딩+healthy, test_02 nginx 경유 WP REST,
    test_02b /workspace mount+WEACT_SCHEMA_PATH·WEACT_HTTP_PORT 계약,
    test_03 버킷 존재+익명 private, test_04 익명 HTTP GET/PUT 403,
    test_05 앱 자격증명 put/get/delete, test_06 db+minio 재시작 후 DB 옵션·객체
    지속, test_07 up.sh 재실행 멱등.

## 제약·메모

- `wp-content/plugins/weact-core`, `wp-content/themes/weact`는 Codex 소유.
  compose는 두 경로만 bind mount한다(없으면 마운트용 빈 디렉터리가 생성되며
  파일은 만들지 않는다). `up.sh`는 플러그인/테마가 설치되어 있으면 활성화하고,
  없으면 "waiting for bootstrap"을 출력하고 넘어간다.
- `weact-core`/`weact` 모두 활성화 확인(2026-10-08). 초기에는 플러그인 미완성으로
  activation이 실패했으며, 부재 시 "waiting for bootstrap"만 남긴다.
- MinIO 이미지: upstream이 Docker Hub/quay 배포를 중단해 `bitnamilegacy`의
  MinIO(AGPL, 동일 서버 바이너리)를 digest 고정해 사용한다.
- 비밀은 `.env.local`에만 있고 소스·로그·이미지·seed에 포함하지 않는다.
  MC_HOST_* 형태로 컨테이너 내부 env에만 주입한다.
- 로컬 MinIO 검증과 실제 S3/R2 연동 검증은 별개다(운영 계정 제공 후 수행).
- 테스트의 재시작 지속성은 `docker compose restart` 기준이다. named volume은
  `down`/`up`에도 유지되며 `down -v`로만 삭제된다.
