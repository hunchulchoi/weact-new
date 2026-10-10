# CP327: native 계정 작업 재인증 proof

`ClientAccountReauthentication::authorize(array $input): array|WP_Error`는 CP324의 정확한 생성/삭제 입력, 현재 signed WordPress cookie 및 accounts snapshot을 사용한다. 계정을 만들거나 삭제하지 않는 read/password helper다. Native writer, REST route, Next 저장 흐름과 아직 연결하지 않았으며 기존 `canEdit:false` 및 write gate도 그대로다.

## 현재 권한

`ClientManagementBridge::snapshot('accounts')`의 현재 전체 버전이 요청 version과 일치해야 한다. 생성은 create, 삭제는 delete 위임을 각각 확인한다. 다른 작업의 위임이나 CMS 메뉴 view/edit는 대체 권한이 아니다.

- 개발자: `weact_client` 역할 없음 + `allcaps.weact_manage_client_policies === true` + read.
- 위임 계정: 역할이 정확히 `['weact_client']`, 현재 raw version1 정책의 accounts 해당 create/delete가 boolean true + read.
- administrator/manage_options 또는 문자열 `'1'` cap만으로 개발자 승인을 하지 않는다.
- disabled actor, 사라진 사용자, 만료/폐기 토큰 및 worker session은 거절한다. Cookie 검증은 cached current-user를 그대로 사용하지 않고 user/meta cache를 지운 뒤 `CmsLogout::session()`을 다시 호출한다.
- 삭제 target은 현재 snapshot에 존재하고 활성이어야 하며 actor 자신이나 last active account manager 보호 대상이면 거절한다. 혼합 역할로 현재 clients 대상에서 빠진 계정은 missing으로 처리한다.

## 비밀번호와 최종 fence

입력의 새 계정 `password`는 이 helper에서 확인하지 않는다. CP324 syntax validate 이후 즉시 로컬 입력에서 제거한다. 재인증에는 원문 `reauthPassword`와 현재 fresh actor의 `user_pass` hash만 사용한다. `wp_check_password`의 반환이 strict boolean true여야 한다. false/1/`'1'` 등은 403이며 함수 예외는 원문 없이 503이다. 원문 credential은 trim/normalize하지 않는다.

비밀번호 확인 뒤 전체 accounts snapshot과 native actor를 다시 읽는다. Cookie 원문, actor, session expiry, 역할/caps, 현재 password hash, actor raw policy/status의 presence/value와 snapshot 전체가 일치해야 한다. Raw actor policy와 roles/caps stamp는 배열/scalar tree의 depth16/node10000/width1000/64KiB bound를 적용하며 object/reference/잘못된 UTF-8 또는 비유한 값을 허용하지 않는다. 중복 metadata, SQL 오류, malformed 상태/정책은 fail closed 한다.

현재 작업 위임과 삭제 보호도 마지막 snapshot으로 다시 확인한다. 공개 snapshot의 계정 추가/삭제/역할 제외/이름/disabled/delegation 및 보호 변화는 proof를 무효화한다. Actor의 unknown raw policy 변화나 absent→explicit status 변화도 동일한 mask의 snapshot이어도 거절한다.

## 반환과 실패

성공은 다음 password-free 값만 반환한다.

- 생성: `{actorId,operation:'create',version}`
- 삭제: `{actorId,operation:'delete',version,targetId}`

Cookie, nonce, session token, password/current hash, raw policy, 새 계정 password, role/cap은 반환하거나 저장하지 않는다. 입력 오류는 CP324 `INVALID_REQUEST`/400, 토큰/disabled actor는 401, 권한·재인증·보호는 403, missing target은 404, 현재 버전 또는 비교 drift는 409, source/malformed/예외는 generic 503이다. 검사 중 권한이 먼저 상실되면 해당 401/403을 우선 반환할 수 있다.

이 proof는 마지막으로 관찰한 현재 상태에 관한 한 요청의 결과다. 영구 grant, actor 역할 승격, 계정 CAS 또는 전체 DB snapshot이 아니다. 최종 관찰 직후의 변경을 잠그지 않으며 재사용·지연 저장 시 현재 권한을 대신할 수 없다. 실제 create/delete writer는 transaction 안에서 현재 계정 cohort, 보호 조건, 원문 상태, 요청 버전과 권한을 다시 잠그고 확인해야 한다. Uniqueness/hash/role assign/ledger 및 account lifecycle은 이 helper의 범위 밖이다.

## 검증

Pinned WordPress PHP 8.2 이미지의 `--network none` synthetic WP ports와 실제 Input/CmsLogout/ClientManagementBridge 클래스를 함께 사용한다. 개발자와 독립 create/delete 위임, default deny, stale version, 보호 target, 원문 password/strict true, token/role/caps/hash/raw actor metadata/cohort drift, 중복·SQL 실패를 검증한다. WP 생성/삭제/update 함수는 테스트에 제공하지 않는다. 이는 read-only helper proof이며 실제 Stage 계정, HTTP/CSRF, MariaDB 원자성 또는 운영 저장의 증거가 아니다. 고객 DB/Stage/S3/Git/Plane 변경은 하지 않았다.
