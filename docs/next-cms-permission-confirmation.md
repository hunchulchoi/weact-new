# CMS 메뉴 권한 저장 확인 (CP361)

`ClientPermissionConfirmation`은 검토한 CMS 메뉴 권한 변경안을 승인된 호출자에게 넘기는 클라이언트 확인창이다. 기존 권한표의 `canEdit: false`를 그대로 검증한다. 이 컴포넌트 추가만으로 관리자 화면의 저장이 연결되거나 네이티브 쓰기 게이트가 활성화되지는 않는다.

## 호출 계약

새 컴포넌트와 CSS, 전용 테스트, 이 문서만 추가했다. 기존 Editor/ChangeReview/source/native API는 변경하지 않았다.

- `page: ClientPermissionsPage`, `targetId`, `scopeToken`은 현재 서버에서 검증한 전체 권한표와 호출자 범위를 나타낸다.
- `reviewed: {snapshot: ClientPermissionsPage, patch: ClientPermissionPatch}`는 검토 당시 전체 권한표와 정확한 비밀번호 없는 6개 필드 변경안이다. 호출자는 snapshot과 patch를 복사하고 reviewed 객체와 콜백 identity를 안정적으로 유지한다.
- `ready?: boolean` 기본값은 false. `ready === true`와 `onConfirm`이 모두 있을 때만 hydration 이후 비밀번호 폼을 표시한다. readiness는 권한, 영구 grant, 서버 쓰기 설정을 대신하지 않는다.
- `onConfirm(input: ClientPermissionChangeInput, signal: AbortSignal): Promise<ClientPermissionMutationResult>`는 정확한 patch에 현재 내 계정 `reauthPassword`만 추가한다. 컴포넌트 자체는 fetch나 POST를 하지 않는다.
- `onComplete(result)`는 검증된 비밀번호 없는 receipt만 받는다. 호출자가 현재 권한표를 새로 읽고 적용해야 한다. `onCancel()`은 현재 검토를 종료한다.

## 현재 문서와 변경안

전체 page/snapshot의 모든 필드와 배열 순서를 비교한다(객체 키 순서는 무관). 12개 고정 카탈로그, 페이지 생성/삭제 N/A, 정렬된 최대 1000개 클라이언트, 250 Unicode scalar/1000 UTF-8 바이트 표시 이름, snapshot 4 MiB 제한을 검증한다. developer actor가 client 목록에 포함된 DTO는 거절한다. 대상은 현재 존재하는 활성 nonself 계정이어야 한다.

patch는 현재 version/target과 같아야 하며 `policyVersion: 1`, 소문자 UUID4, 12개 메뉴의 정확한 CRUD boolean 및 독립적인 accounts create/delete boolean이어야 한다. 페이지 create/delete는 false다. 현재 `allow`만 true이고 deny/unset은 false로 비교하며 실제 논리 변경이 없는 변경안은 확인하지 않는다. 전체 boolean 요청은 원문 정책 전체를 덮어쓰거나 unset을 deny로 정규화할 권한이 아니다. 네이티브 merge가 같지 않은 논리 항목만 변경하고 알 수 없는 원문 metadata를 보존한다.

receipt는 정확한 6개 필드, actor/target/UUID 일치, 새로운 SHA256 version, boolean replayed, 검토한 논리 변경 전체와 고정 순서가 같아야 한다. CMS 메뉴의 before 상태는 원문 snapshot 상태와 일치해야 한다. accounts snapshot은 boolean만 제공하므로 false의 원문 presence는 알 수 없다. 이에 해당하는 native before `deny` 또는 `unset`만 허용하고 실제 반환 상태를 그대로 보존한다. true는 before `allow`만 허용한다. 독립적인 네이티브 저장·원문 CAS·재인증과 최종 source authority fence는 승인된 onConfirm transport의 책임이다.

## 비밀번호와 처리 상태

현재 내 계정 비밀번호는 uncontrolled input/ref에만 두며 React state, review, URL, storage, log에 복사하지 않는다. well-formed UTF-8 1..4096 바이트, 요청 전체 32768 바이트를 검증하고 trim/normalize 없이 승인된 호출에만 전달한다. 호출 직전에 DOM을 비우고 폼을 제거한다. 취소, 소유 범위 변경, 언마운트에서도 detached DOM을 비운다. 승인된 호출자에게 전달한 비밀번호 수명과 브라우저/비밀번호 관리자 자체 동작까지 이 컴포넌트가 통제하는 것은 아니다.

한 번의 요청만 실행하며 진행 중 한국어 status/spinner와 aria-busy를 표시한다. IME 조합, inert, 비활성 DOM에서 전송·취소를 막는다. 전체 snapshot, target, scope, readiness 또는 콜백 변경 시 요청을 abort하고 이전 응답을 폐기한다. 리렌더 없는 제자리 변경도 클릭과 응답 검증 때 다시 확인한다. 동일 props의 단순 리렌더는 입력 중 비밀번호를 초기화하지 않는다.

호출자가 abort를 무시해도 45초에 대기를 끝낸다. 전송한 UUID는 동일 컴포넌트 인스턴스에서 재사용하지 않으며 실패·시간 초과·응답 불일치에 자동 재시도하지 않는다. 저장 여부가 모호할 수 있으므로 권한표를 다시 확인하고 새 변경안을 검토하도록 안내한다. 취소나 지연된 응답이 이미 서버에서 완료된 변경을 되돌렸다고 주장하지 않는다. raw 오류 문자열과 비밀번호는 UI에 표시하지 않는다.

## 검증

전용 테스트의 missing-module RED를 보존했다. 실제 native merge를 확인한 추가 RED는 accounts 원문 unset receipt 처리와 제자리 snapshot 변경 후 취소 시 DOM 비밀번호 제거 두 경계다. GREEN은 SSR inert, 명시 readiness, 42개 최대 논리 변경, 원문 보존, no-op, disabled/self, 전체 snapshot 교체·drift, IME/inert, 중복 제출, 취소/언마운트/45초, receipt 변조 및 private 오류 은폐를 검사한다. 모든 Vitest 실행은 `--maxWorkers=1`을 사용한다. 합성 callback 시험이며 실제 고객 정책 변경, Stage 게이트 변경, 네이티브 HTTP 저장 검증은 이 체크포인트에 포함하지 않는다.
