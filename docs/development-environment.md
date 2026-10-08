# 개발 환경 (WK158999-2) — stage 전환 후

담당 Devin c344. 로컬 DB/MinIO는 제거됐고 `stage.devfor.link`의 MariaDB/S3를
사용한다. 로컬에서 실행되는 것은 wordpress/nginx/wpcli 컨테이너뿐이다.
외부 계정 연동은 `.env`의 stage 자격증명을 사용하며 값은 출력하지 않는다.

## 구성 (stage 모드)

| 서비스 | 이미지(digest 고정) | 역할 |
|---|---|---|
| wordpress | `wordpress@sha256:6fcaca60…b933309` (7.1.3, PHP 8.2-fpm) | stage MariaDB·stage S3 사용 |
| nginx | `nginx@sha256:a8b39bd9…c87d236` (1.28-alpine) | `127.0.0.1:${WEBPORT}` → 80 (기본 18080) |
| wpcli | `wordpress@sha256:b99fac44…e06ef775` (WP-CLI 2.12.0, PHP 8.2) | `wp` 실행용 1회성 컨테이너 |

- 제거된 로컬 서비스: `db`, `minio`, `minio-init` (이전 `weact-local` 프로젝트의
  컨테이너·named volume은 디스크에 보존, 삭제하지 않음).
- compose 프로젝트명 `weact-stage` — `weact-stage_wp_data`는 새 볼륨이라
  wp-config.php가 새 env로 생성되어 `weactnew_` 테이블 prefix를 사용한다.
- wordpress·wpcli는 repo 전체를 `/workspace:ro`로 mount한다. 플러그인은
  `WEACT_SCHEMA_PATH=/workspace/db/schema.sql`의 후보 DDL을 읽어
  `{wp_prefix}weact_`(= `weactnew_weact_`) 테이블을 설치한다.
- 공개 포트는 `127.0.0.1`만 바인딩. stage DB(3306)·S3(HTTP)는 outbound 전용.
- `docker/php/uploads.ini`는 앱 FPM의 upload20MiB/post22MiB와 memory256MiB/
  실행120초 상한을 설정한다. 기본 PHP upload2M/post8M 계약 실패를 회귀 테스트로 확인 후 보정.

## 명령

```sh
bash scripts/dev/up.sh   # stage 접속 확인 → wordpress/nginx 기동 → WP 설치(멱등)
                         # → weact-core 플러그인/weact 테마 활성화
.venv/bin/python -m unittest discover -s tests -p 'test_environment.py' -v
docker compose --env-file .env --env-file .env.runtime -f compose.yaml ps
docker compose --env-file .env --env-file .env.runtime -f compose.yaml run --rm -T wpcli <wp args>
```

compose 명령에는 반드시 두 env 파일을 함께 지정한다. 변수는 `${VAR:?}` 필수
표기라 지정하지 않으면 실패한다. `.env.local`(구 로컬 모드)은 사용하지 않는다.

## 환경 변수 명세

`.env`(기존, 수정하지 않음)가 제공: `DB_HOST/DB_PORT/DB_NAME/DB_USER/DB_PASSWORD`,
`DATABASE_URL`, `S3_ENDPOINT/S3_BUCKET/S3_ACCESS_KEY/S3_SECRET_KEY/S3_REGION/S3_FORCE_PATH_STYLE`,
`PLANE_PROJECT`. 값은 출력·로그에 남기지 않는다.

`.env.runtime`(up.sh가 umask 077로 생성, Git 제외):

| 키 | 용도 |
|---|---|
| WP_ADMIN_USER / WP_ADMIN_PASSWORD / WP_ADMIN_EMAIL | stage WP 설치 관리자(난수 생성) |
| WEBPORT | nginx loopback 바인딩 포트(기본 18080 — localhost:18080 앱 계약) |

