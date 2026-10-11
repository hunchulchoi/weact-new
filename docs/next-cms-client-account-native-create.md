# CP336 native 계정 생성 helper

## API와 닫힌 범위

새 `ClientAccountNativeCreate::create(array $input,array $context): array|WP_Error`는 성공 시 `{id,label}`만 반환한다. 기존 CP324의 exact create 입력을 실제 검증기에 다시 전달한다. context는 exact `{actorId,run,allowedLogin,expiresAt}`이며 input/context 자체는 실행 권한이 아니다. 비밀번호나 cookie·nonce·원문 native 오류를 응답하지 않는다.

기존 fixture 설정을 모두 요구한다: bridge enabled, write scope fixture, data scope weact-new, staging 환경, `weactnew_` prefix와 정확한 users/usermeta/options 테이블. runtime loader·REST adapter·writer·기존 정책이나 gate는 변경하지 않았다. 실제 runtime 생성 연결은 별도 caller 구현이 필요하다.

actor login은 `nextcms_account_actor_<compact run>`, 입력 login과 allowedLogin은 `nextcms_account_client_<compact run>`으로 같아야 한다. run은 lowercase UUID4이며 expiresAt은 현재 이후 최대 24시간이다. actor의 single metadata도 정확히 일치해야 한다.

- `_weact_next_account_create_fixture_run`: `[run]`
- `_weact_next_account_create_fixture_grant`: `[{version:1,run,actor:actorId,allowedLogin,expiresAt}]`

grant 값의 field order도 위 순서다. 새 target에는 같은 marker/grant를 기록한다. marker를 먼저 만들어 권한을 얻는 경로는 없다. 기존 actor grant·native signed session·create 독립 위임·현재 snapshot version·실제 CP327 비밀번호 재인증이 모두 통과한 후에만 새 target에 추가한다.

## caller 소유 transaction

helper는 BEGIN/COMMIT/ROLLBACK을 실행하지 않는다. caller가 이미 소유한 active InnoDB REPEATABLE READ transaction을 요구한다. users/usermeta/options 엔진을 확인하고 native 생성 호출, 각 메타데이터 추가·readback 전후에 transaction과 현재 actor authority를 재검사한다. SQL/native 호출의 `last_error`는 다음 권한/transaction 조회가 초기화하기 전에 검사한다.

로그인 ID만 최대 2개 `FOR UPDATE`로 읽어 현재 absent와 insertion gap을 확인한다. 기존 native `sanitize_user(...,true)`와 `username_exists`를 함께 사용한다. 기존 로그인이 있으면 CONFLICT/409, 중복·비정상 native 반환값·SQL 실패는 generic 503이다. 새 native ID도 positive safe integer이고 actor와 달라야 하며, 생성 후 같은 login에 정확한 ID 하나만 있어야 한다.

helper는 real wpdb connection/thread를 호출 전후에 비교한다. caller는 native 함수 내부 SQL 전체에도 mysqli strict/reconnect/query guard, cohort/ledger locks 및 commit 검증을 유지해야 한다. helper의 active transaction 확인만으로 caller 소유권·lock 범위·모든 hook SQL의 원자성이 증명되는 것은 아니다. 실패하면 caller가 반드시 rollback하고 관련 caches를 정리해야 한다. 이 helper가 계정을 물리 삭제하거나 실패를 보상하지 않는다.

## native 프로필과 최소 정책

`wp_insert_user`에는 `user_login`, raw `user_pass`, `display_name`, 빈 `user_email`, 고정 `role:'weact_client'`만 전달한다. caller의 role/caps/policy를 받지 않는다. WordPress가 display_name을 `wp_unslash`하므로 그 필드만 `wp_slash`하여 literal backslash·quote를 보존한다. password는 변형하지 않는다.

현재 기존 role의 승인된 capabilities는 정확히 `read:true,weact_manage:true`다. helper는 role 설정을 변경하지 않고 추가 권한이 있으면 실패한다. 새 사용자의 roles/caps는 정확한 weact_client 하나, allcaps는 role flag를 포함한 read/weact_manage/weact_client만 허용한다. native filter가 administrator·정책 관리 capability·추가 cap·login·label·email을 바꾸면 성공으로 인정하지 않는다. 저장된 hash에 대해 실제 `wp_check_password`가 strict true여야 한다.

새 target의 정책·disabled·create marker/grant와 session/application-password metadata가 초기에는 없어야 한다. unique native `add_user_meta` 호출로 다음 4개를 추가하고 single exact readback을 확인한다.

- `_weact_client_permissions`: `{version:1,resources:[],accounts:{create:false,delete:false}}`
- `_weact_client_disabled`: `'0'`
- 위 create run marker와 grant

생성 후 현재 actor의 roles/caps/password hash/policy 원문/disabled/session expiry/cookie/grant가 그대로인지 다시 검사한다. 새 계정 때문에 accounts snapshot version이 변경되므로 CP327의 before-version 재인증을 저장 후 다시 호출하지 않는다. current authority는 새 native snapshot과 private actor proof로 검증한다. 실제 after cohort receipt/ledger/idempotency/commit은 후속 caller 책임이다.

## native password와 hook 한계

고정 WordPress 소스에서 기본 `wp_hash_password`는 앞뒤 ASCII 공백을 trim하지만 `wp_check_password`는 입력 원문을 검사한다. CP324의 허용 입력을 helper가 임의 정규화하지 않으며, native hash와 raw password의 후검증이 실패하면 generic 오류로 caller rollback을 요구한다. 비밀번호를 로그·proof·문서에 기록하지 않는다.

helper는 mail/초대/notification 함수나 물리 delete를 호출하지 않는다. 실제 WordPress의 wp_set_password/user_register 및 metadata hooks는 유지한다. 외부 hook의 mail/원격 호출/다른 테이블·connection 쓰기는 이 helper가 원자성을 보장하지 않는다. 잘못된 filter 결과를 탐지해도 그 외부 부수효과까지 rollback했다고 주장하지 않는다.

## TDD 증거

실제 새 helper 부재 RED는 `artifacts/next-cms-cp336-native-create-red.log`에 보존했다. pinned PHP의 305 assertions는 실제 입력·재인증·계정 snapshot을 사용하고 native 생성/metadata/DB port만 메모리 doubles로 검증한다.

성공 fixed fields/원문 label, 독립 create delegation, gate/fixture/expiry/actor/비밀번호/version, absent-login lock, 역할·filter·hash 검사, SQL 오류 순서, native meta 실패·duplicate·late grant/transaction/connection 철회, credential-free result를 확인한다. doubles의 transaction control method는 호출되면 실패한다. native password trim 조건도 합성 hash double로 재현하며 실제 native 소스의 동작을 확인한 범위다.

전용 helper와 기존 account input·재인증·읽기·adapter·비활성화 writer의 Python 8 tests PASS, pinned PHP lint 2개 및 소유 파일 whitespace 검사 PASS를 확인했다. 로그는 `artifacts/next-cms-cp336-native-create-green.log`, `next-cms-cp336-native-create-related.log`, `next-cms-cp336-native-create-lint.log`다.

실제 wp_insert_user 영구 저장·mysqli connection loss·HTTP/Stage/account 생성·DB/S3·외부 notifications는 실행하지 않았다. caller transaction/ledger와 runtime 연결은 별도 후속 범위이며 기존 계정·권한을 수정하지 않았다.
