# CP150 공개 안내 페이지 SSR 시범 경로

신규 `/public/pages/{page}`는 저장된 네이티브 페이지 receipt를 SSR로 표시한다. async route params의 `page`는 `about`, `volunteer`, `donate`, `stories` 네 개만 허용하며 decoded query key는 하나도 허용하지 않는다. 임의 alias, 기본 페이지 선택, static fallback 또는 실제 자료 대신 만든 안내 본문은 없다. 기존 root URL·nginx·테마 라우팅을 바꾸지 않는다.

`loadPublicPagePage(page)`는 문자열 primitive key의 React `cache`를 이용한다. 같은 renderer request의 `generateMetadata`와 본문이 하나의 `PublicPageSource.detail(page)` 결과를 공유한다. 해당 source는 이미 전체5초 안에 익명 네이티브 GET 두 번과 전체 receipt 비교를 수행한다. process/global/persistent cache를 만들지 않고 다음 renderer request에는 새로 조회한다. validated ready receipt는 freeze해서 전달한다.

화면은 CP148 `PublicPageView({content})`로 검증된 정확한8필드만 렌더링한다. 본문은 escape된 일반 텍스트이며 HTML·사진·접수·후원 PG 권한을 추가하지 않는다. 날짜 미상은 그대로 null이며 생성·수정 시각을 공개일로 대체하지 않는다. 공통 public layout의 원래 로고·한국어 메뉴·footer를 사용하고 page가 하나의 `main#main`을 제공한다.

모든 시범 경로는 noindex/nofollow다. 정상 응답의 canonical은 고정 origin `https://weact-new.devfor.link/?view={page}`다. 제목은 검증된 원문, description은 검증된 summary 앞200 Unicode characters이며 OG website 제목/설명/URL도 같은 receipt를 사용한다. 기사 게시일을 만들어 넣지 않는다. retry 화면은 이전 제목·본문·날짜·canonical/OG receipt를 재사용하지 않는다.

소스400/404와 잘못된 slug/query는 `notFound()`로 처리한다. 소스409는 변경 안내, 503/설정·예상 밖 오류는 고정 한국어 장애 안내와 같은 pilot URL의 다시 불러오기 링크를 제공한다. 내부 예외/SQL/인증 정보는 노출하지 않는다. **이 친절한 retry 화면은 일반 SSR HTML이며 409/503 HTTP 상태 코드 응답이라는 뜻이 아니다.** Next page component는 임의 응답 상태를 설정하지 않으므로 현재 시범 구현은 통상200 HTML을 반환한다. 공개 root cutover 또는 HTTP 상태 parity 완료로 주장하지 않는다. `notFound`도 streaming이 시작된 실제 응답 상태는 Next의 동작에 따르며, 실제 HTTP 검수는 별도다.

새 파일은 route/loader/test/doc 네 개다. 기존 source/value/컴포넌트/공통 layout/bootstrap 및 고객 DB를 수정하지 않는다. 검증은 Node24.21 unit/SSR 문자열 렌더링으로 실제 PublicPageView를 사용한다. renderer-request cache는 단위 테스트에서 요청별 React cache mock으로 확인하며 실제 RSC/HTTP 공유·배포·canonical 검수 증명과 구분한다.
