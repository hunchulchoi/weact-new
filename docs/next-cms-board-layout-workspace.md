# CP344: 탭별 게시판 표시형 설정

기존 `CmsBoard`의 현재 설정을 Next 관리자 UI에서 읽고 한 탭씩 변경하는 workspace입니다. native 기본값은 구조 소식 gallery, 구조 동물 소식 feed, 언론 보도 feed, 공지사항 board, 활동 보고 board이지만 컴포넌트는 기본값을 생성하거나 오류를 기본값으로 바꾸지 않습니다. 전달된 검증 가능 native 설정만 표시합니다.

## 계약

`contracts/board-layouts.ts`는 browser-safe type/validator입니다.

- `BoardLayoutsPage`: exact `{actor:{id,label},version,writesEnabled,tabs}`.
- 탭은 `stories.rescue`, `stories.animal_updates`, `stories.press`, `stories.notice`, `stories.report` 순서의 정확 5개입니다.
- 행은 exact `{resource,label,layout,canEdit}`. layout은 gallery/board/feed이며 권한은 boolean입니다.
- actor ID는 양의 safe integer, version은 소문자 `sha256:` receipt입니다.
- labels는 제어 문자 없이 250 Unicode scalar/1000 UTF-8 byte 이내이며 탭 label은 비어 있지 않습니다.
- `BoardLayoutSaveInput`: exact `{resource,layout,version,mutationId}`. 소문자 UUIDv4, 원래 current version, 단일 탭만 전송합니다.
- `boardLayoutsValue`/`boardLayoutSaveInput`는 unknown extra/accessor/nonplain object/잘못된 enum·순서·타입·불완전한 array를 거절하고 새 안전 객체를 반환합니다. 원본 참조를 반환하지 않습니다.
- `BOARD_LAYOUTS_MAX_BYTES=32768`은 후속 wire source의 envelope 경계입니다. 이 단계는 decoded plain value 검증이며 원본 JSON duplicate key/숫자 lexeme/UTF-8·stream 제한은 후속 transport가 별도로 검증해야 합니다.

## 사용

```tsx
<BoardLayoutWorkspace
  initialPage={verifiedNativePage}
  scopeToken={currentActorScope}
  onSave={optionalTrustedSave}
  onReload={optionalTrustedRead}
/>
```

named export `BoardLayoutWorkspace`, `BoardLayoutWorkspaceProps`를 제공합니다. 자체 fetch/저장 경로를 만들지 않습니다. callback 미연결 또는 writesEnabled/canEdit false일 때 현재 값은 그대로 표시하며 해당 selector를 비활성화합니다. callback은 인증·현재 grant·native CAS·원본 write gate를 실제 서버에서 재검증해야 합니다. UI callback 존재 자체가 쓰기 권한을 부여하지 않습니다.

한국어 화면은 각 탭과 갤러리형/게시판형/피드형을 표시합니다. ‘전체’ 탭이나 검색 설정을 추가하지 않습니다. 원래 탭 순서와 현재값을 보존하며 사용자에게 구현용 개발 도구 설명을 노출하지 않습니다. CSS는 기존 녹색 #146d63, 44px controls, 500px 이하 한 열/안전한 줄바꿈입니다.

한 탭을 선택하면 그 탭의 현재값과 변경안을 보여주고 다른 selector를 잠급니다. 같은 값은 저장하지 않습니다. 취소하면 현재 값으로 돌아갑니다. submit 때만 새로운 UUID를 생성하고 정확 단일 탭 input으로 한 번 호출합니다. 저장 spinner/status/aria-busy를 표시합니다.

## 현재 권한과 결과 경계

현재 source object/actor scope/전체 원본 receipt/callback 변경과 in-place 자료 변화를 검사합니다. scope가 교체되면 진행 중 signal을 abort하고 이전 결과를 버립니다. own safe clone을 사용해 외부 객체를 수정하지 않습니다. IME/inert/oneflight/unmount guards가 적용됩니다.

성공 반환은 full page를 다시 검증합니다. actor ID/label은 같아야 하고 version은 새로워야 합니다. 요청된 탭의 layout만 원하는 값으로 바뀌어야 하며 다른 4탭 layout과 모든 탭 label은 바뀌면 안 됩니다. fresh writesEnabled/canEdit boolean은 그대로 받아 현재 readonly 전환을 반영합니다. 적용 직전에도 source/own receipt가 바뀌지 않았는지 다시 확인합니다. 응답이 다른 탭까지 덮어썼거나 shape가 잘못되면 적용하지 않습니다.

실패/timeout/진행 중 취소 후 저장을 자동 재시도하지 않습니다. 처리 결과가 불명확할 수 있으므로 실패를 미저장이라고 단정하지 않습니다. 같은 화면은 잠그고 선택적으로 `onReload`로 native 현재 설정과 grant를 새로 확인해야 다음 변경을 허용합니다. 원문 backend 메시지는 표시하지 않습니다. AUTH_REQUIRED/FORBIDDEN 실패는 이전 설정도 화면에서 제거합니다. 재조회도 actor ID/shape를 확인하며 fake empty/default 설정을 만들지 않습니다.

Save/reload 모두 45초 caller deadline으로 abort를 무시한 callback을 기다리지 않습니다. 종료 뒤 늦은 결과는 적용하지 않습니다. 이 timeout/abort는 서버 commit rollback 증명이 아닙니다. caller 및 native writer가 실제 publication과 옵션 CAS를 보호해야 합니다.

## 검증과 통합 범위

새 UI/decoded contract 60 tests, 관련 dashboard/account confirmation 포함 142 tests, whole typecheck를 실행합니다. 현재값 정확 표시, 한 탭 저장, 다른 탭 변경 거절, readonly current grants, scope drift/in-place 변조, authority wipe, reload, timeout, cancel, duplicate click, safe errors, SSR inert을 포함합니다.

```sh
npm test -- --run tests/board-layouts-value.test.ts tests/board-layout-workspace.test.tsx tests/dashboard-workspace.test.tsx tests/client-account-confirmation.test.tsx
npm run typecheck
```

이번 체크포인트는 실제 standalone UI와 계약입니다. native BoardLayoutBridge/source/메뉴/SSR/API 실제 연결은 별도 통합이며 기존 native/public option과 customer 데이터, write gates, Stage, WP 테마·플러그인 설정을 수정하지 않았습니다. 실제 stage에서 설정을 저장했다는 증거는 포함하지 않습니다.
