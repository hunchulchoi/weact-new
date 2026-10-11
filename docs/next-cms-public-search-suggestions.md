# CP159 공개 검색 자동완성 BFF

> 검색 source 설명은 [Next-only public search runtime](./next-cms-public-search-next-runtime.md)을 따릅니다. 과거 CP154 adapter 설명은 현재 구현의 동작 증거가 아닙니다.

신규 GET `/public/search/suggestions?q=...`는 CP154 `PublicSearchSource.search({q,page:1,mode:'suggest'})`를 읽는다. mode/page/URL을 사용자에게 맡기지 않고 기존 native Relevanssi+Nori 검색 순서를 사용한다. source는 한 GET만 수행하며 별도색인·빈결과 fallback·동일순위 반복조회/CAS를 만들지 않는다. 화면/헤더/전체검색 SSR/native endpoint 수정은 없다.

요청은 정확한 pathname과 단 하나의 q만 허용한다. unknown/duplicate/encoded key alias, invalid UTF8 replacement가 생긴 raw percent표기, fragment 및 `URLSearchParams({q}).toString()`과 다른 표기를 거절한다. space는 `+`, literal plus는 `%2B`, UTF8 percent hex는 대문자다. 입력 widget은 같은 URLSearchParams로 조립해야 한다. 정규형 query도 native SearchText raw480UTF8bytes/control/normalized120scalar 검증을 거친다. q원문을 native canonical query로 바꿔 source에 전달하므로 응답 query가 DOM입력 원문과 다를 수 있다. typed DOM값을 덮는 기능이 아니다.

**정규성 검사는 서버가 받은 Request.url 기준이다.** WHATWG Request/URL은 rawUnicode를 이미 canonical percentencoding으로 바꿀 수 있어 그 이전의 rawUnicode 표기와 동등한 encoded표기를 구별하지 못한다. reverse proxy/framework가 원래 byte표기를 먼저 normalize/decode했다면 그것도 되돌려 판별할 수 없다. 현재 처리 가능한 encodedkey aliases·소문자 percent·`%20` space·잘못된 percentUTF8는 Request.url에서 남은 표기와 canonical URLSearchParams를 비교해 거절한다. 직접 새 인코딩을 정본 입력으로 주장하거나 원래 네트워크 byte 전체를 검증했다고 말하지 않는다.

출력은 정확한 `PublicSearchPage`: `{query,mode:'suggest',page:1,hasMore,terms,items}`다. item최대6개이며 정확히 `{title,excerpt,label,url,titleSegments,excerptSegments}`만 허용한다. 각 segment는 `{text,highlight:boolean}`이고 empty text/holes/비정상 array/extras/invalidUnicode를 거절한다. 전체 segment text와 plain field가 같아야 한다. bounded plain segments를 escape한 staticmark 문자열로만 재구성해서 CP154 native-validator의 동일한 title/excerpt/label/term/URL 정책을 재검증한다. 입력 raw HTML을 받거나 출력하지 않으며 literal `<img>` 같은 일반 문자열도 React escape 대상이다. 이미 source가 생성한 정확한 local URL만 반환하고 absoluteURL조차 source DTO에서는 거절한다. HTML extras/nonce/숨긴 symbol/추가 array property를 조용히 전달하지 않는다.

incoming Cookie/Authorization/nonce는 읽거나 source에 전달하지 않는다. 성공·오류 모두 private/no-store, nosniff, noindex/nofollow/noarchive이며 Set-Cookie/공유 cache/인증별 Vary를 만들지 않는다. HEAD는 empty405, POST/PUT/PATCH/DELETE/OPTIONS도 explicit405 및 Allow:GET을 제공한다. GET 이외는 config/source를 해석하지 않는다.

handler 전체5초 deadline과 요청 AbortSignal을 확인한다. 별도 source deadline은 이미 fetch/stream 전체5초를 제한한다. 외부 handler는 ignored-abort/영구pending source도5초에 종료하며 source의 취소 후·timeout 후 늦은 DTO를 내보내지 않는다. 현재 source API는 외부 signal을 받지 않으므로 client취소 때 내부 native 조회가 즉시 중단된다고 주장하지 않는다. 그 조회도 source 자신의5초 limit로 끝난다. 오류는 허용된400/404/409/503 code/status pair의 새 고정 오류로 재구성하고 mutable message·예외·SQL·자격증명을 반환하지 않는다.

Dependency-injected `createPublicSearchHandler({config,sourceFactory})`는 오프라인 boundary 검증용이며 production route는 기본 fixed allowlisted source를 사용한다. 새 server/http, route, tests, doc만 구현했다. 실제 Native검색 운영코퍼스/WordPress없는색인/배포·stage UI검수는 이 checkpoint의 증명 범위가 아니다.
