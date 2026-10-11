# CP376 — private fixture clone의 알려진 초기화 쓰기 차단

## 재현한 실제 자동쓰기 경로

CP362가 제안한 direct PHP-FPM/복제 WordPress RO volume은 파일 동기화는 피하지만,
요청마다 실제 WordPress/plugin 초기화를 수행한다. 원격 MariaDB가 공유되는 동안
filesystem RO는 DB 쓰기를 제한하지 않는다.

현재 tracked 실제 클래스의 `register()`와 `init`을 synthetic native 함수 모델로
호출했을 때 다음 변경 경로가 실행됐다.

- `AdminChrome.php:10,18` — init 5에서 없는 `weact_client` role을 `add_role`로 생성
- `Cms.php:17,104` — init 20에서 administrator/operator의 빠진 CMS caps를 role option에 추가
- `DemoLogin.php:15,23,30` — staging에서 WEACT_DEMO가 미설정이면 enabled이며,
  기존 demo 계정의 role/이름 수정 또는 demo 두 계정 생성
- `CmsVisibility.php:16,132` — fixture write scope가 켜지면 다른 run을 포함한 기존
  future fixture plan을 조회하고 복구 예약을 기록할 수 있음
- `CmsEffects.php:14,117` — 기존 다른 fixture run의 pending marker를 조회하고
  cron option에 reconcile event를 예약할 수 있음

`DISABLE_WP_CRON`은 cron 실행 요청을 제한하지만 `wp_schedule_*`의 option 기록을
막는 설정이 아니다. `Maintenance::ensureSchedule`은 WORKER_ENABLED=0이면 예약하지
않는다. 플러그인의 activation hook `Schema::install`은 일반 register/init 경로가
아니지만, 실행자는 활성화·업그레이드·설치 명령을 별도로 금지해야 한다.

## 구현과 설치 경계

신규 `CmsPrivateFixtureBootstrap::register(bool $required=false): bool`만 제공한다.
기존 main plugin loader에는 등록하지 않았다. optional import에서 private flag가
없거나 0이면 false/no hook 변경으로 일반 customer runtime를 그대로 둔다.

신규 `scripts/fixtures/next-cms-private-bootstrap.php`는 **Root가 후속에 생성할
run-owned copied volume에만 설치하는 MU entry**다. 자체 WordPress load, 파일복사,
fixture 생성, DB/S3 호출, 계정/grant 생성 기능은 없다. WP_PLUGIN_DIR에 있는 검증된
복제 weact-core class를 require하고 `register(true)`를 호출한다. 이 스크립트를
기존 공유 volume/MU 디렉터리에 설치하면 안 된다. 실제 설치·overlay는 아직 0이다.

Required context는 모두 명시적으로 맞아야 한다.

| 값 | 요구 |
|---|---|
| WEACT_NEXT_CMS_PRIVATE_FIXTURE | `1` |
| WEACT_NEXT_CMS_PRIVATE_FIXTURE_RUN | lowercase UUID4 |
| WEACT_NEXT_CMS_PRIVATE_FIXTURE_ORIGIN | `http://127.0.0.1:18082` |
| WEACT_NEXT_CMS_BRIDGE_ENABLED | `1` |
| WEACT_NEXT_CMS_WRITE_SCOPE | `fixture` |
| WEACT_DATA_SCOPE | `weact-new` |
| WEACT_WORKER_ENABLED | `0` |
| WEACT_DEMO | `0` |
| WEACT_SEARCH_HTTP_SERVE_ALLOW | `0` |
| native environment / prefix | `staging` / `weactnew_` |
| DISABLE_WP_CRON | 정의된 boolean `true` |

Invalid/missing required config는 고정 `Private CMS fixture bootstrap refused`
예외로 요청을 중단한다. 값을 로그/예외에 포함하지 않는다. `plugins_loaded` 마지막과
`init` 최우선에 context를 재검사하고 위 exact named 5 callbacks만 제거한다.
다른 callbacks를 전체 삭제하지 않으며 `Cms::registerTypes`, CMS endpoints,
현재 native 인증·개인 policy·scope·쓰기 gate·save projection hooks를 유지한다.
새 권한을 부여하거나 임의 source/customer ID에 대한 접근을 열지 않는다.

## 이것만으로 전체 bootstrap zero-write는 증명되지 않는다

Guard는 알려진 WEACT 5 callbacks에만 적용한다. 테스트에서도 unrelated init
callback은 그대로 실행됨을 명시적으로 검증했다. 다른 plugin이나 WordPress core의
DB 쓰기·S3 side effect를 전역적으로 막는 sandbox가 아니다. 따라서 이 구현만으로
CP362의 nativeStartupReadOnly blocker나 실제 저장 acceptance를 해제하지 않는다.

Pinned local WordPress source를 network-none으로 읽어 다음 후속 선행조건을 확인했다.

