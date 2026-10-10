# CP145–146 공개 입양 목록 화면

MVP #42/#60. `/public/animals`에서 기존 익명 동물 API를 사용하는 Next 서버 렌더링 목록을 연결했다. 기본 조건은 `available` 첫 페이지이며 원래 네 분류명, 조회 순서, 필터를 유지한다. 사진·신청 URL을 권한 없이 추가하지 않는다. 카드 상세 이동은 기존 `/?animal={UUID}`다.

정규 입력은 CP143의 아홉 필터다. Next가 decode한 query의 unknown key, 배열, undefined, 비정규 페이지·숫자 표현은 source 조회 전에 거절한다. 탭·페이지 링크와 실패 시 재조회 링크는 필터를 보존한다. 날짜 미상·체중 미정 등 원본 null을 유지하며 상태 축과 공개 분류를 혼동하지 않는다.

metadata와 본문은 primitive cache key로 동일한 React 렌더 요청의 receipt를 공유한다. 프로세스 전체 공개 캐시는 만들지 않는다. 정상 receipt만 원래 `/?view=adopt&tab=...&page=...` canonical을 설정하고 파일럿은 noindex다. 원본 400/404는 notFound, 409/503은 자료를 표시하지 않는 안내와 재조회 링크로 처리한다. 안내 페이지는 일반 HTML200이므로 오류 상태 코드 정합성을 완료했다는 뜻은 아니다.

공통 헤더는 Next의 현재 파일럿 pathname으로 해당 메뉴를 표시한다. `/public/animals`는 입양하기, 공개 글은 우리의 활동, 고정 페이지는 각각의 메뉴다. 기존 query URL의 root cutover나 rewrite를 적용하지 않는다. 모바일 목록은 500px 이하에서 한 열이며 사진·외부 신청 연결은 후속 구현 범위다.

CP143 source의 실제 stage 네 분류 익명 조회는 통과했다. 화면·라우트의 실제 stage 렌더링은 후속 배포에서 확인한다.