wordpress·wpcli 공통 계약 env: `WEACT_DATA_SCOPE=weact-new`,
`WEACT_SCHEMA_PATH=/workspace/db/schema.sql`, `WEACT_HTTP_PORT=$WEBPORT`,
`WEACT_S3_ENDPOINT=$S3_ENDPOINT`, `WEACT_S3_ACCESS_KEY/SECRET_KEY`(.env S3_*),
`WEACT_S3_BUCKET`=`S3_BUCKET`(기존 버킷 공유), `WEACT_S3_BUCKET_{STAGING,ORIGINALS,DERIVATIVES}`
= 같은 버킷, `WEACT_S3_KEY_PREFIX=weact-new/`, `WEACT_S3_REGION`,
`WEACT_S3_FORCE_PATH_STYLE`, `WEACT_ALLOW_STAGE_HTTP=1`.
두 서비스 모두 `WP_ENVIRONMENT_TYPE=staging`과 동일한 `WORDPRESS_CONFIG_EXTRA`
(staging/`WP_HOME`/`WP_SITEURL`)를 받는다 — wp-config.php는 env를 eval하는
docker 템플릿이라 wpcli env 누락 시 `wp_get_environment_type()`이
`production`으로 떨어진다.

## Red → Green 기록

### 로컬 단계 (2026-10-08, 완료)

- Red: up.sh 부재로 FAILED (errors=1). Green: 로컬 스택 8 tests OK.
- MinIO는 `bitnamilegacy` digest 고정 사용(upstream Hub/quay 배포 중단).
- 세부 이력은 git/Plane 기록 참조.

### stage 전환 (2026-10-08)

- Red: stage 계약 테스트 작성 + compose를 stage 형태로 전환한 뒤 구 up.sh 실행 →
  제거된 `db` 서비스 참조·stage env 부재로 `FAILED (errors=1)`. 로컬 자원 미기동.
- 접속 가드: up.sh는 어떤 기동·설치 전에 `DB_HOST`가 정확히
  `stage.devfor.link`인지, `S3_ENDPOINT`가 `http(s)://stage.devfor.link`인지
  검사한다(scheme 필수, 포트 미기재 시 http=80·https=443, 숫자 검증 후
  `nc -z -w` 도달 확인). 다른 호스트·무scheme·비숫자 포트는 즉시 거부한다.
  값 자체는 출력하지 않는다.
- 전환 이슈: (1) macOS bash에서 `/dev/tcp` probe가 SIGKILL → `nc -z -w`로 교체,
  (2) 구 weact-local nginx가 18080 점유 → stop 후 해소(volume 보존),
  (3) 신규 프로젝트에서 nginx가 wordpress DNS alias보다 먼저 올라 1회 emerg →
  `unless-stopped` 재기동으로 회복, (4) `wp core install`의 uploads mkdir
  경고 → up.sh에서 `wp-content/uploads` 생성·소유권 보정 추가.
- Green (2026-10-08): `Ran 6 tests in 15.908s — OK`.
  - test_01 실행 서비스가 wordpress/nginx뿐 + 루프백 바인딩 + weact* db/minio
    컨테이너 미실행, test_02 nginx 경유 200, test_03 WORDPRESS_DB_HOST=
    stage.devfor.link + `wp db query SELECT 1` 실연결, test_04 기존 stage 버킷
    익명 GET 403, test_05 env=`staging`·prefix=`weactnew_`·scope=`weact-new`,
    test_06 up.sh 재실행 멱등.
- stage DB에 `weactnew_` prefix로 WP가 설치되고 weact-core/weact가 active이다.

## 제약·메모

- stage 원격 자원에 대한 재시작·삭제·버킷 정책 변경·기존 테이블 변경은 하지
  않는다. 테스트는 메타데이터/연결/익명 거절 수준으로 제한한다.
- `wp-content/plugins/weact-core`, `wp-content/themes/weact`는 Codex 소유 —
  compose는 두 경로만 bind mount하며 빈 파일을 만들지 않는다.
- 플러그인/테마가 설치되어 있으면 활성화, 없으면 "waiting for bootstrap" 출력.
- 로컬 MinIO 결과와 stage S3 결과는 별개로 기록한다. 운영에는 MinIO를 두지 않는다.
- `docker/minio-init.sh`는 로컬 모드 잔재로 보존(현재 compose가 참조하지 않음).
- 비밀은 `.env`/`.env.runtime`에만 있고 소스·로그·이미지에 포함하지 않는다.
