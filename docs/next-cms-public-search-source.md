# CP154 익명 Relevanssi + Nori 검색 source

기존 `CmsSearch::rest/search`의 `/wp-json/weact/v1/search` GET을 소비하는 서버 전용 adapter다. 새로운 검색 색인, 직접 Nori endpoint, 임의 URL 또는 다른 검색 fallback을 만들지 않는다. source 메서드는 `PublicSearchSource.search({q,page,mode})`이며 mode는 `suggest`/`results`, page는1..1000이다. UI 최소 입력2자와는 별개로 native가 허용하는1자 query도 이 adapter에서는 허용한다.

검색어는 `SearchText::query`와 같은 순서로 검증한다. 원래 입력의 UTF8 최대480bytes/유효 Unicode/ASCII controls·DEL 금지 후 PCRE Unicode whitespace를 한 space로 collapse하고 ASCII space만 trim한 뒤1..120 Unicode scalar를 확인한다. 실제 pinned PHP에서 NEL U+0085 및 U+180E가 whitespace이고 FEFF/200B는 원문에 남는 것을 확인했다. JavaScript `trim`/`\s`로 대신하지 않는다. native에 canonical query/page/mode를 명시해 전달한다.

네이티브 응답은 정확한5키 `{query,items,page,has_more,terms}`, item은 정확한6키 `{title,excerpt,label,url,title_html,excerpt_html}`로 검증한다. suggest 최대6/results24개다. native 공개상태의 마지막 검증이 일부 후보를 제외할 수 있으므로 has_more=true가 항상 item 수와 같아야 한다고 가정하지 않는다. 원래 item 순서·중복과 Nori term 순서는 보존하고 재정렬·랭크 고정·CAS용 반복 검색을 하지 않는다. terms는 최대32개의 서로 다른2+scalar/320UTF8bytes 문자열이며 실제 native의 highlighter80scalar 필터보다 길 수 있다. terms가 없는 native early return은 item 없음/has_more=false여야 한다.

출력 `PublicSearchPage`는 `{query,mode,page,hasMore,terms,items}`다. item은 `{title,excerpt,label,url,titleSegments,excerptSegments}`이며 각 segment는 `{text,highlight}`다. raw HTML은 DTO에 없다. `title_html`/`excerpt_html`에 정확한 무속성 `<mark>`/`</mark>` 이외의 태그·중첩·빈 mark를 거부한다. native `htmlspecialchars`의 `&amp;`, `&lt;`, `&gt;`, `&quot;`, `&#039;`만 한 번 decode하고 재escape 원문 일치를 검사한다. decode된 segment 전체가 plain title/excerpt와 정확히 같아야 한다. DOM/HTML parser나 엔티티 추가 decode로 markup을 생성하지 않는다. 후속 React UI는 text를 escape해 렌더링하고 필요한 segment만 `<mark>`로 감싸야 한다.

plain title는 최대1200 UTF8bytes, excerpt는 native180scalar와 양쪽 ellipsis에 맞춰 최대182scalar/728bytes, label은 현재6분류 또는 활동 소식 fallback만 허용한다. 잘못된 원문·초과값은 truncate하지 않고 거절한다. URL은 Cms::link의 정확한 `/?content=lowerUUID` 또는 `/?view=about|volunteer|donate|stories`만 재생성한다. 현재 native allowlist origin의 absolute URL과 정확한 root-relative URL을 받아 동일한 local URL로 바꾼다. 임의 origin·user정보·port·fragment·추가/중복/인코딩 query·custom cms_page 링크는 거절한다. 이 제한 때문에 지원하지 않는 custom native 페이지가 검색에 포함되면 요청이503으로 거절된다. 별도 지원을 완료했다고 주장하지 않는다.

단일 익명 GET은 configured source origin allowlist, `credentials:omit`, `cache:no-store`, `redirect:error`, JSON Accept와 explicit abort signal을 사용한다. 전체5초/512KiB bounded stream, strictUTF8/BOM/decoded duplicate JSON keys/canonical safe integer lexemes/정확한 Content-Length를 검사한다. producer가 같은 Uint8Array를 재사용해도 각 청크를 copy해서 receipt가 변하지 않게 한다. status/type/length 거절, reader 실패, timeout 및 ignored-abort 늦은 응답 모두 cancel/release cleanup을 수행하며 throw/reject/never-settle cleanup은 caller를 지연하거나 안전한 응답을 바꾸지 않는다. 원래 native 오류를 고정 안전한 `PublicContentSourceError`로 매핑하고 오류를 빈 검색 결과로 바꾸지 않는다.

이 checkpoint는 contract/value/source 및 오프라인 테스트만 추가한다. 헤더·UI·SSR/BFF route·네이티브 검색·색인·DB·공개 routing을 수정하지 않는다. 실제 WP corpus/Nori/Relevanssi stage 연결·색인 성능 검수 및 WordPress 없는 검색 adapter 완료 증명이 아니다.
