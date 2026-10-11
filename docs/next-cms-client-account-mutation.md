# CP334: 계정 비활성화 native CAS

`ClientAccountMutation::apply()`는 CP324 입력의 `delete`를 계정 비활성화로 실행한다. 사용자·역할·정책·작성글·사진을 보존하고 `_weact_client_disabled`만 `1`로 바꾸며 native `session_tokens`와 `_application_passwords`를 같은 트랜잭션에서 제거한다. 물리 사용자 삭제나 작성 자료 삭제를 호출하지 않는다. `create`는 CP341에서 별도 생성 writer CP338에 전달한다. CP341 loader가 CMS 계정 REST bridge를 등록하며 현재 Stage 쓰기 게이트는 닫혀 있다. 생성/비활성화 모두 별도의 사전 fixture 소유 증명이 필요하다.

## 승인된 fixture 범위

bridge=1, write scope=fixture, data scope=weact-new, native staging 및 정확한 `weactnew_` users/usermeta/options 테이블이 필요하다. 현재 signed cookie, 현재 계정 snapshot의 독립적인 delete 위임, read 가능 활성 actor, 현재 비밀번호의 strict true 재인증을 매번 확인한다. 개발자의 명시적 정책 관리 capability 또는 delete를 직접 위임받은 정확한 weact_client만 실행할 수 있다. create 위임만으로 delete를 승인하지 않는다.

actor와 target에 단일 `_weact_next_account_fixture_run` UUID4 및 단일 `_weact_next_account_fixture_grant`가 사전에 있어야 한다. grant는 정확한 `{version:1,run,actor,target,expiresAt}`이고 24시간 이내에 만료한다. login은 각각 `nextcms_account_actor_<compact run>`, `nextcms_account_client_<compact run>`이다. target은 nonself, 정확한 weact_client, 개발자 및 manage_options 권한 없음이 필요하다. 마지막 활성 계정 관리자 보호는 native 최신 snapshot에서 판단한다.

사전 option `weact_next_account_<compact run>`은 canonical JSON `{version:1,run,actor,target,expiresAt,receipts:[]}`다. fixture나 marker/grant/초기 ledger를 자동으로 만들지 않는다. 기존 비활성 target은 검증된 성공 receipt replay에만 허용한다.

## 저장 경계

autocommit=1 및 inherited transaction 없음, 세 native 테이블 InnoDB, usermeta user_id 선두 BTREE를 확인한다. owned REPEATABLE READ transaction에서 전체 사용자와 사용자별 metadata 범위를 FOR UPDATE로 잠근다. raw metadata 전체 및 security key를 제한된 문자열로 읽는다(사용자 1000명, 사용자당 1000행, 행당 64KiB, 전체 cohort 8MiB). 비활성 상태는 umeta_id/user_id/exact BINARY key/value CAS, 부재는 잠긴 범위의 NOT EXISTS 삽입으로 처리한다. 각 credential row도 정확한 원문 CAS 삭제다. custom session token manager는 503으로 거절한다.

결과 snapshot 및 전체 raw cohort를 전후 비교해 target의 세 key 외 변경은 거절한다. ledger도 option_id/name/raw old JSON CAS 후 다시 검증한다. 실제 wpdb mysqli handle/thread를 고정하고 strict exception으로 자동 reconnect/query replay를 차단한다. 정상 COMMIT은 한 번뿐이며 inherited transaction은 rollback하지 않는다. START 실패에서 실제 owned transaction이 열린 경우에만 rollback한다. 모호한 COMMIT 또는 커밋 후 관찰 실패는 오류이며 이미 적용된 변경을 보상하거나 자동으로 다시 쓰지 않는다.

receipt는 정확히 `{actor,target,operation,requestHash,beforeVersion,afterVersion,afterRawHash,cohortHash,authorityHash,changedAt}`이며 최대 100개/512KiB다. requestHash는 CP324 password-free audit projection에서 계산한다. 비밀번호·원문 password hash·cookie·nonce·raw metadata는 receipt 또는 결과에 넣지 않는다. changedAt은 실제 달력 날짜의 UTC이며 0000년을 허용하지 않는다.

replay는 같은 mutationId/requestHash/beforeVersion 및 현재 afterVersion/raw cohort/credential absence/authority를 모두 확인하고 현재 비밀번호와 세션·위임·fixture grant를 다시 검증한다. replay DML은 없다. 결과는 정확한 `{actorId,operation:'delete',targetId,version,mutationId,replayed}`다.

## 검증 범위

고정 WordPress PHP 이미지, network none, 합성 WP/SQL ports로 정상 저장·부재·replay·독립 위임·self/마지막 관리자 보호·raw unknown 보존·credential CAS·중복/과대 metadata·grant/expiry·BEGIN·모호한 COMMIT·커밋 후 세션/원문 변화 등을 시험했다. 날짜 및 같은 transaction의 unrelated metadata 변경이 잘못 수락되는 실제 RED를 보존하고 수정했다. 테스트 harness의 잘못된 create 필드/빈 SQL 호출 기대 실패도 로그에 남겼다.

전역 DB 객체가 바뀌는 실제 RED도 수정했다. 모든 raw 조회 결과에서 원래 DB 객체 identity를 확인하고 실제 native query filter에서도 원래 객체/handle/thread를 확인한다. 실패 정리는 원래 owned connection만 rollback하고 관찰한 새 전역 객체는 복구하며 새 connection의 transaction은 건드리지 않는다.

cache 정리 훅이 writer를 재진입하여 추가 COMMIT을 수행하는 실제 RED도 수정했다. writer 재진입 방어는 cache/filter/driver 정리를 모두 마친 뒤 해제한다.

이 증거는 실제 Stage 계정 변경, MariaDB 동시 실행/gap-lock 원자성, native 토큰 캐시 및 다른 서버 세션 철회 검증을 대신하지 않는다. 로그인 접근 차단은 별도 CP335 필터와 CP339 loader 연결이 담당한다. native hook의 외부 서비스 side effect는 DB rollback으로 취소할 수 없다. 고객 계정·fixture·DB·스토리지 원격 쓰기는 실행하지 않았다.
