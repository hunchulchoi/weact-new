# CP305 계정 생성·삭제 입력 계약

## 구현과 소유

신규 `contracts/client-account-change.ts`, 서버 전용 `server/client-account-change-input.ts`, 전용 테스트 및 이 문서의 4개 파일입니다. 기존 계정 조회 DTO, 읽기 화면과 `canEdit:false`는 변경하지 않습니다. 계정 생성/삭제 endpoint, native writer, 재인증, 실제 runtime 연결은 이번 범위가 아닙니다. 고객 계정/DB/S3/Git/Plane/stage 수정은 없습니다.

`clientAccountChangeInput(value)`는 exact discriminated payload를 새 allowlisted 객체로 반환합니다.

- create: operation/version/mutationId/reauthPassword/login/password/displayName만 허용.
- delete: operation/version/mutationId/reauthPassword/targetId만 허용.
- operation은 create/delete 두 값만 허용합니다. delete의 실제 비활성화/삭제 의미와 고객자료 보존은 후속 native 계약에서 결정해야 합니다. 이 parser는 DB에 어떤 작업도 수행하지 않습니다.
- version은 sha256: 뒤 소문자 64hex, mutationId는 canonical lower UUID4입니다. version은 문법만 확인하며 현재 snapshot과의 일치 또는 idempotency receipt를 보증하지 않습니다.
- targetId는 양의 JS safe integer입니다. 개발자/self/last-manager/disabled 보호와 account create/delete 위임은 native 현재 snapshot/권한에서 확인해야 합니다.
- role/caps/policy/resources/accounts/actor/ID/email/profile/native WP 필드 등은 허용하지 않습니다. symbol/nonenumerable extra key와 비표준 prototype도 거절합니다. 새 계정의 역할/최소 정책을 caller가 정하는 API가 아닙니다.

## 채택한 검증과 원문 보존

login은 기존 미활성 `ClientAccounts`에서 조사한 lowercase ASCII 3..60, 첫 글자 영숫자·나머지 영숫자/점/밑줄/하이픈을 채택했습니다. 해당 WIP 클래스는 호출하거나 등록하지 않습니다. 이 범위는 WordPress strict sanitize_user에 의해 기본적으로 변경되지 않는 보수적 부분집합입니다. pinned WordPress 7.1 코드의 wp_insert_user는 sanitize_user/pre_user_login/trim/max60/illegal_user_logins/username_exists 및 다른 훅을 적용합니다. Next의 문법 검사로 실제 사용 가능하거나 유일한 계정임을 판단하지 않습니다.

displayName은 현재 계정 조회의 label validator를 재사용해 1..250 Unicode scalar/1000 UTF-8 bytes, wellformed Unicode, C0/DEL 금지를 검사합니다. 원문의 공백/NBSP/정규화 형태 및 문자 그대로 적은 꺾쇠괄호도 보존합니다. readlabel은 빈 이름도 허용하지만 새 계정 입력은 빈 문자열을 거절합니다. 공백만 있는 이름에 별도의 임의 trim 규칙을 추가하지 않습니다. displayName은 plain label이며 실행할 HTML이 아닙니다. 기존 WIP의 80자 제한이나 이메일 초대 프로필을 활성 계약으로 가져오지 않습니다. native pre_user_display_name/filter/DB 저장 후 readback은 후속 책임입니다.

신규 password와 reauthPassword는 wellformed Unicode의 1..4096 UTF-8 bytes만 검사하고 trim/Unicode normalize/강도 추정/문자 재작성 없이 원문을 반환합니다. 실제 인증이나 password strength 정책을 추가하지 않습니다. C0 등도 독립적으로 삭제하지 않습니다. pinned WP 기본 wp_hash_password는 4096바이트 검사 후 bcrypt prehash에 trim을 사용하며 custom hash/filter는 별도 의미가 있을 수 있습니다. 이 parser의 원문 보존은 WordPress 해시 결과 또는 로그인 성공 보장이 아닙니다. 최종 native 재인증/해시 정책과 저장 후 확인이 필요합니다.

계약 객체에는 민감 credential이 포함됩니다. 검토 DTO, proof, 로그, 브라우저 저장소, 오류 응답에 객체 원문을 전달하면 안 됩니다. 이 parser는 출력/로그/네트워크를 만들지 않으며 모든 실패는 고정 일반 오류만 반환합니다. 실제 비밀번호를 테스트나 문서에 기록하지 않습니다.

## raw JSON 경계

`clientAccountChangeJson(bytes)`는 1..32768바이트 Uint8Array를 받고 기존 `clientPermissionsJson`/`cmsSourceJson`의 bounded decoder를 재사용합니다. fatal UTF-8, BOM, malformed JSON, decoded/escaped duplicate key, prototype key 및 정수 토큰의 지수/소수/음수·unsafe number를 거절합니다. 문자열 내부의 숫자나 JSON처럼 보이는 텍스트는 토큰으로 오인하지 않습니다.

반환값은 unknown이므로 반드시 이어서 `clientAccountChangeInput`에 전달해야 합니다. 이미 JSON.parse된 객체만으로 raw 중복키/숫자 lexeme를 복원할 수 없으며 공개 요청 handler는 raw 경로를 먼저 사용해야 합니다. raw bytes와 개별 필드의 바이트 상한은 독립적으로 유지합니다. 암호 원문 또는 임의 입력을 포함하는 구체 오류를 방출하지 않습니다.

## TDD 및 한계

새 모듈 없는 실제 missing-module RED 이후 구현했습니다. server 테스트 환경을 node로 지정해 jsdom의 cross-realm Uint8Array 차이를 제거했습니다. 이는 실제 Next 서버 Node runtime을 시험하는 설정이며 production 검사 완화가 아닙니다. symbol/nonenumerable 추가 필드를 통과시키는 1개 실제 행동 RED도 확보하여 exact own-key 검사로 수정했습니다.

검증 로그는 `artifacts/next-cms-cp305-account-input-{red,keys-red,green,related,typescript}.log`입니다. 합성 단위 입력 검증만 수행하며 실제 WordPress 계정 생성/삭제/인증, stage 계정 변경 또는 전체 #48 완료를 주장하지 않습니다. native actor/token/permission/locking/CAS/idempotency/재인증/자기계정 및 마지막 관리자 보호는 후속 통합에 남습니다.
