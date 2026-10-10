# 관리자 목록 편집 왕복 시 표시할 열 유지

MVP #42. 기존 `/admin`의 resource/id/q/status/sort/page URL 복원과 편집 후 목록 복귀는 이미 구현되어 있었다. 추가로 같은 업무 분류에서 사용자가 선택한 작성자·수정일·공개 위치 열 표시가 편집 화면 진입 시 그리드 unmount로 사라지는 실제 누락을 보완한다.

`AuthenticatedWorkspace`가 현재 resource의 세 보조 열 표시 상태만 메모리에 유지하고 `ContentGrid`에 전달한다. 같은 resource에서 편집·저장·목록 복귀, 상태/정렬/검색/페이지 변경, 알려진 뒤로/앞으로 이동은 선택한 열 표시를 유지한다. 다른 resource로 이동하면 초기값으로 되돌리며, 다시 이전 resource를 선택해도 이전 선택을 복원하지 않는다. 계정·권한 목록·SSR 초기 조회 범위가 바뀌면 기존 선택을 초기화한다.

`ContentGrid`에는 선택적인 controlled visibility와 변경 callback을 추가했다. 부모가 이를 전달하지 않는 기존 호출은 그리드 내부 상태와 resource 변경 초기화를 그대로 사용한다. 입력과 callback은 세 보조 열만 포함하며 제목·분류·상태·작업 열의 숨김이나 권한 변경은 허용하지 않는다. 열 선택은 history·URL·cookie·localStorage·서버에 저장하지 않는다. 기존 목록 새 조회, 저장/상태 변경 권한, 쓰기 gate, API 및 정본 자료는 변경하지 않는다.

## 검증 범위

기존 코드에서 편집/저장 후 및 dirty 이동 취소 후 목록 복귀의 열 보존 테스트가 실제로 실패했다(RED 2/6). 수정 후 신규 8개 테스트는 편집 저장 왕복, 필터·정렬·페이지 URL 유지와 fresh 목록 조회, dirty 취소, 같은 resource 필터/페이지 변경, Back/Forward, 다른 resource/actor/SSR scope 초기화, controlled callback을 확인한다. 기존 standalone grid와 탐색·저장·초안 생성·이력·휴지통·공개 상태·일괄 작업 회귀도 함께 실행한다.

단위 UI 검증이며 이 체크포인트에서 실제 운영 계정 쓰기나 원격 브라우저 수용을 수행하지 않는다. 새로고침·새 탭·다른 계정으로 열 선택을 지속하는 기능은 포함하지 않는다.