1. `default-filters.php`는 init에 privacy export 삭제 및 개인정보 cleanup 예약을
   연결한다. `functions.php:8551,8568`은 event가 없으면 `wp_schedule_event`를 호출한다.
   공유 cron option이 완성되어 있는지 또는 전용 clone 제한이 더 필요한지 Root가
   실제 코드/옵션 상태로 확인해야 한다. DISABLE_WP_CRON=true만으로 충분하지 않다.
2. `check_theme_switched` init 99는 pending theme switch의 option/설정 변경 및 후속
   theme hooks를 수행한다. widgets 초기화/sidebars migration, rewrite flush 관련
   option 경계도 실행 전 현재 값과 active theme/plugin 상태를 대사해야 한다.
3. admin-post session bootstrap의 admin 초기화에는 core update/privacy/user count/
   taxonomy maintenance 및 active plugin admin hooks가 추가될 수 있다. DB version,
   설치된 core/plugin version, schema mismatch·upgrade/activation 경로가 없음을
   검증해야 한다. 현 helper는 core callbacks를 제거하지 않았다.
4. Full Relevanssi 4.28.4 lifecycle source는 repo에 없다. Dockerfile은 hash-pinned
   vendor를 bake하지만 repo 검색 fixture는 부분 코드다. 설치/version/schema/기본
   옵션/문서 수 및 update hooks는 **실제 baked 파일과 현재 DB option readback**으로
   확인해야 한다. 설치 모듈이 같다는 추정으로 DDL/options zero-write를 선언하지 않는다.
5. 기존 signed cookie 검증과 token 생성은 구분한다. Pinned
   `WP_User_Meta_Session_Tokens::get_sessions`는 metadata read이며 `verify`는 기존
   token 확인이다. `update_sessions`는 user_meta를 변경하고 create/destroy/update는
   그 경로를 사용한다. `wp_set_auth_cookie`에서 새 token이 필요하거나 실제 password
   login/hash upgrade/provider hook이 실행되면 DB 변경이 생길 수 있다. 실행자는
   fixture의 기존 signed session만 공급하고 일반 login·token 갱신·customer logout을
   호출하지 않아야 한다. 대체 `session_token_manager`/auth/cookie hooks나 persistent
   cache plugin의 side effect가 없다는 별도 확인도 필요하다.
6. Config refusal의 uncaught exception도 WordPress fatal/recovery handler를 거칠 수 있다.
   Pinned recovery email service에는 `wp_mail`과 recovery email option 기록 경로가 있다.
   실제 실행자는 `WP_DISABLE_FATAL_ERROR_HANDLER=true`를 **core 로드 전 wp-config**에
   적용·readback하고 외부 mail/update 요청과 오류 경로의 고객 option 보존을 별도로
   검증해야 한다. MU 로드 뒤의 설정만으로 이미 등록된 fatal handler를 제거했다고
   주장하지 않는다. 이번 class는 전역 fatal handler를 수정하지 않았다.
7. Copied wp-config의 dynamic getenv, 이 MU entry의 선행 로드/hash, 실제 활성
   plugin/theme/drop-in inventory, 원본 volume RO, private network/no public port,
   source gates 불변과 native startup 고객 전체 before/after census가 아직 필요하다.

읽기 조사 증거는 `artifacts/next-cms-cp376-core-bootstrap-readonly.log`다. 해당 파일은
local pinned core의 코드 위치만 담고 customer DB나 environment credential은 없다.
실제 FPM·공유 MariaDB/S3 요청, cloned volume 설치와 source options 조회는 하지 않았다.

## TDD

실제 원래 init callback의 role-option/role-cap/demo-create/demo-profile 자동 변경을
재현한 후, 신규 guard missing module RED를 기록했다. 최초 harness stub 오타 실패는
별도 `harness-error.log`로 보존하고 제품 RED로 세지 않았다.

Guard 적용 시 알려진 쓰기 0, CMS types/save hook 유지, public absent flag 동작 보존,
required config·native context·late context 변화 실패, exact 5 callback 제거,
unrelated callback 보존, 실제 MU entry의 required 경로를 확인한다. Missing/false/
string cron constant도 별도 pinned subprocess에서 거절한다. 모델 검증은 실제 WP
bootstrap 전체, customer 보존, OS/HTTP 인증 성공이나 배포 완료를 대신하지 않는다.

최종 native 모델 **48 assertions PASS**, missing/false/string cron의 별도 3 subprocess
검증 PASS, 신규 Python 2개 및 관련 **27 tests PASS**, pinned PHP lint **3 PASS**,
Python py_compile PASS다. TypeScript 파일 변경은 없다.

소유 파일은 신규 class, MU entry, PHP/Python test 및 이 문서 exact 5개다.
기존 CmsCreate/CmsDemoScope/CmsMutation/copy module/main loader 수정은 0이다.
로그: `artifacts/next-cms-cp376-private-bootstrap-{red,green,assertions,related,lint}.log`.
