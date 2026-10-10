# Next CMS 링크 카드 — CP70–CP76

Plane #47/M10의 정적 카드와 단독 URL 붙여넣기 체크포인트다. 고정 편집 도구의 **링크 카드**에서 URL과 제목을
직접 입력한다. 출처 도메인을 함께 표시하고, 선택한 카드를 삭제하거나 일반 링크로 바꾼다.
한글 조합 및 저장 중에는 변경을 막으며 카드 클릭은 편집 선택을 유지한다.

## 현재 구현

- 정적 카드에는 URL·제목·출처만 있다. 유튜브 watch/youtu.be/shorts/embed 주소의 영상 ID를
  검증해 `https://www.youtube.com/watch?v=ID`로 정규화한다.
- HTTPS 절대 주소, DNS 형식의 호스트, 주소 2,048자 이하를 허용한다. 인증 정보·포트
  (명시적 443 포함)·fragment·제어 문자·역슬래시·IP/변형 IP·로컬/예약 suffix를 거부한다.
  이는 URL 구문 정책이며 DNS 조회나 실제 목적지의 public IP 판정을 수행하지 않는다.
- 제목은 한글·emoji·일반 따옴표·리터럴 entity 텍스트를 보존한다. UTF-16 기준 300자 이하,
  잘 구성된 Unicode와 공백 정리를 적용한다. 제어 문자·태그 괄호·shortcode는 허용하지 않는다.
- 카드 본문은 최대 100개다. 지원하지 않는 구조·레거시 HTML·임의 iframe/이미지·추가 속성은
  기존 읽기 전용 보호를 유지한다. 문단/목록 내부 카드와 파서가 자동 복구한 구조를 거부한다.
- CP73의 편집 가능한 WordPress 문서에는 제목 조회·재시도 UI가 있다. prototype은 callback이
  없어 조회 메뉴를 숨긴다. 실패한 메타를 만들어 넣지 않는다.
  CP74에서 설명·조회시각 저장을 추가했다. provider/video ID는 URL에서 유도한다.
  CP75는 검증된 서버 이미지 bytes를 managed 미디어로 저장하는 [v3 썸네일](next-cms-link-thumbnails.md)을 추가했다.
  CP76은 저장 형식을 유지하면서 편집기·공개 테마에 [클릭 후 유튜브 플레이어](next-cms-link-player.md)를 추가했다.

## 저장 계약

에디터 wire는 다음 루트 atom이다. host는 URL에서 유도한 값과 정확히 일치해야 한다.

```html
<aside data-weact-link-card="1"><a href="https://www.youtube.com/watch?v=abcdefghijk"><strong>구조 소식</strong><span>www.youtube.com</span></a></aside>
```

네이티브 저장은 다음 고정 형식이다. 기존 임의 `core/html`을 편집 가능한 카드로 인정하지 않는다.

```html
<!-- wp:html {"weactNextCms":1,"weactLinkCard":1} -->
<aside class="weact-link-card"><a href="https://www.youtube.com/watch?v=abcdefghijk" rel="noopener noreferrer"><strong>구조 소식</strong><span>www.youtube.com</span></a></aside>
<!-- /wp:html -->
```

native serializer·KSES·PHP/브라우저 entity 해석·URL 직렬화의 고정점을 검사한다. Next는
원문 SHA를 유지한 채 정확히 표시된 블록만 wire로 변환한다. 저장·읽기 모델·managed revision
복원은 기존 인증/객체 권한/버전 CAS/원자적 저장 경로를 사용한다. CP72 조회 API는 별도이며
현재 에디터/저장 계약에 연결하지 않았다.

일반 링크 전환은 안전한 절대 HTTP(S) 주소의 `href`만 저장한다. Tiptap 기본 `target`/`rel`
속성이 재편집 때 다시 붙지 않도록 기본값을 없앴다. HTML attribute의 apostrophe는 native
KSES의 `&apos;` 형식으로 보존한다. 임의 추가 속성은 허용하지 않는다.

stage 검증에서 GMT 작성일이 없는 초안의 `wp_update_post`가 지정한 작성일을 다시 설정하는
문제를 발견했다. controlled writer의 `edit_date=true`로 의도한 날짜를 유지한다. 날짜가 유효하지
않은 기존 이력은 계속 복원 불가로 보호하며, 복원 가능한 날짜를 임의로 만들어 넣지 않는다.

## 검증 및 운영 경계

- Node 24.21.0/Vitest, TypeScript, 고정 WordPress/PHP 8.2 순수 회귀와 실제 KSES 검사를 수행한다.
- stage의 정확한 run 소유 CP63 seed/cleanup을 재사용한다. 복원 시나리오는 최초 삽입 때만
  CmsCreate와 같은 유효한 작성일을 지정한다. 별도 zero-GMT seed는 날짜 보존과 이력 보호를 검사한다.
