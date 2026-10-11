# CP379 — private fixture CMS 요청의 시작 SQL 쓰기 차단

## 실제 변경

CP376의 callback 5개 제거만으로는 WordPress core·theme·다른 plugin의 시작 쓰기를
차단하지 못했다. 이번 clone-only MU entry는 **해당 요청이 native CMS handler에
도달할 때까지** 읽기 전용 트랜잭션과 실행 전 SQL 검사를 유지한다. 정상 handoff에서
ROLLBACK·cache 정리·검사 해제를 마친 뒤 원래 native 인증/권한/fixture gate/CAS writer가
실행된다. 새로운 권한, 일반 WordPress 기능 또는 쓰기 endpoint를 추가하지 않는다.

`CmsPrivateFixtureReadonly::register(): void`는 전용 MU entry에서만 호출한다.
production main loader 등록은 없다. 기존 공유 runtime에 class만 존재하거나 private
flag가 없다는 이유로 자동 실행되는 hook은 없다. 기존 CP376 callback-pruner도 유지한다.
Root가 승인한 **run-owned copied volume에만** MU wrapper를 설치해야 한다.

## 필수 설정과 요청 범위

CP376의 run UUID4, private origin `http://127.0.0.1:18082`, fixture write scope,
bridge=1, WEACT_DATA_SCOPE=weact-new, worker=0, demo=0, search serve=0,
staging/`weactnew_`, boolean DISABLE_WP_CRON=true를 그대로 요구한다.
추가로 **core 로드 전** `WP_DISABLE_FATAL_ERROR_HANDLER=true`가 필요하다. MU 시점의
constant 확인만으로 설정 시점을 증명하지 않으므로 Root가 copied wp-config를 확인한다.

허용 요청은 아래뿐이다.

- GET `/wp-admin/admin-post.php?action=weact_cms_session` — exact 단일 action
- GET `/wp-json/weact/v1/next-cms/workspace`
- GET `/wp-json/weact/v1/next-cms/items` — 기존 resource/q/status/sort/page/perPage만
- GET `/wp-json/weact/v1/next-cms/detail` — 기존 resource/id/format만
- GET `/wp-json/weact/v1/next-cms/media` — 기존 resource/id/attachment/uuid/version/sha/variant만
- POST `/wp-json/weact/v1/next-cms/save`, `/create` — query 없음

Raw URI와 QUERY_STRING 일치, 최대8192bytes, path encoding·fragment·역슬래시·공백·control
금지, malformed percent/UTF8·decoded duplicate key·array/dotted key·unknown query 거절을
먼저 수행한다. 정상 encoded Unicode/plus는 유지한다. 값의 실제 resource/owner/media
검증은 기존 native handler의 계약을 사용하며 이 allowlist를 권한으로 해석하지 않는다.
Generic wp-admin/frontend/login/update, permalink fallback `rest_route`, HEAD/OPTIONS,
CLI provision, upload/publish/logout 등은 허용하지 않는다. fixture 준비용 CLI는 Root의
별도 provision 절차이며 이 HTTP guard의 우회 route를 추가하지 않았다.

## SQL과 연결 계약

실제 pinned wpdb 코드에서 확인한 순서는 `apply_filters('query',...)` 후 `_do_query`,
errno2006이면 `check_connection()` 후 같은 SQL 재실행이다. 실제 `dbh`는 magic
`__get/__set`로 접근 가능하다. 다음 경계를 구현했다.

1. 실제 wpdb/mysqli handle, physical thread ID>0, 현재 transaction=0/autocommit=1 확인.
   기존 caller transaction이 있으면 거절하며 그 transaction을 rollback하지 않는다.
2. `MYSQLI_REPORT_ERROR | MYSQLI_REPORT_STRICT`를 설정하여 native driver 오류가
   wpdb reconnect/replay 경로까지 진행하지 않게 한다. 각 query 앞 handle/thread/wpdb
   identity와 원래 private context/URI를 검사한다.
3. 고정 `START TRANSACTION READ ONLY`를 수행하고 in_transaction=1을 확인한다.
   transaction 제어는 private 함수의 이 명령과 `ROLLBACK` 두 개만 pinned mysqli로
   실행한다. 외부 SQL API가 아니며 후순위 WP query filter가 rollback을 DDL로 바꿀 수 없다.
4. 초기 SQL은 SELECT/SHOW/DESCRIBE/DESC의 좁은 lexical subset만 허용한다. quoted
   literal·identifier를 분리하고 밖의 comment/version-comment/semicolon/비ASCII syntax/
   locking/INTO OUTFILE·DUMPFILE/variables assignment/DML/DDL/transaction·session change/
   unknown 함수 호출을 거절한다. 문자열에 적힌 `UPDATE`·한글·세미콜론은 변경하지 않는다.
   SQL_MODE의 NO_BACKSLASH_ESCAPES/ANSI_QUOTES는 lexer 가정과 달라 거절한다.
   내부 status 조회용 SELECT @@session.in_transaction/autocommit/sql_mode만 변수 예외다.
