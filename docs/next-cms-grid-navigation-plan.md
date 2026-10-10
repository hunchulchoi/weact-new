# CP90 관리자 목록 탐색 개선

Plane #42 MVP개발. 콘텐츠 그리드의 분류·검색·상태·정렬·페이지/글 진입을 URL로 복원하고 중요한 열과 선택 보조 열을 구분한다. 고객 정본/쓰기 권한을 바꾸지 않는 UI·조회 개선이다.

URL은 `/admin`과 resource/id/q/status/sort/page만 허용한다. q는 wellformed Unicode·ASCII controls 없는 UTF8 최대400bytes이며 trim/내용 변경을 하지 않는다. 상태는 all/publish/draft/private/pending/future/trash, 정렬은 기존5값, 페이지1..100000 canonical 정수다. query 중복/array/unknown은400. id는 resource와 함께 canonical wp:safeInteger이며 원천 id와 교차하지 않는다.

브라우저에는 URL 상태만 history로 기록하며 rows/본문/nonce/계정 권한을 보관하지 않는다. 메뉴/상태/정렬/페이지/글 선택은 history에 남기고 검색 타이핑은 replace로 기록한다. 뒤로/앞으로는 현재 허용 resource만 복원하고 원천 서버에서 목록/상세를 새로 읽는다. 저장·업로드·복원·상태 변경·한글 조합 중 탐색을 차단하고 dirty 입력 이동에는 기존 확인을 적용한다. 취소는 이전 history 위치로 복귀한다.

SSR은 URL 필터/페이지를 그대로 초기 props와 원천 query에 사용한다. 보조 열은 작성자/수정일/공개 위치이며 제목·분류·상태·작업은 계속 표시한다. 선택은 현재 화면에만 유지하며 localStorage/cookie/공유cache에 저장하지 않는다. 컬럼 설정은 조회/권한 범위를 넓히지 않는다.

일괄 공개/숨김·운영 전체 수용은 본 탐색 체크포인트 완료와 별개로 남긴다.

## 구현 및 검증

서버 진입·순수 URL 검증·워크스페이스 history 연결·보조 열 선택을 구현했다. URL은 지정된 로컬 관리 주소만 생성하며 원문 검색어를 임의로 trim하거나 초과 입력을 잘라내지 않는다. 한글 조합 중에는 검색 적용을 미루고 검색어가 제한을 넘으면 입력을 유지한 채 오류를 안내한다. 브라우저 history의 기존 Next 상태를 보존하고 자체 위치 번호와 URI만 기록한다. 다른 세션/권한/초기 문서 props가 도착하면 진행 요청과 사적인 화면 상태를 폐기한다.

전체 회귀 첫 실행의 이력 조회 실패 2건은 단독 재실행에서 통과했지만, 추가 재현으로 컴포넌트의 초기 passive effect가 클릭 직후 요청을 취소하는 실제 순서 문제를 확인했다. 초기 owner reset을 layout effect로 옮겨 화면 상호작용 전에 수행한다. 실제 React StrictMode와 owner 변경·늦은 응답을 포함한 재현 6건은 RED4/6→GREEN6/6이다. 대기 시간을 늘려 통과시킨 수정은 아니다.

신규 URL117·SSR11·탐색20·열선택13·초기화경합6건. 개별/기존 관련 회귀와 전체 Next 3,675 PASS/1 skip, TypeScript 및 정확한 체크포인트 tree의 production build가 통과했다. UI 단위·서버 entry 검증이며 이 체크포인트에서 로그인한 실제 브라우저 500px 화면/운영자 사용성이나 실제 OS IME 합격을 주장하지 않는다.
