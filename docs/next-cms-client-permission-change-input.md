# CP298 권한 변경 입력 계약

## 범위와 실제 코드

새 `ClientPermissionChangeInput` 및 `clientPermissionChangeInput()`은 권한 변경의 **입력 문법**을 엄격히 검증한다. 현재 `ClientPermissionsPage.canEdit:false`, native read-only endpoint와 일반 쓰기 gate를 그대로 유지한다. 실제 권한 저장·재인증·변경 이력·영구 ledger·실계정 provisioning이 연결된 기능으로 보고하지 않는다.

입력은 정확히 아래 7개 필드이다.

- `version`: 현재 권한 snapshot의 `sha256:` + lowercase hex 64자리 receipt.
- `targetId`: 양수 JS safe integer. 이 값 자체는 대상의 weact_client 역할이나 접근 권한을 증명하지 않는다.
- `policyVersion`: 정확히 숫자 1. 현재 원본 policy version은 후속 native에서 별도로 확인하며 미래/알 수 없는 schema를 덮어쓰지 않는다.
- `resources`: 기존 콘텐츠 9개 ID만 정확히 포함하는 object. 각 resource는 view/create/edit/delete boolean만 받는다. about/volunteer/donate/stories.intro의 create/delete는 N/A이므로 false만 받는다.
- `accounts`: 독립적인 create/delete boolean. 메뉴 또는 개발자 권한으로 승격시키지 않는다.
- `mutationId`: 소문자 canonical UUIDv4. 후속 native 중복 요청 방지를 위한 입력일 뿐 현재 영구 idempotence ledger가 존재한다는 보증이 아니다.
- `reauthPassword`: 원문 그대로인 wellformed Unicode string, 1..4096 scalar 및 UTF8 최대 4096 bytes. 공백·ASCII control을 포함해 trim/normalize하지 않는다. 후속 native wp_check_password는 실제 actor의 재인증을 수행하고 안전한 실패만 반환해야 한다.

`ClientPermissionPatch`/`clientPermissionPatch()`는 password를 제외한 exact 6개 필드로 검토에 사용한다. 전체 credential 입력을 검토 UI, localStorage, 파일, 로그 또는 오류에 넣지 않는다. decoded input은 필요한 서버 요청 범위에서만 보유한다.

## 원문 보존 merge 계약

full 9-resource boolean proposal은 정본 정책 전체를 교체하는 권한을 부여하지 않는다. 후속 native merge는 현재 stored allow=true / deny·unset=false와 proposal boolean의 **논리 차이가 있는 항목만** 수정해야 한다. 논리 값이 같으면 raw metadata의 존재 여부·원문 값을 그대로 보존한다. 따라서 unset(false) → proposal false는 자동 deny 정규화 쓰기를 만들지 않는다.

기존 publish/home/adopt/popups 등의 알려지지 않은 정책 범위와 추가 metadata도 보존한다. 모든 논리 값이 같으면 실제 변경이 없는 no-op이며 확인/저장을 수행하면 안 된다. unset → 명시 deny만 바꾸는 별도 touched-state 작업은 이 slice에 없다. 검토는 실제 boolean 차이를 요약하되 before 원문 label(허용/거부/미설정/N/A)을 보존한다.

stored view=false와 edit=true 조합도 원문 설정을 유지할 수 있으므로 문법으로 수락한다. 기존 native 실행 정책은 view 거부 우선이며 이 계약은 edit 실행을 허가하지 않는다. UI가 논리 설정을 표시하는 것과 native current actor/권한/대상 객체를 재인가하는 것은 별개이다.

## Raw JSON 경계

`clientPermissionChangeJson(bytes)` 후 `clientPermissionChangeInput(value)`를 적용한다. raw body 최대 32KiB, fatal UTF8, BOM/잘못된 문법/trailing data, 모든 중첩 decoded duplicate key 및 integer lexeme aliases(1.0/1e0 등)를 거절한다. 정확한 object keys, plain objects, native ID/snapshot format, 9개 scope, boolean 및 N/A를 다시 검증한다. 알 수 없는 actor/role/capability/작업·메뉴/metadata 필드는 받지 않는다.

4096 ASCII-control password가 JSON escape로 확장돼도 합법적 전체 payload는 32KiB 아래다. password 속 JSON처럼 보이는 문자열이나 Unicode 값은 key/numeric scanner와 혼동하지 않는다. 모든 실패 메시지는 `Invalid client permission change` 고정이며 입력 값이나 credential을 포함하지 않는다.

## 후속 native 책임

정확한 signed online actor session, 명시 developer grant, 실제 exact weact_client 대상, 최신 raw policy schema/version/receipt, 재인증, 원문 보존 patch, 충돌/재시도 원자성을 후속 native writer에서 검증해야 한다. 이 decoder는 현재 권한이나 사용자 역할을 조회하거나 부여하지 않는다.

TDD missing-module RED → 실제 decoder GREEN 증거는 `artifacts/next-cms-cp298-permission-change-input-{red,green,related-green,typescript}.log`. synthetic 입력만 사용하며 Stage·운영 계정·DB/S3·Gate·Git·Plane 변경은 없다.

최종 오프라인 검증: 전용 입력 84 tests, 기존 권한 value/source 및 공통 JSON을 포함한 4 suites 170 tests 통과. 전체 `tsc --noEmit` exit 0.
