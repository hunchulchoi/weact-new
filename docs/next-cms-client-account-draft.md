# CP332: 계정 생성·비활성화 변경안 검토

현재 `ClientAccountList`에 `ClientAccountDraft({page,scopeToken})`를 연결했다. Native accounts snapshot의 독립 create/delete 위임이 true인 작업에 대해서만 로컬 폼과 검토에 진입한다. `canEdit:false`는 유지하며 실제 POST/저장 callback/재인증 요청은 제공하지 않는다. 사용자에게는 “아직 저장되지 않았습니다”를 표시한다.

## 작업과 보호

생성 폼은 사용자명, 표시 이름, 새 계정 비밀번호를 한국어로 구분한다. CP305/324의 lowercase ASCII login3..60, displayName250 Unicode scalar/1000 UTF-8 byte 및 ASCII control 금지, 새 password1..4096 UTF-8 byte의 값 검증을 적용한다. 이름은 trim/normalize하지 않는다. UI에는 실제 저장 전 재인증 password 필드를 만들지 않는다.

`operation:'delete'`의 현재 제품 의미는 **비활성화**다. “비활성화 변경안 작성”과 “계정 비활성화 변경안 검토”로 표시하고 “로그인 접근 차단, 작성 자료는 보존됩니다”를 설명한다. 회원·작성글·사진의 영구 삭제를 제안하지 않는다. 현재 활성/nonself/보호 없음인 정확한 native target만 선택할 수 있다. 비활성/self/last_account_manager는 선택 불가이며 조작한 select 값도 검토 시 재확인한다. 삭제 wire/계정 backend를 이 slice에서 변경하지 않았다.

Standalone 컴포넌트에서도 snapshot의 exact fields, JS safe IDs/순서, 이름·version bound, false canEdit, 위임 booleans, 원문 보호 사유/actor 상태 정합성을 검증한다. 역할이나 콘텐츠 메뉴 권한을 추정하여 작업을 만들지 않는다. 기존 계정 목록의 native CRUD 용어는 독립 조회 계약으로 유지하며 새 작업의 효과를 별도 명확히 설명한다.

## 비밀번호와 scope

새 비밀번호는 uncontrolled password input과 해당 DOM ref에만 존재한다. React state, 검토 metadata, URL, storage, console 또는 반환 callback에 넣지 않는다. 검토 진입 때 값의 유효성만 확인한 뒤 즉시 DOM value를 비우며 재인증 원문과 혼합하지 않는다. 검토에서 다시 편집하면 사용자명/표시 이름은 유지하고 password는 다시 입력해야 한다고 안내한다. 취소/unmount/snapshot 교체 때 detached input도 비운다. 입력 DOM의 browser value semantics를 사용하며 앱에서 별도 trim/normalize하지 않는다.

Actor/version/현재 위임/target 상태·이름·보호와 전체 snapshot 또는 scope/source가 바뀌면 폼/검토/UUID를 폐기한다. 목록 새로고침이 시작되면 기존 페이지와 함께 draft를 unmount하며 읽기 실패/401/403 뒤 private draft를 복원하지 않는다. Handler는 현재 frame과 전체 receipt를 재확인해 stale closure나 in-place receipt 변경을 그대로 승인하지 않는다.

UUIDv4는 새 로컬 작업에서 한 번 생성한다. 같은 draft의 검토·다시 편집에서 유지하고 취소/새 작업/새 owner 때 폐기한다. 아직 ledger나 HTTP retry에 사용하지 않는다. 실제 저장 연결 시 확정 payload의 idempotency/CAS와 현재 authority를 native에서 다시 검증해야 한다. 로컬 검토 및 과거 reauthentication proof는 영구 권한이 아니다.

IME composition/Enter229, inert/aria-disabled, detached/stale handler는 검토를 실행하지 않는다. 취소는 값을 지우고 현재 작업의 시작 버튼에 focus를 복구하며 검토 heading 및 다시 편집 첫 필드로 키보드 focus를 이동한다. Mobile500 이하에서 입력과 버튼은 min-width0/전체 너비, 텍스트는 줄바꿈한다.

## 증거와 한계

Missing 실제 컴포넌트/본화면 연결 RED에서 제품 구현 GREEN으로 진행했다. 집중 테스트는 본화면 연결, 독립 위임, 보호 target, current proof 폐기, UUID, IME, no-op/취소, ordinary rerender에서 입력 보존과 review/unmount에서 clearing, escaped text/SSR inert 및 fetch/storage/logging 미사용을 검증한다. 기존 목록과 CP305 input 회귀도 실행한다.

이 단계는 현재 계정관리 화면의 **로컬 변경안 검토 기능**이다. 실제 계정 생성/비활성화, 비밀번호 재인증 submit, native CAS/세션 철회, runtime write 활성화 또는 실제 OS IME/E2E 수용 증거는 아니다. 계정·DB·Stage·Git·Plane 변경과 고객 자료 쓰기는 수행하지 않았다.
