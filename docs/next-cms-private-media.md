# Next CMS 비공개 사진 조회

Plane M10 #59/#53/#57/#58 · `feat/next-cms` · CP58/CP77

CP77은 [두 계정의 실제 BFF HTTP](next-cms-authenticated-http.md)에서 pending 업로드,
저장 승격·사진 재열기·cross-owner 쓰기 차단·resource 공유 보기·세션 철회를 검증했다.
고객 자료 쓰기나 모든 기존 사진의 전수 보존 완료를 뜻하지 않는다.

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

## CP59 저장된 사진 목록

`GET /api/cms/media-library`는 정확히 `resource`, `id=wp:N`, `page`, `perPage`를 받는다.
중복/누락/추가 필드를 거절한다. page는1..100000, perPage는1..50이며 기본값으로
누락을 보완하지 않는다. 서버가 원천의 `/weact/v1/next-cms/media-library`에 numeric owner로 전달한다.

현재 문서의 대표 사진과 저장된 블록 참조를 순서대로 수집하고 ID 중복을 제거한다.
부모만 연결된 파일, 다른 문서의 사진, 차단·휴지통·잘못된 manifest는 포함하지 않는다.
원천 전체 media 목록을 공개하지 않는다. 유효한 목록은 최대1000개이며 초과하면 실패한다.
반환 필드는 attachment ID, 안전한 alt/첨부 설명, detail_960 치수,
card_320/detail_960의 사진 identity와 페이지 정보다. 첨부 설명은 attachment의
post_excerpt이며 본문 figcaption과는 별도다. 원본 파일명·guid·키·계정 정보를 복사하지 않는다.
UTF-16 단위로 alt2000/설명4000 길이를 제한하며 emoji를 쪼개지 않는다.

메타 조회 전후에 세션과 권한을 검증하고 참조·manifest 목록을 비교한다.
두 번째 목록 조회 뒤에도 토큰과 정본 본문·대표 사진을 다시 확인한다.
사진 API는 매번 원천을 인증하며 목록 identity만으로 비공개 파일에 접근할 수 없다.
Next는 JSON2MiB/5초 제한과 응답 owner/resource/첨부 쌍·UUID/버전·페이지 정보를 검증한다.
원천의 알려지지 않은 속성은 반환하지 않는다. GET/HEAD와 실패 응답도 캐시하지 않는다.

작업 화면의 `사진 목록`을 열면 조회한다. 한국어 로딩 표시와 오류 재시도,
빈 목록, 썸네일 실패 안내 및 페이지 이동을 제공한다. 문서가 바뀌거나 닫으면
진행 중인 요청을 취소하고 이전 응답을 표시하지 않는다. 새 문서는1페이지에서 시작한다.
편집 입력은 유지한다. 아직 사진 삽입·업로드·순서/설명 저장을 제공하지 않는다.

## CP60 fixture 전용 사진 업로드

`POST /api/cms/media-upload`는 multipart 대신 JPEG/PNG/WebP 원본 바이트를 받는다.
정확한 query는 `resource`, `id=wp:N`, `version=sha256:…`, `mutationId=UUID`다.
선택한 WP 로그인 쿠키를 온라인으로 확인하고 고정된 공개 Origin과 fixture 쓰기 설정을
검사한다. 원천에는 numeric owner와 서버 전용 nonce만 전달한다. 원본 파일명은 보내지 않는다.
Next는 실제 stream을12바이트..20MiB로 제한하고 전체 요청60초, 응답 JSON64KiB 한도를 적용한다.

PHP는 원천 편집 권한과 현재 계정의 marked stage 초안을 확인한 후 기존 ImageProcessor로
실제 MIME·디코딩·픽셀·애니메이션 제한을 검사한다. 다음 트랜잭션만 READ COMMITTED로 열어 다른 연결에서 커밋된 권한 회수를 확인한다.
DB 글 행을 잠근 상태에서 버전을 비교하고,
새 UUID의 originals/derivatives 경로가 비어 있는지 확인한다. 기존 CmsMedia의 공통 저장 함수를
통해 비공개 원본1개와 WebP4개를 저장한다. 별도 버킷이나 로컬 업로드 디렉터리 파일을 만들지 않는다.