- 정상 시나리오는 카드 저장·본문 변경·선택 revision 복원·일반 링크 저장 4회, zero-GMT 시나리오는
  저장 1회다. 잘못된 대상 URL은 422와 정본/리비전/읽기 모델 무변경을 확인한다.
- owned CLI에만 fixture gate를 열고 런타임 WP/Next 쓰기는 disabled로 유지한다. HTTP API 외부 요청을
  막는 fixture 관찰자로 조회 0회를 확인한다. 업로드나 S3 작업은 수행하지 않는다.
- 브라우저 검사는 375/1440의 메모리 prototype만 사용한다. 고객 HTTP 저장이나 OS IME 검수를
  대신하지 않는다. census는 ID/상태/매체 checksum/DDL의 부분 보존 확인이며 전체 본문 백업이 아니다.
- build 명령은 `docker build --load --provenance=false -t weact-next-cms-cp70 apps/cms`다.
  loopback preview의 upstream hostname은 현재 stage nginx IP에만 매핑하며, 재생성 시 다시 확인한다.

## 단독 URL 붙여넣기 — CP71

plain text HTTPS URL 하나를 빈 루트 문단에 붙여 넣으면 정적 카드를 만든다. 제목은 정규화한
URL 그대로이며 원문에서 가져온 기사/영상 제목이 아니다. 조회된 메타를 만들어 넣지 않는다.
카드 뒤에는 기존 빈 문단의 정렬과 현재 굵게/기울임 등 입력 서식을 유지한 문단·커서를 남겨 이어 쓸 수 있다.

HTML·파일·여러 줄·혼합 텍스트·선택 영역·채워진 문단·중첩 문단/표/제목·미승인 URL·카드100개
또는 canonical URL 제목300자 초과에서는 개입하지 않는다. 기본 붙여넣기가 원문을 처리한다.
plain text에 일반 링크를 자동으로 붙이던 Tiptap paste rule도 끄므로 거부된 카드 URL 때문에
새 href를 만들어 native 저장 검증에 걸리지 않는다. 원래 HTML의 링크 및 수동 링크·카드 전환은
유지한다. 기존 미지원 레거시/shortcode 등 본문 보호는 계속 적용된다.

현재 권한·동기적 busy/composition ref·실제 EditorView 편집/조합 상태·바깥 inert를 확인한다.
같은 clipboard event는 한 번만 삽입하며 지연 삽입을 예약하지 않는다. Undo/redo와 주변 본문을
보존한다. 검증의 clipboard·composition은 synthetic이며 OS 클립보드/한글 IME 합격은 아니다.

CP73에서 callback이 연결된 경우 붙여 넣은 정적 카드를 즉시 유지한 채 제목을 자동 조회한다.
원래 카드의 위치·node identity를 추적하며 본문 입력을 잠그지 않는다. 직접 입력한 제목,
삭제·재생성·Undo/redo·권한/버전/조합 변경 뒤의 응답은 덮어쓰지 않는다. 기존 카드의 제목은
유지하고 조회한 제목을 명시적으로 적용할 수 있다. [메타 UI 계약](next-cms-link-metadata.md)을 따른다.

## 다음 체크포인트

CP72에 인증·CSRF·객체 권한/version 재검사, DNS/IP/실접속 pinning/redirect 검증,
요청 한도·TTL cache가 있는 [서버 메타 조회 기반](next-cms-link-metadata.md)을 추가했다.
CP73에 조회/재시도·spinner·사용자 제목/늦은 응답 보호를 연결했다.
기존 v1 wire/native 계약은 유지하며, CP74 메타 카드만 v2를 사용한다. 현재 런타임 조회 gate는 닫혀 있다.

#47의 전체 완료 증거는 아직 없다. CP75 썸네일, CP76 명시적 선택 재생을 구현했으며 oEmbed 조회와 실제 고객 인수 검수는 남아 있다.
고객 쓰기·공개 Next 전환·G4/G5/main 전환은 이 체크포인트에 없다.

## 설명·조회시각 저장 — CP74

조회가 성공한 카드는 다음 v2를 사용한다. 설명이 null이면 `<p>`를 생략한다. 조회하지 않은
기존 v1은 바이트 계약과 허용 정책을 유지한다. URL과 출처는 조회 결과의 최종 URL로 바꾸지 않는다.

```html
<aside data-weact-link-card="2" data-fetched-at="2026-10-10T06:00:00.123Z"><a href="https://weact.org/news"><strong>구조 소식</strong><span>weact.org</span><p>현장의 소식과 동행</p></a></aside>
```

```html
<!-- wp:html {"weactNextCms":1,"weactLinkCard":2} -->
<aside class="weact-link-card" data-fetched-at="2026-10-10T06:00:00.123Z"><a href="https://weact.org/news" rel="noopener noreferrer"><strong>구조 소식</strong><span>weact.org</span><p>현장의 소식과 동행</p></a></aside>
<!-- /wp:html -->
```

