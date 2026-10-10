# CP309 — 개발자 권한 화면의 로컬 변경안 검토

## 실제 연결

`PermissionMatrixWorkspace`의 새 optional `allowDraftReview`는 기본 false입니다. `clientManagementEntry('permissions')`는 현재 개발자 전용 `ClientPermissionsSource.load()`가 성공한 뒤에만 true를 전달합니다. 계정 목록 경로, 오류 화면, 기존 기본 읽기 전용 호출에는 전달하지 않습니다. 서버는 함수 callback이나 cookie를 client props로 전달하지 않습니다.

활성 nonself 계정을 선택하면 현재 설정 표 아래 ‘변경안 검토 · 아직 저장되지 않음’과 `ClientPermissionEditor`가 표시됩니다. tracked 9메뉴 및 독립 계정 추가/삭제 위임을 편집하고 실제 변경 전후를 검토할 수 있습니다. ‘편집으로 돌아가기’는 초안을 유지하여 다시 검토할 수 있습니다. N/A는 고정이며 논리값 차이가 없으면 검토할 수 없습니다.

`onConfirm`은 연결하지 않습니다. 확인 버튼은 비활성이고 ‘로컬 검토만 가능합니다. 권한은 저장되지 않습니다.’를 표시합니다. `canEdit:false`를 변경하거나 실제 정책 저장 권한으로 해석하지 않습니다. fetch, 비밀번호, native mutation, 재인증, 계정 생성, role/cap 부여, 쓰기 gate 변경은 없습니다. 원문 unset을 false proposal로 표현하더라도 논리값이 같으면 저장 변경안으로 만들지 않는 기존 계약을 유지합니다.

## 현재 receipt와 선택 경계

- typed receipt를 매 렌더에서 검증하고 actor/version/전체 catalog·대상 정책의 fingerprint를 계산합니다. source 객체 또는 검증 내용이 바뀌면 선택과 초안을 즉시 폐기합니다. same-object mutation도 포함합니다.
- 계정 선택 변경, 선택 해제/재선택, local-review opt-in 철회에서 이전 proposal을 폐기합니다. 새 scope token은 receipt 객체·fingerprint·actor/version/target/opt-in에 묶이고 local authority epoch가 증가합니다. 이는 서버 권한 증명이 아닌 UI 작업 세대입니다.
- 선택 이벤트는 현재 original receipt를 다시 검증합니다. editor에는 original receipt를 전달하여 렌더되지 않은 객체 변경도 기존 draft/review callback guards가 다시 검사합니다.
- disabled 또는 self 대상은 local editor를 노출하지 않습니다. 외부 inert/aria-disabled, IME, unmount, captured old callback을 기존 editor guards로 차단합니다. OS IME나 실제 native 정책 저장은 이 체크포인트에서 검증하지 않았습니다.
- 열람 가능한 matrix의 저장 상태 표시와 실행 권한은 별개입니다. 후속 실제 쓰기에는 native 현재 개발자 인증·재인증·CAS·논리 변경 merge·감사·receipt가 계속 필요합니다.

## 문서 구조와 접근성

permissions 성공 entry는 workspace가 만드는 `main#main`과 h1 하나를 사용합니다. 상위 entry의 중복 main/logo/h1을 없애고 별도 ‘권한 관리 도구’ section에 현재 관리 메뉴와 로그아웃을 제공합니다. accounts 성공 및 오류 branch는 기존 outer main을 유지합니다. 원래 skip-link target `#main`은 하나입니다. review section은 기존 공식 녹색 #146d63과 500px 레이아웃을 사용하며 고정 sticky 메뉴를 늘리지 않습니다.

## 증명

Node 24.21.0 실제 baseline에서 local-review 미연결, SSR opt-in 누락, permissions 중첩 main을 RED로 재현했습니다.

- `artifacts/next-cms-cp309-local-review-red.log`: 10 FAIL / 9 PASS.
- `artifacts/next-cms-cp309-local-review-semantic-red.log`: 11 FAIL / 10 PASS.
- `artifacts/next-cms-cp309-local-review-first-green.log`: 21 PASS.
- `artifacts/next-cms-cp309-local-review-related.log`: 관련 12 suites / 366 PASS.
- `artifacts/next-cms-cp309-local-review-typescript.log`: 전체 TypeScript exit 0.

현재 기능은 실제 개발자 읽기 화면에 연결된 로컬 입력·전후 검토입니다. 실제 권한 저장 완료를 주장하지 않으며 runtime/Stage/DB/Plane/Git 변경은 수행하지 않았습니다.

## CP316 — 불가능한 actor/client 겹침 전체 거절

서버 CP303 decoder와 동일하게, 개발자 actor의 ID가 clients에 하나라도 포함된 receipt는 전체 무효로 처리합니다. 해당 client가 활성/비활성이거나 `allowDraftReview`가 true/false인지와 무관합니다. 다른 정상 대상이 있더라도 선택 메뉴·대상 정책 표·로컬 초안을 노출하지 않고 기존 고정 오류만 표시합니다. 이는 역할/권한을 새로 추론하는 처리가 아니라 이미 잠긴 permissions DTO의 actor/client 분리 조건을 UI 경계에서도 검증하는 것입니다.

same-object receipt가 이 불가능한 상태로 변경되면 이전 선택/표/초안이 즉시 폐기됩니다. 기존 원본 재검증과 detached DOM/owner guards로 렌더 전후의 captured 선택·검토 callback도 이전 정책을 되살리지 못합니다. 정상 개발자/클라이언트 분리 receipt의 읽기 및 로컬 검토 흐름은 유지합니다.

실제 수정 전 7 FAIL / 14 PASS를 `artifacts/next-cms-cp316-permission-matrix-red.log`로 확인했습니다. 수정 후 관련 8 suites / 223 PASS는 `artifacts/next-cms-cp316-permission-matrix-green.log`, 전체 TypeScript exit 0은 `artifacts/next-cms-cp316-permission-matrix-typescript.log`입니다. 제품 source의 변경은 actor ID를 먼저 검증하고 clients 비교에 사용하는 좁은 조건뿐이며 API/native/write gate는 변경하지 않았습니다.
