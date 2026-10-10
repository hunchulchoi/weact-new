# 휴지통 상태 전환 컴포넌트 초기화 경합

CP205–208 정확한 전체 테스트 tree에서 기존 `trash-workspace` 첫 시나리오가 실패했지만, 같은 tree의 단독 실행 11개는 통과했다. 실패 화면은 휴지통 상태·busy false·활성화된 되돌리기 버튼·오류 없음이며, 초안 복원 안내는 없었다. 기존 타임아웃을 늘리거나 assertion을 지우지 않고 초기 생명주기와 비동기 응답을 따로 조사했다.

실제 TrashActions의 초기 passive effect는 sequence를 올리고 active controller를 abort한 뒤 busy를 초기화했다. 새 컴포넌트가 mount되어 초기 effect 전에 요청을 시작하면 정상 요청이 이 초기화에 의해 취소된다. Workspace는 취소된 응답을 버리므로 사용자는 오류 없이 원래 휴지통 화면에 남을 수 있다.

새 회귀는 실제 컴포넌트의 mount 직후 layout 단계에서 버튼 이벤트를 보내고 `Response.json()` 완료를 지연한다. 원래 소스에서 현재 untrash signal이 취소되는 RED를 재현했다. 실제 keyed draft→trash→새 untrash 컴포넌트 전환에서도 같은 signal 취소를 재현했다. 초기화 중첩에 관한 결정적인 제품 결함 증명이며, 보존된 전체 실행 로그만으로 당시 스케줄러의 정확한 순서를 확정했다고 주장하지 않는다.

owner 초기화와 cleanup을 `useLayoutEffect`로 옮겼다. 새 컴포넌트의 초기화가 상호작용 전에 완료되고, owner/version 변경 때 이전 요청과 오류를 paint 전에 폐기한다. mutationId 재시도·중복 요청 차단·서버 응답 검증·Workspace generation fence는 그대로다. 일반 실패는 기존 입력과 안내를 유지하고, 다른 owner의 늦은 실패는 표시하지 않는다. React StrictMode cleanup/setup 및 unmount abort도 확인한다.

신규 4개 중 실제 RED 2 FAIL/2 PASS → 최종 신규 4개와 관련 39개, 6 suite/43 PASS이다. 기존 `trash-workspace` 11개를 수정 없이 포함했고 TypeScript `--noEmit`도 exit 0이다. 새 테스트의 matcher/type 오류는 테스트 작성 중 별도로 수정했으며, baseline RED의 두 실패는 각각 실제 signal.aborted 검증 실패였다. 테스트 대기 시간을 변경하지 않았다.

증거: `artifacts/next-cms-trash-mount-race-{red,green,typescript}.log`. 실제 원격 휴지통 쓰기·고객 자료·쓰기 gate·API·Git/Plane 변경 없이 UI 소스와 오프라인 회귀만 변경했다.