- 설명은 null 또는 500 UTF-16자 이하의 비어 있지 않은 일반 텍스트다. 공백 정리,
  제어/bidi/Unicode 비문자/대체문자·태그 괄호·shortcode 거부를 TS/PHP에 동일하게 적용한다.
  wire는 Unicode 조합을 보존하며 NFC를 강제하지 않는다. 서버 조회 결과는 기존 NFC 정책을 따른다.
- 조회시각은 실제 달력과 왕복 검증되는 4자리 연도 UTC `YYYY-MM-DDTHH:mm:ss.SSSZ`다.
  설명이 있으면 조회시각도 있어야 한다. 이 검사는 외부 조회 사실의 인증을 의미하지 않는다.
- 기존 v2 재조회는 현재 설명·조회시각을 보존하고 **가져온 설명 적용**으로 둘을 함께 바꾼다.
  제목/설명 제안은 각각 적용할 수 있다. 직접 제목 수정과 Undo/redo는 나머지 저장 정보를 보존한다.
- 재편집·선택 리비전 복원·projection은 동일 native 문서를 사용한다. 추가 속성·비정상 날짜·
  parser 복구/미지원 구조는 기존 보호를 유지한다. DB DDL이나 S3 구조 변경은 없다.

검증: Node 전체 83파일/2,014 tests, TypeScript, production Docker build 통과.
실제 pinned PHP8.2/WordPress KSES를 포함한 오프라인 30묶음 통과. 독립 파서 검사에서 raw
Unicode 비문자로 저장 후 재열기가 보호되던 문제를 RED로 재현하고 보완했다. 제목칸의 변경 없는
blur가 제안 적용을 취소하던 문제도 RED→GREEN으로 수정했다.

stage 소유 fixture 3시나리오/5 tests 통과: 혼합 v1/v2 저장·설명 변경·선택 리비전 복원·
일반 링크 전환 4회, 기존 v1 4회, zero-GMT 1회로 총 9회 canonical 쓰기를 수행했다.
잘못된 메타는 422로 거부하고 fingerprint를 보존했다. 모든 fixture 잔여 계정/글/매체/
projection/option/S3 객체 0, 외부 조회·S3 쓰기 0이다. 실행 전후 census는 generated_at만 제외하고
일치한다. census는 부분 보존 검사이며 원문 전체 백업을 대신하지 않는다.

375/1440 loopback production browser 8 tests 통과. v2는 synthetic HTML clipboard와 메모리
prototype 저장·재열기로 확인했으며 인증된 실제 HTTP 메타 조회나 OS clipboard/IME 검수는 아니다.
고객 쓰기·공개 사이트·main/G4/G5 전환은 하지 않았다. Next/WP 쓰기 gate는 disabled다.

## managed 썸네일 — CP75

기존 v1/v2를 유지하며 조회시각과 managed 사진이 있는 카드만 v3를 사용한다.
원격 `og:image`는 서버에서 검증·정규화한 뒤 기존 private 원본/4WebP변형 미디어 경로로
업로드한다. 카드에는 owner-bound detail960 identity만 저장하며 외부 이미지/iframe은 저장하지 않는다.
제목·설명 제안, 실패 시 텍스트 카드, exact node/PM mapping·Undo·IME/inert 보호를 유지한다.
저장·selected revision 복원·공개/비공개 매체 참조 검사에 썸네일을 포함한다.

정확한 wire/native 형식, sharp/cache 한도 및 검증과 남은 범위는
[CP75 썸네일 계약](next-cms-link-thumbnails.md)에 있다. Node92파일/2,175 tests, PHP32묶음,
타입·production build 및 loopback prototype 브라우저9 tests PASS다. 전체 Node에는 실제
example.com DNS/TLS opt-in1 PASS가 포함된다. Stage 소유4 tests/18.304초 PASS:
native REST upload1/attachment1/신규5 S3객체,4 canonical writes, pending 승격/리비전 왕복/
detail photoCount1/일반 링크 왕복/projection/고정점/invalid422 rollback/날짜/inventory를 확인했다.
cleanup6종 잔여0이며 census PASS다. custom16 tables 포함 scoped read-only snapshot이
generated_at만 제외하고 정확히 일치하고 changedSections=[]다. 전체 백업은 아니다.
증거: `artifacts/next-cms-cp75-census-comparison.json`. mutation qualifier 자체의 외부 요청/S3쓰기는0이고
최종 소유 inventory 읽기는 허용했다. 기존 CP74 회귀5 tests/29.353초/9 canonical writes도
PASS/cleanup0이다. live 쓰기는 disabled이며 실제 HTTP BFF Stage 업로드를 검증한 것으로
해석하지 않는다. #47은 In Progress다.
