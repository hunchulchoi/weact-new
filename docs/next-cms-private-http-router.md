# CP390 사설 CMS HTTP 라우터

`scripts/fixtures/next-cms-private-http-router.php`는 소유권을 검증한 WordPress 복사본을 PHP `cli-server`로 실행하는 시험 전용 라우터입니다. 공개 서비스 등록, 배포, 환경 변경, 계정 생성, DB 연결 및 fixture provisioning을 수행하지 않습니다. 일반 PHP CLI/FPM 실행은 고정 오류만 반환합니다.

## 실행 경계

Root가 복사본의 Docker label/UUID/volume/source hash를 먼저 검증하고, `/var/www/html` 복사본과 해당 MU wrapper를 읽기 전용으로 마운트하며 `www-data`로 실행해야 합니다. 이 라우터는 볼륨의 Docker 소유권을 증명하지 않습니다. 실제 실행의 loopback 포트 공개와 전용 네트워크 격리도 caller 책임입니다.

고정 환경:

- `WEACT_NEXT_CMS_PRIVATE_FIXTURE=1`
- `WEACT_NEXT_CMS_PRIVATE_FIXTURE_RUN`: 소문자 UUIDv4
- `WEACT_NEXT_CMS_PRIVATE_FIXTURE_ORIGIN=http://127.0.0.1:18082`
- `WEACT_NEXT_CMS_BRIDGE_ENABLED=1`, `WEACT_DATA_SCOPE=weact-new`
- `WEACT_WORKER_ENABLED=0`, `WEACT_DEMO=0`, `WEACT_SEARCH_HTTP_SERVE_ALLOW=0`
- `WEACT_NEXT_CMS_WRITE_SCOPE=fixture`, 또는 `disabled`와 `WEACT_NEXT_CMS_DRAFT_PILOT_ALLOW=1` 및 같은 UUID의 `WEACT_NEXT_CMS_DRAFT_PILOT_RUN`

이 설정은 작성 권한을 부여하지 않습니다. 기존 native fixture owner/run/grant/TTL/actor 검사와 현재 권한, 거래 및 SQL guard가 그대로 적용됩니다. `WP_ENVIRONMENT_TYPE`가 제공되면 정확히 `staging`만 허용하며, 없으면 실제 WordPress runtime의 staging/prefix 검증을 MU guard에 맡깁니다. staging 값을 새로 만들거나 wp-config를 해석하지 않습니다.

Core를 읽기 전에 `DISABLE_WP_CRON=true`, `WP_DISABLE_FATAL_ERROR_HANDLER=true`, `WP_CACHE=false`를 설정합니다. 이미 정의되었다면 boolean 값까지 동일해야 합니다. 다른 값은 덮어쓰지 않고 거절합니다.

## 고정 파일 검증과 전달

Root 자체와 다음 파일 및 경로 구성요소를 매 요청마다 검사합니다. 실제 경로가 지정 경로와 같고, symlink가 아니며, 읽을 수 있는 일반 파일/디렉터리이고, 실행 UID에서 쓰기가 불가능해야 합니다.

- `/var/www/html/index.php`
- `/var/www/html/wp-admin/admin-post.php`
- `/var/www/html/wp-config.php`
- `/var/www/html/wp-content/mu-plugins/next-cms-private-bootstrap.php`
- `/var/www/html/wp-content/plugins/weact-core/src/CmsPrivateFixtureReadonly.php`
- `/var/www/html/wp-content/plugins/weact-core/src/CmsPrivateFixtureBootstrap.php`

경로 검사만으로 파일 내용의 신뢰나 같은 UID에 의한 경로 교체를 방지하지 못합니다. Root가 검증한 읽기 전용 복사본을 전제로 하며, PHP에 `openat` 기반 파일 namespace sandbox를 추가하지 않습니다. router는 SQL guard를 중복 구현하지 않습니다.

허용 경로:

| 메서드 | 경로 | 허용 쿼리 키 |
|---|---|---|
| GET | `/wp-admin/admin-post.php` | 정확히 `action=weact_cms_session` |
| GET | `/wp-json/weact/v1/next-cms/workspace` | 없음 |
| GET | `/wp-json/weact/v1/next-cms/items` | resource, q, page, perPage, status, sort |
| GET | `/wp-json/weact/v1/next-cms/detail` | resource, id, format |
| GET | `/wp-json/weact/v1/next-cms/media` | resource, id, attachment, uuid, version, sha, variant |
| POST | `/wp-json/weact/v1/next-cms/save` | 없음 |
| POST | `/wp-json/weact/v1/next-cms/create` | 없음 |

쿼리 값의 문서 소유권·권한·본문 계약은 native endpoint가 검증합니다. 라우터는 8192-byte URI, 원래 `REQUEST_URI`/`QUERY_STRING` 일치, UTF-8, 잘못된 percent escape, decoded 중복 키, 배열 키 및 ASCII control을 검증합니다. Percent-encoded 경로, 알 수 없는 키, trailing slash, static 파일, classic admin, uploads 및 wp-config 요청은 404입니다. 알려진 경로의 잘못된 메서드는 405이고 HEAD 본문/Content-Type/Content-Length는 없습니다. 유효한 session은 고정 admin-post, 나머지는 고정 index만 `require`하며 static fallback을 반환하지 않습니다.

`REQUEST_URI`와 쿼리 원문을 변경하지 않습니다. PHP cli-server가 쿼리 없는 요청의 `QUERY_STRING`을 생략하면 정확한 빈 문자열로만 채웁니다. Core entry에 필요한 `SCRIPT_FILENAME`, `SCRIPT_NAME`, `PHP_SELF`, `DOCUMENT_ROOT`만 고정 경로로 지정합니다.

