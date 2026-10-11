# CP349 게시판 표시 설정의 CMS 통합

관리자 콘텐츠 화면은 현재 native 세션으로 게시판 표시 설정을 읽은 경우에만 `/admin/board-layouts` 링크를 표시한다. 콘텐츠 메뉴 권한과 별개로 표시 설정 열람이 허용될 수 있다. 여러 권한 응답의 담당자 ID가 다르면 메뉴와 콘텐츠를 폐기한다. 설정 본문, 버전, 쿠키, nonce는 탐색 메뉴 props에 넣지 않는다.

기존 플러그인 adapter는 `ClientManagementResourceAccess`와 `BoardLayoutBridge`를 한 번씩 로드하고 고정 세션 bootstrap 및 두 REST 경로를 등록한다. 로드 시 옵션 생성·기본값 저장·계정 생성·DDL은 없다. 기존 게시판의 다섯 표시형을 CMS에서 관리하며 WordPress의 테마·플러그인·일반 설정 관리 기능은 추가하지 않는다.

메뉴 누락과 담당자 불일치를 먼저 실패하는 테스트로 확인했다. 현재 권한 성공·거절·익명·다른 담당자 및 기존 관리자 탐색을 로컬에서 검사했고, pinned WordPress의 실제 플러그인 부팅으로 고정 hook/REST 등록을 확인했다. 이는 실제 관리자 계정의 Stage 저장 성공을 뜻하지 않는다. Stage 일반 쓰기는 계속 비활성 상태다.

클라이언트 계정의 기존 관리자 redirect가 새 세션 bootstrap을 가로채는 문제도 실제 호출 RED로 확인했다. bridge가 활성화된 고정 GET 요청만 통과시키고, 나머지 요청은 기존 redirect를 유지한다. bootstrap 자체의 인증·정확한 query 검증은 그대로 적용한다.
