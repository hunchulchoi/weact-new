# CP306 개발자 정책 변경 재인증

## 실제 구현과 호출

`Weact\ClientPermissionReauthentication::authorize(array $input): array|WP_Error`는 CP302 exact7 입력을 검증하고 현재 WordPress actor를 **읽기만** 하여 재인증한다. 성공값은 exact `{actorId,targetId,version}`뿐이다. 비밀번호·해시·쿠키·nonce·role·capability는 반환하지 않는다.

이 함수는 후속 native writer가 서버 내부에서 호출할 primitive다. 외부 요청에 이 receipt를 넣으면 인가되는 API, 재인증 token/cache, 등록된 route/hook, 영구 grant/ledger, 실제 권한 저장은 없다. 현재 permissions snapshot의 `canEdit:false`와 일반 write gate를 그대로 유지한다. accounts 작업 재인증은 이 slice에 없다.

## 현재 native authority

1. `ClientPermissionChangeInput::validate()`의 exact7·raw password 규칙을 사용한다.
2. 기존 public 메서드 `ClientManagementBridge::snapshot('permissions')`가 현재 signed cookie, 읽기 권한, actor 비활성화, 명시 `weact_manage_client_policies === true`와 non-client 역할, 현재 client-only cohort를 확인한다. private bridge API를 호출하거나 변경하지 않는다.
3. 요청 snapshot version은 현재 version과 정확히 같아야 한다. self target은 거절하며, target은 이 native cohort에 실제 존재하고 활성 상태여야 한다. 대상 역할이나 ID를 만들거나 추정하지 않는다.
4. snapshot의 stored allow=true / deny·unset=false와 제안 boolean의 논리 변경만 비교한다. N/A는 제외하며, 변경이 없으면 422로 종료한다. unset→false를 변경으로 꾸미거나 재인증 성공을 가짜 저장 성공으로 반환하지 않는다.
5. 캐시를 비우고 current user를 reset한 뒤 기존 `CmsLogout::session()`으로 현재 signed online cookie와 만료를 다시 확인한다. fresh `WP_User`의 명시 developer/read 조건 및 raw disabled metadata를 재확인한다. administrator/manage_options만으로 개발자 권한을 부여하지 않는다.
6. `wp_check_password(rawPassword,freshUserHash,currentActorId)`를 한 번 호출한다. trim/normalize/해시 생성·업데이트·password reset을 하지 않는다. 반환은 정확히 true여야 한다. 실제 callback 예외도 안전한 503만 반환한다.
7. 현재 native permissions snapshot과 native session/actor를 다시 읽는다. exact cookie, actor/expiry, 전체 snapshot, roles/allcaps 및 password hash가 동일해야 한다. 마지막 actor 조회에서 비활성화되는 경우도 별도 raw metadata 검증으로 거절한다.

native snapshot version은 현재 read DTO digest다. 이 primitive는 추가 raw policy fields의 저장 CAS나 트랜잭션 lock을 제공하지 않는다. 후속 writer는 raw policy schema/소유권/receipt/merge와 최종 세션을 자체 트랜잭션 안에서 다시 확인해야 한다. 마지막 읽기 이후의 철회나 다른 프로세스 변경을 영구적으로 막는 보증이 아니다.

## 실패와 비밀 경계

- 입력 문법 오류 400.
- 쿠키 무효/만료·없는 actor·비활성 actor 401.
- developer/read 조건 철회·client role·self/비활성 target·비밀번호 불일치·쿠키 교체 403.
- 없는 client-only target 404.
- 오래된 snapshot·최종 snapshot/hash/인가된 role/cap 사실 변경 409.
- 논리 변경 없음 422.
- native source/metadata 모호성·잘못된 해시·native 예외 503.

기존 snapshot 자체의 concurrent drift가 이미 403을 반환하면 그 안전한 오류를 그대로 전달한다. 내부 오류 메시지·SQL·입력·password/hash를 출력하지 않는다. password는 검사 직후 로컬 참조를 해제한다. PHP/WordPress 객체·문자열의 메모리 보안 삭제나 기존 native session cache에 hash가 없다는 보증은 아니다.

## TDD

`artifacts/next-cms-cp306-native-reauthentication-red.log`는 missing 실제 class RED, `...-final-disabled-red.log`는 최종 actor 조회 비활성화 race의 실제 RED다. `...-green.log`에서 pinned PHP 174 assertions 통과, `...-related-green.log`에서 전용/input/기존 management 4 Python tests 통과.

실제 기존 `ClientManagementBridge`, `CmsLogout`, `ClientPermissionChangeInput`을 함께 호출하고 WP ports만 합성 fixture로 대체한다. raw whitespace/control/UTF8 password의 정확한 전달, 한 번의 password 검사, no-op, target/snapshot/권한/세션/해시 변경, SQL/중복 metadata 실패와 안전한 최소 receipt를 검증한다. pinned Docker network none/read-only repository이며 WP bootstrap·Stage·실계정·DB/S3·권한·gate·Git·Plane 쓰기 0이다. 실제 온라인 계정의 재인증 또는 운영 권한 변경 qualification을 완료했다고 주장하지 않는다.