## 오류와 검증 범위

환경·파일·상수 또는 catch 가능한 Core 오류는 503 고정 JSON이며 private/no-store, Vary Cookie, nosniff, noindex를 사용합니다. Core 출력은 버퍼링하고 HTML/plaintext 응답 및 예외 전에 출력된 부분을 폐기합니다. Native JSON 종료(`wp_send_json`의 exit)는 보존합니다. Fatal shutdown도 고정 JSON으로 처리하지만 PHP cli-server가 HTTP status를 500으로 강제할 수 있습니다. 로그/응답에 비밀번호·쿠키·원문 오류·SQL·환경값을 출력하지 않습니다.

시험 명령:

```sh
python3 -m unittest tests.test_next_cms_private_http_router tests.test_next_cms_private_bootstrap tests.test_next_cms_private_readonly
```

Pinned WordPress 이미지의 PHP CLI-server와 loopback HTTP client, UID 33, 합성 Core entry 및 disposable tmpfs만 사용합니다. 네트워크는 `--network none`이고 로컬 DB/MinIO는 없습니다. 알려진 7개 경로, 잘못된 경로/쿼리/메서드, 상수 충돌, 파일 쓰기/symlink/MU 누락, 환경/다른 run, JSON exit, HTML exit와 부분출력 오류를 검증합니다. 이 증거는 실제 WordPress bootstrap/DB/HTTP 인증 또는 작성 성공을 입증하지 않습니다. 실제 owned COPY startup qualification은 Root의 후속 실행입니다.

## CP399 — 제한된 시작 진단

`WEACT_NEXT_CMS_PRIVATE_DIAGNOSTICS`는 없거나 정확한 `0`이면 이전 오류 응답을 byte 그대로 유지합니다. 정확한 `1`만 private 진단을 선택하며, 빈 값과 다른 값은 Core 진입 전에 거부합니다. 이 값은 native readonly startup snapshot에도 포함되어 요청 중 변경할 수 없습니다.

라우터가 전체 private 환경·상수 검증에 성공한 경우만 snapshot을 보관합니다. 오류 응답 직전에 동일한 검증과 snapshot 일치를 다시 확인합니다. 검증 전 실패, late run/모드/환경/진단 flag 변경은 진단 없이 이전 고정 503을 반환합니다. 진단은 권한이나 작성 가능성을 증명하지 않습니다.

라우터가 처리하는 `SOURCE_UNAVAILABLE`에는 선택적으로 `diagnostic`을 추가합니다. `stage`는 `context`, `files`, `core`, `json` 중 하나뿐입니다. 경로·파일명·본문·환경값·hash·예외·오류 메시지를 출력하지 않습니다. 허용한 native JSON 성공과 404·405/HEAD 처리는 그대로 유지합니다. 매 `run()` 진입 시 진단용 상태를 초기화합니다.

Native가 정상 return 또는 exit로 보낸 응답도 HTTP 503, JSON Content-Type, 128-byte 이내의 정확한 한 필드 `{"code":"SOURCE_UNAVAILABLE"}` 형식(JSON whitespace만 추가 가능)이면 같은 private flag/snapshot 검증 후 진단을 추가합니다. 이 경우 phase는 `json`이며 현재 native readonly 진단도 포함할 수 있습니다. 새 본문 길이에 맞지 않는 이전 Content-Length는 제거하고 private/no-store·Vary Cookie·nosniff·noindex를 유지합니다. 다른 상태, 다른 code, 추가 필드, duplicate key, 그리고 flag absent/0·late context는 본문과 기존 Content-Length를 그대로 유지합니다. 임의 native JSON을 파싱하거나 재작성하지 않습니다.

`CmsPrivateFixtureReadonly::diagnostic()`은 최초 실패 위치를 보존하고, 실패가 없으면 마지막 검증 위치를 반환합니다. 다음 값만 반환합니다.

| 필드 | 고정 enum |
|---|---|
| stage | idle, register, context, pin, transaction, query-filter, readable, finish |
| reason | syntax, verb, variable, function, context, driver, transaction |
| function (function 거부 시에만) | version, utc_timestamp, other |

SQL lexical 규칙과 허용 함수 목록은 변경하지 않습니다. 함수명·SQL·원시 driver 오류를 저장하지 않습니다. rollback/cache 정리나 이후 poisoned 요청이 최초 진단을 덮어쓰지 않습니다. 새 `register()`는 이전 진단을 초기화합니다. 라우터는 native 반환값의 키와 enum도 검사하고 유효할 때만 `diagnostic.readonly`에 포함합니다.

실제 RED는 기존 guard에서 `SELECT VERSION()` 거부 후 진단 API가 없었던 경우 및 명시 flag의 Core 오류에 진단이 없었던 경우입니다(`artifacts/next-cms-cp399-private-diagnostics-red.log`). 테스트는 고정 enum/unknown function→other, SQL·오류 canary 비노출, 기본 응답, invalid flag, late context, file/JSON/fatal 위치, 실제 readonly 모듈의 nested 진단 및 같은 cli-server listener의 다음 요청 초기화를 검증합니다. empty 환경값은 테스트의 `proc_open` 환경 전달이 생략하므로 별도 고정 prelude의 `putenv`로 실제 빈 값을 만들어 검사합니다. 이는 서버 정책을 완화한 변경이 아닙니다.

최종 관련 Python 10개 통과·skip 0(`artifacts/next-cms-cp399-final-related.log`), readonly 310 및 router 478 assertions 통과, PHP 문법 검사 4개 통과(`next-cms-cp399-final-native.log`). 실제 DB/API/Stage 실행은 하지 않았습니다.