5. wpdb의 initial SET NAMES 및 raw SET SESSION sql_mode는 실제 core에서 MU 이전에
   수행한다. guard 구간에 필요한 추가 session SET을 추정하여 허용하지 않았다.
   새 문법이나 모르는 plugin SQL은 요청 거절이며 자동 우회/재시도는 없다.
6. query hook의 마지막 최고 priority callback이 guard인지 확인한다. 뒤에 SQL
   transformer가 붙으면 요청을 거절한다. 앞의 transformer 결과도 guard가 검사한다.
7. 금지 SQL은 드라이버 실행 전에 고정 오류로 차단한다. 실패는 소유 transaction만
   rollback하고 cache 정리를 시도하며 poison 상태를 유지한다. 연결이 이미 교체/끊기면
   새 연결에 rollback하지 않는다. 원래 연결 cleanup 성공을 추정하지 않고 요청을 실패시킨다.

## handoff / 실패 응답

init 종료 직후 해제하면 wp_loaded/admin_init 쓰기가 남으므로 거기서 해제하지 않는다.
현재 `wp_loaded` 완료 및 init/plugins_loaded/wp_loaded 실행 중 아님을 확인한 뒤,
exact session의 admin_post(_nopriv) hook 또는 REST의 rest_pre_dispatch에서 해제한다.
REST route/method는 원래 raw path/method와 같고 pre-dispatch response는 null이어야 한다.
short-circuit 응답은 원래 handler의 권한 검증을 대신할 수 없어 거절한다.

handoff는 same connection/context → active transaction 확인 → checked ROLLBACK →
transaction=0 확인 → checked wp_cache_flush → query guard 제거 → 원래 mysqli report/suppression/
exception handler 복원 순서다. 그 뒤 기존 native permission/writer transaction은
변경하지 않는다. handler에 도달하지 않은 shutdown도 소유 transaction rollback을 시도한다.

Guard 거절은 고정 `Private CMS fixture bootstrap refused`다. 구간 내 uncaught driver
예외는 clone 전용 exception handler가 cleanup 후 private/no-store, Cookie Vary,
nosniff/noindex의 고정503 `{"code":"SOURCE_UNAVAILABLE"}`만 반환한다. SQL/쿠키/원문
exception을 출력하지 않는다. 정상 handoff에서는 원래 exception handler를 복원한다.

## 증거와 한계

- genuine RED: 신규 class가 없어서 native test 실패 → 실제 source/wrapper 개발 후 GREEN.
- native 모델 **193 assertions PASS**: 실행 전 DML/DDL 거절, init 자동쓰기, late policy/config,
  query transformer, 연결/thread 교체, 기존 transaction, rollback 실패, premature/active-hook/
  nonnull REST handoff, 실제 MU wrapper, 정상 writer handoff와 strict report 복원.
- 별도 subprocess: fatal constant missing/false/string 거절; uncaught driver 오류 secret0.
- 실제 pinned wpdb class: magic dbh 동일성과 query filter 거절 시 `num_queries=0` 확인.
  실제 DB 연결 없이 수행했으므로 MariaDB READ ONLY 실접속·connection kill 증거는 아니다.
- CP376 기존48 assertions/5 callback 의미 유지. 기존 MU-entry 마지막 기대만 새 필수
  pre-core/connection 조건의 고정 refusal로 바꾸었다.

이 guard가 보장하는 범위는 MU 설치 이후, 표준 wpdb를 통한 위 구간의 SQL이다.
core의 pre-MU queries, raw mysqli/PDO/custom drop-in, mail/S3/network, persistent object
cache의 부수효과는 이 query filter의 대상이 아니다. 성공 cleanup은 native memory cache
계약을 사용하므로 실행자는 shared persistent cache/drop-in을 사용하지 않는 clone임을
확인해야 한다. callback 전체를 더 삭제하거나 DB 오류를 성공으로 간주하지 않는다.
공유 core/plugin cache/metadata를 원본 source라고 믿고 native 권한 검사를 생략하지 않는다.

실제 설치·FPM/HTTP request·고객 MariaDB/S3 변경·acceptance는 **0**이다. 실제 실행자는
copied runtime/MU ordering/hash/pre-core config/drop-in inventory를 확인하고 기존 고객
before/after census 및 private fixture cleanup proof를 별도로 검증해야 한다.
`actualHttpAcceptance=false`, `customerConservationVerified=false`인 개발 범위다.

소유 exact6: 신규 class, 기존 MU wrapper, 신규 PHP/Python test, 이 문서,
승인된 기존 CP376 PHP test 마지막 entry case. 최종 신규 Python3개/관련30개 PASS,
pinned PHP lint4개 및 Python py_compile PASS. CmsCreate/CmsDemoScope/CmsMutation/main
loader 및 기존 callback-pruner source 변경0. 로그는
`artifacts/next-cms-cp379-private-readonly-{red,green,assertions,related,lint}.log`다.
