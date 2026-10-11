# CP340: CMS 계정 변경의 재인증·저장 확인창

신규 `ClientAccountConfirmation`은 검토된 계정 생성/비활성화 변경안의 확인 primitive입니다. 기본 저장을 활성화하거나 기존 계정 목록/초안/라우트/서버/native 게이트를 수정하지 않습니다. WordPress 전체 계정 기능을 복제하는 작업이 아닙니다.

## 호출 계약

```ts
<ClientAccountConfirmation
  page={currentAccounts}
  scopeToken={currentOwnerScope}
  reviewed={{snapshot:reviewedAccounts,patch:passwordFreePatch}}
  ready={false}
  onConfirm={trustedOptionalSave}
  onComplete={safeReceipt => {/* 현재 목록 재조회는 호출자의 책임 */}}
  onCancel={() => {/* 검토 닫기 */}}
/>
```

`ClientAccountConfirmationProps`와 `ClientAccountReviewedPatch`는 컴포넌트 파일에서 export합니다. patch는 CP305 입력에서 password/reauthPassword만 제외한 정확 create 5키 또는 delete 4키입니다. create에는 operation/version/mutationId/login/displayName, delete에는 operation/version/mutationId/targetId가 있습니다. 비밀번호를 review props에 포함하면 거절합니다.

page와 reviewed.snapshot은 exact read DTO, 1000개 이하 ID 오름차순 목록, native 보호 표시/독립 생성·비활성화 위임/현재 actor 위임 일치까지 검증합니다. 전체 현재 스냅샷과 검토 스냅샷이 같고 patch.version도 같아야 합니다. canEdit은 기존 계약대로 정확 false입니다. true로 바꾸거나 역할에서 권한을 추정하지 않습니다.

`ready===true`와 `onConfirm`이 모두 있어야 hydration 이후 form이 나타납니다. 둘 중 하나가 없거나 SSR이면 비밀번호 필드/form/submit이 없습니다. readiness는 UI 연결 조건일 뿐 현재 서버 권한이나 쓰기 게이트가 아닙니다. trusted callback은 반드시 native 재인증/현재 독립 위임/CAS/fixture 게이트를 검사하는 실제 서버 경로를 사용해야 합니다. 이번에는 실제 화면이나 POST에 연결하지 않았습니다.

## 비밀번호와 요청 수명

생성 시 새 계정 비밀번호와 현재 로그인한 내 계정 재인증 비밀번호를 별도 한국어 필드로 입력합니다. 비활성화는 현재 내 계정 비밀번호만 입력합니다. password는 uncontrolled DOM/ref만 사용하고 React state/review/storage/URL/log에 두지 않습니다. 원문 값은 trim/normalize하지 않으며 유효 UTF-8/1~4096바이트를 검증합니다. 전체 JSON 요청의 UTF-8 크기도 32KiB 이하입니다. browser password input의 기본 값 처리 범위 안의 값만 전달하며 임의 byte 입력기를 제공하지 않습니다.

submit 직후 두 DOM 값을 지우고 exact CP305 input과 AbortSignal을 trusted callback 한 번에 전달합니다. React state에는 phase와 고정 한국어 안내만 있습니다. 전달한 credential 문자열의 보관·로그를 막는 것은 trusted callback의 책임이며 JavaScript immutable 문자열의 물리적 메모리 삭제를 보장하지 않습니다.

- oneflight와 같은 mutationId 재전송 거절, IME/inert/현재 scope 검사를 적용합니다.
- 저장 중 spinner/status/aria-busy가 표시됩니다.
- actor/version/위임/대상/보호를 포함한 전체 receipt의 in-place 변경도 submit/응답 처리 시 다시 검사합니다.
- props scope/source/review/callback/readiness 변경·cancel·unmount는 DOM을 비우고 진행 중 signal을 abort합니다.
- callback이 abort를 무시해도 45초 caller deadline 뒤 화면은 종료되며 늦은 결과는 무시됩니다.
- timeout/network/잘못된 receipt 뒤 자동 재시도나 해당 확인창에서 재전송을 하지 않습니다. 원문 backend error는 표시하지 않습니다.

실패·취소가 native commit rollback 증명은 아닙니다. 불명확한 결과에는 미저장이라고 단정하지 않고 현재 계정 목록 확인과 재검토를 안내합니다. caller는 성공 여부를 확인하고 중복 변경을 방지할 native mutationId 계약을 유지해야 합니다.

## 성공 계약

정확 6필드 `{actorId,operation,targetId,version,mutationId,replayed}`만 허용합니다. 현재 actor/op/UUID, 새로운 SHA receipt version, 양의 safe target ID를 확인합니다. delete 대상은 검토된 현재 활성 nonself/unprotected 계정과 같아야 하며 create ID는 현재 목록에 없고 self가 아니어야 합니다. replayed는 boolean입니다. decoder 뒤에도 현재 receipt를 다시 검사하고 password-free 새 객체만 onComplete에 전달합니다. 콜백 예외가 새 저장이나 원문 에러 출력으로 이어지지 않습니다.

operation `delete`는 **계정 비활성화**입니다. 화면은 “로그인 접근 차단, 작성 자료는 보존됩니다.”로 안내하며 영구 삭제로 표시하지 않습니다. 활성 여부와 self/마지막 계정 담당자 보호는 현재 native DTO에 있는 정보만 사용합니다.

## 검증 범위

Synthetic component action 테스트로 create/delete 실제 콜백, DOM clear/SSR inert/기본 닫힘/안전 결과/재진입/현재 자료 변경/late callback/IME/inert/timeout/32KiB escaping bound를 확인합니다. 실제 Stage 고객 계정 변경, WP 공급자 고급 기능, 서버 gate 활성화, 새 native 등록을 주장하지 않습니다.

```sh
npm test -- --run tests/client-account-confirmation.test.tsx tests/client-account-draft.test.tsx tests/client-account-list.test.tsx tests/client-account-change-input.test.ts tests/client-account-mutation-http.test.ts
npm run typecheck
```
