# CP147 공개 안내 페이지 Next source

CP144의 저장된 `weact_page` receipt를 익명으로 읽는 서버 전용 소스다. `PublicPageSource.detail(page)`의 `page`는 `about`, `volunteer`, `donate`, `stories`만 허용한다. 관리자 resource `stories.intro` 또는 대체 slug를 임의로 매핑하지 않는다.

반환 타입 `PublicPageReceipt`는 네이티브와 같은 정확한 8필드 `{page,version,title,summary,bodyText,publishedAt,modifiedAt,publication:'published'}`다. URL, HTML 권한, 사진 identity, native ID, 인증 정보 또는 가상 fallback은 추가하지 않는다. 문자열은 일반 텍스트이며 후속 화면에서 React로 escape해야 한다. 원본 게시일 미상은 null 그대로 유지하고 수정·생성 시각으로 대체하지 않는다.

`publicPageValue`는 expected slug, plain-object/exact keys, sha256 버전, title 최대1200 UTF8 bytes, summary64KiB, body1MiB, Unicode scalar/control 경계 및 실제 달력의 UTC초 형식을 검증한다. 게시일의 미래값을 거부하며 modifiedAt는 다른 날짜의 대체로 쓰지 않는다. `publicPageJson`은 fatal UTF8, BOM/JSON 오류, 모든 중첩 객체의 decode된 중복 key 및 canonical safe nonnegative integer가 아닌 raw number 표현을 거부한다. 문자열 속 JSON 모양/숫자 문자는 그대로 보존한다.

기존 서버 origin allowlist를 사용해 `/wp-json/weact/v1/public-cms/pages/{slug}`의 고정 경로만 두 번 GET한다. query/body/auth headers 없이 `credentials:omit`, `cache:no-store`, `redirect:error`, `Accept:application/json`을 사용한다. 두 응답은 재정렬된 property 순서와 무관하게 전체 receipt가 일치해야 한다. 서로 다르면409, 현재 정본이 없어지면404로 이전 응답도 폐기한다. 오류는 기존 `PublicContentSourceError`의 고정 안전한 메시지를 사용하며 upstream body/SQL/예외를 노출하지 않는다.

전체 두 fetch/stream/read/compare에 공유하는5초 deadline과 각 응답2MiB 제한을 적용한다. Content-Length가 있으면 canonical decimal과 실제 byte length를 검증한다. 응답 status/type/length 검사 중의 거절, reader 획득 실패, malformed/oversize stream, timeout 뒤 도착한 ignored-abort 응답 모두 body를 정리한다. cancel/releaseLock의 동기 throw/reject/영구 pending은 응답이나 deadline을 바꾸지 않으며 cleanup은 nonblocking이다. 두 GET에 explicit AbortSignal을 전달하고 소스 내부 cache는 만들지 않는다.

신규 contract/value/source와 오프라인 검증만 제공한다. public template, Next route, 네이티브 bootstrap 및 기존 공개 cutover는 이 checkpoint에서 수정하지 않는다. 실제 고객 자료/DB 및 HTTP-stage 검수도 수행하지 않는다. 네이티브 JSON escape가2MiB를 넘으면 무리하게 truncate하지 않고503으로 거절한다.
