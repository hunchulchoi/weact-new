# Next CMS 링크 카드 — CP70/CP71/CP72/CP73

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
  없어 조회 메뉴를 숨긴다. 실패한 메타를 만들어 넣지 않는다. 썸네일/플레이어는 후속이다.
  provider/video ID·조회시각은 기존 카드 저장 계약에 추가하지 않았다.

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
기존 wire/native 계약은 그대로며 현재 런타임 조회 gate는 닫혀 있다.

#47은 In Progress로 유지한다. 설명/조회시각 등의 구조화 저장,
이미지 SSRF 방어·썸네일·oEmbed 및 명시적 선택 재생은 후속이다.
고객 쓰기·공개 Next 전환·G4/G5/main 전환은 이 체크포인트에 없다.