첨부 파일에는 기존 native manifest·메타데이터·private file marker를 기록한다.
현재 글의 작성자·리소스·fixture marker·업로드 UUID·요청 SHA·30분 만료가 일치해야 pending
사진을 볼 수 있다. 글의 upload receipt도 현재 버전과 일치해야 한다. native add_attachment의
기존 권한 검사를 건너뛰는 범위는 이 동기 호출의 정확한 첨부 속성·메타에만 한정한다.
전역 upload_files/edit capability를 부여하지 않는다. GET/HEAD는 저장소 조회 전후에 pending
권한을 확인한다. 기존 공개/native gateway와 저장된 사진 목록에는 pending 사진을 추가하지 않는다.

동일 계정·버전·파일·mutation UUID의 재시도는 같은 첨부 파일을 반환한다. 다른 요청으로 UUID를
재사용하거나 버전이 오래되면409다. 영수증은 글당20개까지 보존하며 새21번째 요청은 거절한다.
업로드는 정본 글의 제목·본문·시간·버전·리비전·도메인 프로젝션을 변경하지 않는다.
S3 저장 전후 및 COMMIT 전에 세션·편집 권한·버전을 다시 확인한다.

COMMIT 이전 실패는 DB 롤백 후 새 UUID의 계획된5개 객체만 삭제를 시도한다.
삭제 실패 또는 COMMIT 응답 손실 시 비공개 객체를 보존한다. COMMIT이 실제로 수락되었을 수
있으므로 이때 파일을 삭제하지 않는다. 같은 UUID 재시도로 성공 영수증을 회수할 수 있다.
실패한 삭제/확정되지 않은 COMMIT의 orphan 재처리는 #63 후속이며 완전한 정리를 주장하지 않는다.

업로드 화면은 여러 파일의 처리 상태, 취소, 같은 파일·UUID 재시도와 비공개 썸네일을 제공한다.
취소는 진행 중인 전송을 중단한다. 이미 원천이 처리한 사진을 삭제했다는 의미는 아니다.
이번 단계는 임시 사진 보관이며 본문 삽입·캡션·순서·대표 사진을 포함한 canonical 저장은 후속이다.
실제 고객 자료와 main/G4/G5의 쓰기는 열지 않는다.

## CP61 fixture 사진 본문 저장

업로드 성공 항목의 `본문에 넣기`를 누르면 첨부 ID·UUID·매체 버전·detail_960 SHA를
가진 전용 사진 노드를 삽입한다. 사진 선택 시 고정 편집 메뉴에서 설명·대체 텍스트를
바꾸고 앞/뒤 이동 및 본문에서 삭제할 수 있다. 설명4000/alt2000 UTF-16 단위이며
LF·탭·정상 Unicode만 허용한다. 제어 문자·잘못된 Unicode·shortcode는 거절한다.
캡션은 본문마다 저장하며 attachment의 전역 post_excerpt/alt 메타를 변경하지 않는다.

브라우저는 정확한 identity를 가진 figure와 현재 owner에 묶인 BFF 사진 URL만 전송한다.
서버는 owner 행과 제출된 attachment 행들을 잠근 뒤 manifest·차단 상태·저장 참조 또는
현재 actor의 유효한 pending/receipt를 확인한다. pending 전체 메타가 검증 당시 값과
일치할 때 같은 SQL 트랜잭션에서 `state=saved`로 승격한다. 원래9필드와 업로드 receipt는
보존한다. 저장 중 만료된 pending은 커밋하지 않는다.

