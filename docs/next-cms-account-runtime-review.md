# CP356 계정 변경안에서 저장 확인으로 연결

`ClientAccountDraft`와 `ClientAccountList`는 기존 읽기·변경안 검토 흐름에 선택적인 저장 확인 연결을 제공한다. 두 컴포넌트 모두 `ready=false`가 기본이며, 다음 callback을 받는다.

```ts
onConfirm?: (input: ClientAccountChangeInput, signal: AbortSignal)
  => Promise<ClientAccountMutationResult>
onComplete?: (result: ClientAccountMutationResult) => void
```

현재 native DTO의 `canEdit:false`는 그대로 유지한다. 이 값에서 저장 권한을 추정하지 않는다. 명시적인 `ready=true`, 실제 callback, 현재 operation별 계정 위임과 보호 상태가 모두 맞을 때만 변경안 검토 화면의 `저장 확인`을 제공한다. 기본 읽기 전용 호출자는 재인증 필드나 저장 메뉴를 받지 않는다.

## 검토와 자격 정보

검토에 진입할 때 현재 계정 snapshot을 복사하고 password 없는 CP305 patch를 한 번 생성한다. 생성 patch는 operation/version/mutationId/login/displayName, 비활성화 patch는 operation/version/mutationId/targetId다. snapshot과 patch를 기존 `ClientAccountConfirmation`에 안정적인 객체로 전달하므로 같은 source의 무관한 재렌더가 입력 중인 자격 정보를 다시 초기화하지 않는다. 다시 편집해도 같은 변경안의 mutationId를 유지한다.

변경안 작성 단계의 새 계정 비밀번호는 검토를 열 때 즉시 DOM에서 지운다. 저장 확인창에서 생성 비밀번호와 현재 로그인 계정의 재인증 비밀번호를 구분해 다시 입력한다. 비밀번호는 기존 confirmation의 uncontrolled DOM/ref와 실제 trusted callback 호출에만 사용하며 draft state·review patch·URL·저장소·로그·성공 알림에 보관하지 않는다. 저장 확인 진입은 첫 비밀번호 필드로 포커스를 옮기고, 취소하면 자격 정보와 변경안을 지우고 작성 버튼으로 돌아간다.

## 현재 source와 완료

source 객체·전체 snapshot·scope·ready 및 runtime callback 변경은 변경안과 진행 중 confirmation을 폐기한다. source의 제자리 변경도 전체 비교로 거절한다. IME 조합 또는 inert 상태에서는 저장 확인을 열지 않는다. 비활성·자기 계정·마지막 계정 관리 담당자는 기존 보호 규칙을 유지하며, 비활성화는 로그인 접근 차단과 작성 자료 보존으로 표시한다.

기존 confirmation이 현재 receipt와 정확한 완료 결과를 검증한 뒤에만 변경안을 닫고 안전한 `onComplete` 결과를 부모에게 전달한다. List/Draft는 직접 POST나 자동 재시도, 목록 GET을 수행하지 않는다. 실제 호출자 wrapper가 성공 후 새 GET으로 source를 갱신한다. 오류·불확실한 결과는 성공 callback으로 전달하지 않으며 재시도 전에 현재 native 목록을 다시 확인해야 한다.

## 증거와 범위

실제 저장 확인 메뉴가 없던 RED부터 구현했다. 기본 읽기 전용·ready와 callback 조합·생성/비활성화 실제 confirmation·password 재입력·stable review·scope 및 callback 변경·진행 중 abort와 늦은 성공 폐기·잘못된 결과·mutationId 보존·IME/inert·포커스/취소를 검증한다. 기존 계정 목록·draft·confirmation 회귀를 유지한다.

이 체크포인트는 기존 CMS 계정 저장 확인 primitive를 잇는 UI seam이다. 계정 생성·비활성화 권한을 새로 부여하거나 일반 write gate를 열지 않는다. 실제 SSR/BFF/HTTP·native CAS 및 stage 고객 계정 쓰기 증거는 별도 통합 작업이며 이 로컬 UI 검증으로 대신 주장하지 않는다.
