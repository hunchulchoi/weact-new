# Next CMS 비공개 사진 조회

Plane M10 #59/#53/#57/#58 · `feat/next-cms` · CP58

## 조회 경로

에디터의 사진은 `/api/cms/media`에서 조회한다. URL에는 아래 식별자만 포함한다.

| 필드 | 값 |
| --- | --- |
| resource | 승인된 안내·소식 resource 9개 중 하나 |
| id | 현재 정본 문서의 `wp:{양의 안전한 정수}` |
| attachment | native attachment ID |
| uuid | 소문자 UUID |
| version | 매체 버전 양의 안전한 정수 |
| sha | 해당 파생 WebP의 SHA256 |
| variant | card_320, card_640, detail_960, detail_1600 |

필수 필드 누락·중복·추가, 숫자 앞자리 0, 부적합 식별자를 거절한다.
사진 URL은 공개 원천의 정확한 CMS 파생 경로 또는 동일한 상대 경로에서만 만든다.
저장된 owner 0/과거 owner를 현재 정본 문서로 다시 연결하고, 저장된 nonce를 제거한다.
사진 링크에도 같은 처리를 적용한다. 정본 본문은 수정하지 않는다.

## 인증과 바이트 검증

Next는 선택한 WordPress 로그인 쿠키를 고정 원천에서 온라인 검증한다.
원천 nonce는 서버 사이의 `X-WP-Nonce` 헤더에만 사용한다.
WordPress의 별도 `GET /weact/v1/next-cms/media`는 resource의 보기 권한을 확인한다.
편집 capability를 조회 계정에 추가하지 않는다.

첨부 파일은 현재 문서의 대표 사진 또는 저장된 core/image, gallery, cover,
media-text 및 중첩 블록 참조로 연결되어 있어야 한다. 첨부 파일의 parent만으로는 허용하지 않는다.
휴지통·차단된 첨부 파일, 잘못된 UUID/버전/SHA/manifest, 연결되지 않은 사진은 404다.

기존 manifest의 정확한 derivatives 키만 조회한다. 원본 파일과 저장소 URL/키를 반환하지 않는다.
PHP는 파일 길이·SHA·WebP MIME·가로/세로를 검사하고, 저장소 조회 뒤에 계정과 토큰 캐시를
버리고 세션·조회 정책·문서·첨부 manifest·저장 참조를 다시 확인한다.
Next는 5초와 20MiB 한도, 응답 길이·RIFF/WEBP·SHA를 별도로 검사한다.

GET와 HEAD 모두 인증·무결성 검사를 수행한다. HEAD에는 본문을 쓰지 않는다.
모든 응답은 `private, no-store`, `Vary: Cookie`, `nosniff`를 적용한다.
성공 응답의 Content-Type/Length는 검증된 바이트로 생성하며 원천 헤더를 복사하지 않는다.
기존 공개/native 관리자 사진 경로의 권한 정책은 유지한다.

## 에디터와 구현 범위

사진·갤러리·캡션은 보호된 읽기 전용 본문에서 표시한다. 표시 URL과 원문 SHA는 별개이며,
이미지 블록을 Tiptap에서 저장 가능한 것으로 취급하지 않는다.
이번 구현은 조회 경로다. 업로드, 라이브러리 선택, 여러 사진 순서·캡션·대표 사진 저장,
승인 만료, 업로드 실패/재시도, 사진을 포함한 고객 본문 편집 왕복은 #59 후속이다.
운영 main과 G4/G5는 전환하지 않는다. stage 쓰기 플래그는 계속 닫혀 있다.