정본에는 WordPress core/image 블록을 기록한다. comment JSON은 정확히
`id,weactNextCms,uuid,version,sha` 다섯 필드이며 alt/설명은 HTML에만 저장한다.
고정된 native derivative 경로를 쓰고 BFF URL·nonce·저장소 키를 기록하지 않는다.
실제 WordPress KSES와 동일한 `<img … />` 형식과 이중 entity escaping(속성의 작은따옴표는
`&apos;`, 캡션의 작은따옴표는 `&#039;`)으로
literal `&amp;`, `<text>`, 따옴표·emoji가 왕복해도 그대로 남는다.
읽을 때 이 정형 블록만 BFF figure로 바꾸며 원문 SHA는 변환 전 원본으로 계산한다.
기존 갤러리·임의 media/부가 속성 등은 계속 보호된 읽기 전용으로 연다.

본문·리비전·프로젝션·승격·버전·저장 receipt를 원자적으로 기록한다.
READ COMMITTED와 저장 마지막의 온라인 세션/정책 재검사로 별도 연결의 토큰 또는
편집 권한 철회를 확인한다. 롤백 시 pending·리비전·글·option 캐시도 비운다.
동일 저장 UUID 재시도는 새 리비전을 만들지 않는다. 재정렬/삭제는 S3 객체를 삭제하지 않는다.
저장된 실제 참조는 resource 보기 권한으로 조회할 수 있고, 삭제된 참조의 owner 조회는 차단한다.
사진 저장 후 이전 버전의 upload receipt 재시도는409다.

저장 실패·버전 충돌에서도 에디터의 사진 identity와 입력을 유지한다. 저장 중 추가 입력과
IME 입력을 보호하고, 한글 조합·저장 중 외부 사진 삽입 요청은 잠시 미룬다. 실패 후 같은
버전이면 재개하고, 성공 후 버전이 달라진 요청은 삽입하지 않는다. 버전 갱신 후에도 대기열을
유지하되 이전 버전에 묶인 미삽입 사진은 비활성화하고 다시 선택하도록 안내한다.
이후 새 업로드는 새 버전을 쓴다.
이 단계의 쓰기는 소유한 stage fixture 초안에 한정한다. 대표 사진·갤러리·기존 사진 선택 삽입,
전체 고객 본문/발행·삭제·승인, main/G4/G5 전환은 아직 완료 범위에 포함하지 않는다.

## CP62 fixture 대표사진·갤러리·기존 사진 선택

사진 보관함과 업로드 대기열에서 본문 삽입·대표사진 선택·2~20장 갤러리 삽입을 제공한다.
대표사진 선택·해제는 블로그 편집기의 변경 상태에 포함된다. 갤러리 안의 사진도 각각
설명·alt·순서·삭제를 편집한다. 2장에서 하나를 삭제하면 남은 사진을 단일 사진으로 풀어
잘못된 1장 갤러리가 생기지 않게 한다. 외부 삽입 요청은 IME·저장 중에 보류하고 버전을 검사한다.

갤러리는 native `core/gallery`(정확한 marker `weactNextCms:1`)와 CP61 정형 `core/image`
자식으로 저장한다. 추가 속성·중첩·임의 레거시 구조는 읽기 전용으로 보존한다.
대표사진은 기존 `_thumbnail_id`에 연결하며 파일을 복사하지 않는다. 선택적 `featuredMedia`
생략은 보존, null은 해제다. 기존 saved 참조 또는 현재 actor의 유효한 pending만 선택 가능하다.

본문·대표사진·리비전·프로젝션·pending 승격·버전·저장 영수증은 한 SQL 트랜잭션에서 기록한다.
새 original snapshot(version2)와 bridge 관리 리비전에 당시 대표사진 ID를 보존한다.
리비전 생성 결과의 새 ID·부모·본문을 확인하고 `update_metadata`로 리비전 자체에 기록한다.
부모 글로 쓰기를 돌리는 `update_post_meta`는 이 경로에 사용하지 않는다.
사진 단위를 읽을 때 따옴표 속성을 먼저 소비해 alt의 literal `</figure>`·`</div>`도 보존한다.
저장 후 본문에서 사진을 제거해도 대표사진 참조가 남으면 조회할 수 있다. 마지막 참조를
해제하면 owner 조회가 차단되며 S3 객체는 삭제하지 않는다. 실제 고객 글의 쓰기와 복원은 후속이다.
