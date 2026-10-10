# CP169 공개 안내 페이지 구조화된 본문 소스

## 범위와 정본

신규 `PublicRichPageSource.detail(page)`는 익명 고정 native GET `/wp-json/weact/v1/public-cms/page-bodies/{about|volunteer|donate|stories}`를 소비합니다. 기존 텍스트 `PublicPageSource`, theme, SSR route, 공개 root 라우팅 및 bootstrap은 수정하지 않습니다. 본문 텍스트에서 구조를 추측하거나 HTML 응답을 수용하지 않고, 없는 native 페이지를 대체 데이터로 만들지 않습니다.

`PublicRichPageReceipt`는 정확히 10필드입니다: page, version, title, summary, document, omittedMedia, omittedLinks, publishedAt, modifiedAt, publication. publication은 published, version은 `sha256:` 뒤 소문자64hex, slug는 정확히4종입니다. 공개 안내 페이지 제목/요약/날짜 정책은 기존 `publicPageValue`를 재사용합니다. 제목은 비어 있지 않은 UTF8 1200bytes 이하, summary는64KiB 이하입니다. publishedAt는 알려지지 않으면 null이며 생성/수정 시각으로 채우지 않습니다. 유효한 과거 canonical UTC 초 단위 게시 시각 또는 null, 유효한 수정 시각만 수용합니다.

## 구조와 생략

native는 HTML 변환 시 이미 링크와 미디어를 제거한 안전한 CP161 Tiptap JSON 문서를 반환합니다. Next는 `publicRichBodyValue(document)`로 다시 검증합니다. 그 결과의 omittedMedia/omittedLinks는 모두0이어야 합니다. 이미지나 링크를 받은 뒤 브라우저용 정리 단계에서 조용히 삭제하여 정본이라고 주장하지 않습니다.

문서는 기존 CP161 제약(원본 JSON2MiB, 표시 텍스트1MiB, 10000nodes, 깊이32, 검증된 단락/제목/목록/인용/표/서식)과 deep freeze를 그대로 사용합니다. native 생략 카운터는 별도 정수0..10000으로 보존합니다. 전체 receipt도 동결하며 원문 HTML, URL, post ID, S3 경로를 새 필드로 반환하지 않습니다.

## 운송과 현재성

고정 origin은 기존 서버 allowlist 설정을 통과해야 합니다. 요청은 GET, Accept JSON, credentials omit, cache no-store, redirect error이며 쿠키/nonce/Authorization을 추가하지 않습니다.

각 응답 최대4MiB는 WordPress JSON escaping을 위한 운용 상한입니다. 문서/제목/요약의 별도 제한을 늘리지 않습니다. 실제 허용 필드가 escape되어도4MiB를 넘으면 truncation 또는 text fallback 없이503입니다. strict UTF8/BOM/decoded duplicate key/canonical 안전 nonnegative integer 검사는 기존 `publicPageJson`을 재사용합니다. `1e0`, `1.0`, `-0`, 안전 정수 범위 초과를 raw JSON에서 거부하고 숫자처럼 보이는 문자열은 유지합니다.

두 응답의 전체 decoded wire를 배열 순서는 유지하고 객체 key만 정렬하여 비교합니다. 따라서 프로퍼티 선언 순서만 달라진 응답은 같지만, projector가 동일하게 정규화할 수 있는 document attrs 차이·생략 카운터 차이·원본 필드 차이도409로 차단합니다. 투영 결과만 비교하여 원본 변화를 숨기지 않습니다.

전체 fetch/stream/두 번째 조회는 하나의5초 기한을 공유합니다. Content-Length는 정규 십진수/상한/실제 길이와 같아야 하며 선언된 길이 또는 운용 상한을 넘는 첫 청크에서 중단합니다. 청크는 `.slice()`로 복사하여 producer의 Uint8Array 재사용이 이미 받은 receipt를 변조하지 못하게 합니다. 기한 초과·실패·늦은 ignored-abort 응답의 body/reader는 exact-once로 nonblocking cancel하고 releaseLock 예외도 안전한 결과를 덮어쓰지 않습니다.

## 안전한 오류와 증거

입력 오류400, 없는/권한 제한 페이지404, 전체 receipt 변동409, 지원하지 않는 native 문서/transport/설정/미지 실패503을 기존 `PublicContentSourceError`로 표현합니다. native401/403은 공개 source에서404로 좁힙니다. 원문 private 오류 payload/SQL을 반환하지 않으며 fake empty 문서를 만들지 않습니다.

신규 value/source 테스트는 missing-module RED 후 구현되었습니다. declared-length 즉시 중단 regression의 실제 RED도 별도 기록합니다. 문서 구조, 날짜, 생략 카운터, UTF8/중복/정수 wire, bound, full-wire 변화, 정확한 anonymous URL, 복사된 청크, timer와 cancel 사례를 pinned Node 단위 테스트로 확인합니다. 로그는 `artifacts/next-cms-cp169-public-rich-page-*`에 기록합니다. 실제 WordPress/stage HTTP 연결, 최종 SSR와 브라우저 본문 표시는 별도 체크포인트이며 이 단위 증거로 완료를 주장하지 않습니다.
