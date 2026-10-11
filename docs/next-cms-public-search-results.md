# CP162 공개 검색 결과 SSR 시범 화면

> 검색 source 설명은 [Next-only public search runtime](./next-cms-public-search-next-runtime.md)을 따릅니다. 과거 CP162의 native GET / Relevanssi 설명은 현재 구현의 동작 증거가 아닙니다.

## 범위

`/public/search?q=검색어&page=1`은 기존 WordPress Relevanssi + Nori 검색 정본을 소비하는 읽기 전용 SSR 화면입니다. 검색 색인이나 순위 계산을 새로 구현하지 않습니다. 기존 `/` 라우팅, 검색 폼의 제출 위치, 헤더 자동완성 및 native API는 변경하지 않습니다. 공개 사이트 전환 여부는 별도 체크포인트입니다.

신규 화면은 검색어, native 분류, 제목, 요약, 안전한 강조 구간과 이전/다음 페이지를 표시합니다. native 순서 및 중복 행을 유지하며 전체 건수·점수·정렬 옵션·날짜를 만들어 표시하지 않습니다. 결과는 텍스트이며 사진을 가져오지 않습니다.

## 요청과 정본

- async Next `searchParams`의 `q`는 필수 문자열입니다. `page` 생략만 1로 처리하며 명시 값은 정규 십진수 1..1000입니다.
- 배열·중복으로 나타난 값·미지 키·명시 undefined·native 검색어 제약 위반은 서버 설정 및 source 생성 전에 `notFound()`로 차단합니다.
- native `SearchText::query`와 같은 검색어 정규화/120 Unicode scalar/480 UTF8 byte 제약을 기존 `publicSearchQuery`에 위임합니다. 입력을 잘라 저장하지 않습니다.
- Next가 이미 디코딩한 쿼리 키/값에서는 `%71`과 `q`의 원래 바이트 차이를 복구하지 않습니다. 디코딩 후 배열/미지 키 검사를 수행하며 raw URL 정규성 검증을 주장하지 않습니다.
- `PublicSearchSource.search({q,page,mode:'results'})`의 단일 native GET이 순위 정본입니다. 순위는 변할 수 있으므로 두 번 읽어 순위 CAS를 발명하지 않습니다.
- React `cache`의 정규화된 검색어/정수 페이지 primitive 키로 한 renderer 요청의 metadata/body가 같은 source 결과를 소비합니다. 지속 캐시·브라우저 저장소·쿠키·nonce를 추가하지 않습니다.
- source 자체의 고정 origin/익명 요청/5초 전체 기한/512KiB/strict JSON/UTF8/HTML 강조 검증 계약은 CP154 문서 그대로입니다.
- 반환 결과 query/mode/page가 요청과 다르면 사용하지 않습니다. 공유 결과의 행·강조 구간·배열을 동결합니다.

## 렌더링과 내비게이션

`PublicSearchResults`는 raw HTML을 삽입하지 않습니다. `titleSegments`/`excerptSegments`의 plain text를 React로 escape하고 강조 boolean만 `<mark>`로 표시합니다. 구간을 합친 텍스트가 원문 필드와 일치해야 하며 미지 HTML 필드·미지 URL·잘못된 배열/필드는 차단합니다.

native가 허용한 `/?content={lowerUUID}` 및 `/?view=about|volunteer|donate|stories`만 링크로 사용합니다. 페이지 이동은 고정 `/public/search`에 `URLSearchParams`로 검색어와 실제 페이지를 인코딩합니다. 이전은 page>1, 다음은 native hasMore=true이며 page<1000일 때만 제공하며 행 수로 hasMore를 추측하지 않습니다.

SSR은 하나의 `main#main`을 사용하여 공통 skip target을 유지합니다. 공식 녹색 `#146d63`, 500px 모바일 단일 목록, 줄바꿈, 최소44px 링크 목표와 키보드 focus 표시를 제공합니다. JavaScript가 없어도 결과와 페이지 링크를 사용할 수 있습니다.

## 메타데이터와 실패

검증된 검색어/페이지로 원문 canonical `https://weact-new.devfor.link/?view=search&q=...&page=...`을 생성합니다. 시범 화면은 index/follow=false입니다. 순위 점수·게시/수정 시각을 metadata에 만들지 않습니다.

native 400/404는 `notFound()`, 409는 변경 안내, 503/설정 오류/미지 오류는 일반 재시도 안내입니다. 실패 시 이전 결과와 canonical을 재사용하지 않으며 원문 SQL/쿠키/오류 메시지를 노출하지 않습니다. 변경/일시 장애 안내는 정상 HTML로 렌더링되어 HTTP200일 수 있습니다. 임의 upstream 상태와 SSR HTTP 상태의 완전한 일치는 이번 범위가 아닙니다.

## 증거

`tests/public-search-results.test.tsx`와 `tests/public-search-page.test.tsx`는 실제 missing-module RED 이후 구현되었습니다. metadata/body 공유 테스트는 renderer-request cache mock으로 호출 공유를 검증하며 실제 Next RSC/HTTP 또는 stage 성능 증명으로 간주하지 않습니다. CSS/SSR/쿼리/강조/페이지/오류/요청 정합성 단위 검증과 TypeScript 결과는 `artifacts/next-cms-cp162-public-search-results-*`에 기록합니다. 기존 source/value/header/widget/BFF 파일은 수정하지 않습니다.

## CP166 시범 링크 및 스타일 분리

결과 root는 `weact-public-search-results`이며 하위 결과 스타일도 이 selector 아래에만 적용합니다. 헤더 widget의 `weact-public-search`와 공유하지 않습니다. 따라서 결과 padding/너비/강조 스타일이 헤더 검색 폼에 적용되지 않습니다.

`PublicSearchResults`의 `pilotLinks?:boolean`은 기본 false로 원문 링크를 유지합니다. 시범 SSR `/public/search`만 true를 전달하여 `publicPilotLink(raw)`의 엄격한 고정 매핑을 사용합니다. 정확한 `/?content={lowerUUID}`는 `/public/content/{UUID}`, 정확한 `/?view=about|volunteer|donate|stories`는 `/public/pages/{slug}`입니다. 도메인·encoded alias·중복/미지 쿼리·fragment·임의 경로는 매핑하지 않고 generic 오류로 거부합니다. 원문 canonical metadata는 변경하지 않습니다. 헤더 자동완성에서 같은 helper를 재사용하는 통합은 Root 담당입니다.

CP166 missing helper/실제 기존 class 충돌과 링크 미변환 RED 후 구현한 테스트는 `artifacts/next-cms-cp166-public-search-pilot-*`에 기록합니다.
