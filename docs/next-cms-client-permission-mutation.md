# CP314: fixture 전용 개발자 권한 CAS writer

`Weact\ClientPermissionMutation::apply(array $input): array|WP_Error`는 CP302의 정확한 7필드 입력과 CP306의 현재 비밀번호 재인증을 사용하는 native writer이다. 아직 REST route, Next 저장 화면, loader에는 등록하지 않았다. 기존 권한 조회의 `canEdit:false`도 유지한다. 실제 고객 계정의 권한 편집이나 MariaDB 원자성 시험을 완료했다는 의미가 아니다.

## 닫힌 실행 범위

다음 조건이 모두 맞아야 쓰기가 가능하다.

- bridge `1`, write scope `fixture`, data scope `weact-new`, native environment `staging`.
- prefix `weactnew_`, 정확한 users/usermeta/options 테이블 이름.
- 현재 signed online cookie, 활성/read 가능 개발자, `allcaps.weact_manage_client_policies === true`, `weact_client` 역할 없음. administrator 또는 manage_options만으로 승인하지 않는다.
- actor와 target에 단일 `_weact_next_permission_fixture_run` UUID4와 단일 `_weact_next_permission_fixture_grant`가 존재한다.
- grant는 정확히 `{version:1,run,actor,target,expiresAt}`이며 서버 시각 이후 24시간 이내에 만료한다. actor/target과 option의 값이 모두 동일해야 한다.
- actor login은 `nextcms_permission_dev_<compact UUID>`, target login은 `nextcms_permission_client_<compact UUID>`이다. target은 정확히 `['weact_client']`, 활성, nonself, manage_options 및 개발자 권한이 없다.
- option `ClientPermissionMutation::optionName(run)`은 `weact_next_permission_<compact UUID>`이다. 초기 canonical JSON은 `{version:1,run,actor,target,expiresAt,receipts:[]}`이다. 이 모듈은 fixture 사용자나 marker/option을 만들지 않는다.

## 실제 쓰기와 보존

새 요청은 전역 permissions snapshot 버전이 일치해야 한다. 전체 resource boolean 입력은 정본을 덮어쓰는 허가가 아니다. CP302 merge가 현재 `allow=true`, `deny/unset=false`와 논리적으로 달라진 항목만 변경한다. 같은 boolean의 원래 presence/value, unknown resource/operation/top-level metadata는 보존한다. Page create/delete N/A는 입력에서 false이며 수정하지 않는다. 변경이 없으면 422다. 감사 resource whitelist와 최대 항목 수는 검증된 입력 resource 목록에서 유도하므로 카탈로그 숫자나 이름을 writer에 복제하지 않는다.

실제 사용자 정책은 `umeta_id + user_id + exact meta_key + BINARY serialized old value`를 조건으로 SQL CAS한다. 부재는 이미 잠근 `user_id` 범위 안에서 `INSERT … SELECT … WHERE NOT EXISTS`로 처리한다. 변경 행 수가 1이 아니면 409다. ledger 역시 option_id/name/raw old JSON 조건으로 CAS한다. 정책과 ledger가 같은 owned transaction 안에서 성공해야 한다.

마지막 활성 계정관리 위임자가 create/delete를 모두 잃는 변경은 거절한다. 직접 현재 cohort의 delegation만 사용하며 역할이나 메뉴 view에서 위임을 추정하지 않는다.

## 잠금과 연결 경계

users/usermeta/options가 InnoDB인지 확인하고 usermeta의 실제 `user_id` BTREE 선두 인덱스를 검증한다. autocommit=1, inherited transaction 없음이 필요하다. owned `REPEATABLE READ` transaction을 연 뒤 사용자 전체를 ID 순으로, 각 user_id metadata 범위를 `FORCE INDEX(user_id) … FOR UPDATE`로 잠근다. wp_users 한 행 잠금만으로 WordPress meta 삽입을 막는다고 가정하지 않는다. 1000 사용자, 사용자당 1000 metadata 행, cohort 8 MiB 상한을 넘으면 503이다. 이는 fixture 전용 writer의 광범위한 읽기 잠금이며 공개 운영 writer의 성능 보장이 아니다.

부재 삽입 보호는 InnoDB RR의 indexed next-key/gap lock에 의존한다. 동일 DB의 다른 writer도 이 잠금을 준수해야 한다. synthetic doubles는 이 잠금이나 실제 동시 실행을 검증하지 않는다. 실제 MariaDB concurrent insert/role/last-manager 검증은 별도 qualification이 필요하다.

실제 wpdb는 살아 있는 mysqli handle/thread를 고정하고 strict mysqli exceptions를 사용하여 연결 손실 뒤 wpdb의 자동 reconnect/query replay를 막는다. raw SQL 오류는 반환하지 않는다. metadata/ledger 값은 SQL CASE로 transport 전 64 KiB/512 KiB 제한을 적용한다.

## 재시도와 감사

성공 receipt는 actor, target, password를 제외한 정확한 요청 해시, before/after snapshot version, raw target policy/cohort/actor authority의 해시, UTC 감사 시각과 논리적 변경 목록만 저장한다. 최대 100개다. 비밀번호, 현재 user_pass hash, cookie, nonce, raw unknown metadata는 receipt에 저장하거나 반환하지 않는다. password 제외 해시는 권한이 아니며 매번 현재 원문 password를 현재 hash로 strict true 재인증한다.

같은 mutationId의 replay는 원래 요청 해시/actor/target/beforeVersion 및 현재 after snapshot/raw policy/cohort/authority가 모두 일치할 때만 허용한다. 현재 토큰·개발자 권한·fixture grant·비밀번호도 다시 확인한다. 원래 stale beforeVersion을 일반 새 변경으로 승인하지 않으며, 다른 요청이나 변경된 현재 상태는 409다. replay는 정책/ledger DML을 실행하지 않는다.

성공 반환은 정확히 `{actorId,targetId,version,mutationId,changes,replayed}`다. 기존 view-only snapshot을 writable로 바꾸지 않는다. 권한/원문/ledger를 커밋 전과 커밋 뒤에 다시 확인한다. 이 관찰은 최종 조회 이후의 영구 불변이나 전역 CAS를 보장하지 않는다.

## 실패와 시험

START false/throw 뒤 실제 active owned transaction이면 rollback하고 종료를 확인한다. inherited transaction은 rollback하지 않는다. COMMIT 호출은 한 번뿐이다. COMMIT 응답이 모호하면 503이고 이미 커밋된 변경을 보상·재실행하지 않는다. 커밋 후 권한 상실/원문 변화도 실패로 반환하며 이미 적용된 변경을 취소하지 않는다. rollback 실패는 503이며 정리 성공을 주장하지 않는다.

시험은 고정 PHP 8.2 WordPress 이미지의 `--network none` synthetic WP/SQL ports로 수행한다. 정상 CAS/부재/replay/충돌, raw unknown 보존, 세션·password·role·marker·expiry 경계, 마지막 위임 관리자, BEGIN/rollback/ambiguous COMMIT, post-commit unknown 원문 변화, 재진입 및 ledger 상한을 검증한다. SQL double의 성공은 실제 Stage/MariaDB transaction, HTTP CSRF/nonce, runtime 활성화 또는 고객 권한 변경의 증거가 아니다. 데이터베이스/스토리지/계정 생성 및 원격 변경은 수행하지 않았다.
