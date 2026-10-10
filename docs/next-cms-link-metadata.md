# Next CMS 링크 메타 조회 — CP72–CP76

Plane #47/M10, `feat/next-cms`의 서버 기반 체크포인트다. CP70/CP71 카드의 wire/native
계약은 그대로다. CP73에 아래 에디터 조회 UI를 연결했다. 런타임 gate는 닫혀 있다.

## 에디터 조회·제목 적용 — CP73

- 현재 편집 가능한 WordPress 문서에만 callback을 연결한다. 단독 URL 붙여넣기는 정적 URL
  카드를 먼저 만든 뒤 조회한다. 삽입 form/선택한 카드에는 **링크 정보 가져오기**가 있으며
  실패 뒤 **링크 정보 다시 가져오기**를 제공한다. 조회 중에는 spinner와 live status를 표시한다.
- 같은 대상의 중복 요청은 시작하지 않는다. 다른 조회를 시작하면 이전 대기를 취소한다.
  한 에디터에 활성 조회는 하나이며 취소된 카드/본문은 유지한다. 조회가 저장을 잠그지 않는다.
- form의 비어 있는 제목 또는 아직 직접 입력하지 않은 URL 제목만 자동으로 채운다.
  입력 전/조회 도중 직접 쓴 제목을 덮어쓰지 않는다. 새로 붙인 원래 카드의 URL 기본 제목은
  현재 세션의 자동 생성 provenance를 확인한 경우에만 자동으로 바꾼다.
- 기존/재접속 카드의 작성 의도를 URL 제목만으로 추측하지 않는다. 직접 쓴 제목과 출처 불명의
  기존 제목은 유지하고 **가져온 제목 적용**으로 사용자가 조회한 제목을 명시적으로 선택한다.
  선택 당시의 정확한 카드 node가 여전히 같은 경우에만 적용한다.
- 선택한 카드 제목은 직접 편집할 수 있다. 빈/미지원 제목과 조합 중 문자열은 별도 입력 초안에
  남기고, 유효한 제목만 기존 atom에 적용한다. compositionend 이후 적용하며 Undo/redo 때
  입력 초안도 다시 동기화한다. 빈 제목은 기존 저장된 카드 제목을 지우지 않는다.
- 원래 URL·출처를 유지하고 조회한 **title만** 기존 wire/native 계약으로 저장한다. 최종 redirect
  URL로 카드를 이동하지 않는다. 설명·조회시각·provider 메타·이미지는 이번 저장 계약에 없다.
  사용자 선택 전 외부 이미지/iframe/플레이어 요청도 없다.
- PM transaction mapping과 원래 immutable node의 reference를 함께 검사한다. 주변 입력과
  카드 이동은 추적하며 삭제·재생성·Undo/redo로 원래 요청을 재사용하지 않는다. 자동 제목 적용은
  현재 selection/storedMarks를 보존하고 별도 자동 변경 Undo 단계를 추가하지 않는다.
- document/source/version·현재 권한·busy·조합·바깥 inert·unmount를 확인해 stale 응답을
  적용하지 않는다. workspace의 동기적인 owner ref 및 화면 generation도 전/후 검증한다.
  같은 owner/version으로 재열어도 과거 callback은 유효해지지 않는다. StrictMode cleanup도 검사했다.

### 브라우저 client 계약

fixed same-origin POST 경로에 exact 4문자열 input만 보내며 credentials same-origin,
cache no-store, redirect error와 caller 취소+20초 deadline을 사용한다. fetch/body 대기를
취소 신호와 race하며 body 8KiB/fatal UTF-8 제한과 JSON 중복 키 검사를 적용한다.
응답의 정확한 7필드, canonical HTTPS identity/source/provider/videoId, canonical timestamp,
nullable plain NFC title/description 경계를 검증한다. 최종 redirect URL도 URL 정책에 맞아야 한다.
HTML·추가 필드·모호한 키·비정상 문자열을 UI에 전달하지 않으며 서버 오류의 원시 message는 버린다.

prototype에는 callback을 연결하지 않았다. 이 경우 조회 메뉴는 숨기고 정적 카드·직접 제목 편집만
제공한다. 실제 고객의 metadata 성공 조회나 공개 운영 전환은 이번 검증에 포함하지 않는다.

## 인증된 조회 계약

`POST /api/cms/link-metadata`는 다음 네 문자열만 받는다. JSON 중복 키, 추가 키,
query string, 잘못된 리소스/ID/SHA/URL, 8KiB 초과 및 비정상 UTF-8 입력을 거부한다.

```json
{"resource":"stories.rescue","id":"wp:10","version":"sha256:원문 SHA 64자리","url":"https://example.com/"}
```

- 선택한 WordPress 로그인 쿠키, 정확한 Origin, 같은 사이트 요청, 기존 쓰기 gate가 필요하다.
  쿠키가 없으면 설정·source·외부 조회 전에 401이다. 쓰기 gate가 닫혀 있으면 503이다.
- 조회 전에 현재 사용자와 정본을 읽어 view/edit, editable, 정확한 ID/resource/version을 확인한다.
  응답 전에 다시 인증하고 같은 사용자·권한·버전을 확인한다. 캐시 응답도 이 검사를 통과해야 한다.
- 응답은 정규화한 최종 URL, nullable title/description, URL에서 유도한 source/provider/videoId,
  성공 시 fetchedAt이다. 권한 취소는 403, 버전 충돌은 409이며 메타를 반환하지 않는다.
- 응답/오류는 `private, no-store`, `Vary: Cookie`, `nosniff`다. POST 외 메서드는 405이고
  HEAD 본문은 비어 있다. source/network의 원시 오류·쿠키·본문은 응답하지 않는다.
- 본문 읽기에는 5초 제한과 요청 취소가 있다. 이후 경로는 15초 취소 신호를 검사한다.
  기존 source 호출은 각자의 timeout을 사용하므로 전체 HTTP 응답이 정확히 15초 안에 끝난다는
  보장은 아니다. 정본/리비전/읽기 모델/DB schema/S3를 변경하는 경로는 없다.

## 실제 목적지 검증

기존 HTTPS URL 구문 정책에 더해 Node HTTPS transport가 실제 접속을 검증한다.

- IPv4 A 레코드만 조회한다. 응답 1~32개 전부가 public이어야 하며, 선택한 한 주소에 lookup을
  고정한다. IPv6·mapped IPv6와 IANA special-purpose IPv4 prefix는 보수적으로 모두 거부한다.
  IPv6만 지원하는 사이트 및 일부 special-purpose public 주소는 지원하지 않는다.
- 새 연결마다 TLS 인증서/hostname 검증, SNI, 실제 peer 주소와 443 포트를 검사한다.
  연결·TLS·응답·각 body chunk/종료에서 확인하며 hostname 재조회나 다른 주소 fallback은 없다.
- 쿠키·사용자 인증 헤더를 전달하지 않는다. proxy 환경 설정 및 연결 재사용을 사용하지 않는다.
  허용된 고정 요청 헤더만 보내고 compressed body는 거부한다.
- 301/302/303/307/308을 최대 2회 따라가며 매 hop URL/DNS/TLS를 다시 검증한다.
  loop, 사설 주소, 원문의 명시적 포트/fragment/역슬래시/공백 등은 거부한다.
- DNS부터 redirect와 body까지 transport 총 5초, 헤더 16KiB, body 512KiB 한도다.
  DNS 소비자는 timeout/취소되지만 이미 시작한 `resolve4` 자체는 나중에 종료할 수 있다.
  취소 뒤 HTTP를 시작하지 않는다.
- 성공 HTTP 200의 HTML/XHTML MIME, identity encoding과 UTF-8 decode만 허용한다.
  명시한 비 UTF-8 HTTP charset, 비정상 UTF-8 bytes, 불완전 body/길이 불일치는 실패다.
  HTML meta charset에 따른 별도 charset 변환은 하지 않는다.

주소 분류와 transport의 기준은 [IANA IPv4 registry](https://www.iana.org/assignments/iana-ipv4-special-registry),
[Node HTTPS](https://nodejs.org/api/https.html), [Node TLS](https://nodejs.org/api/tls.html),
[Node DNS](https://nodejs.org/api/dns.html)다. 실제 검증 runtime은 Node 24.21.0이다.

## 메타 파서·캐시·한도

- parse5로 HTML을 파싱한 뒤 head의 직접 자식만 읽는다. OG 제목/설명을 우선하고,
  해당 OG 키가 없을 때만 title/meta description을 사용한다. 존재하지만 잘못된 OG는 null이다.
- 중복 키/속성, 모호한 property/name, 제어·bidi 문자, 태그 괄호·shortcode,
  제목 300/설명 500 UTF-16자 초과는 null이다. NFC와 공백 정리를 적용하며 임의 절단하지 않는다.
- body/script/base/og:url/iframe을 텍스트 메타로 사용하지 않는다. 파서는 외부 요청을 하지 않는다.
  CP75의 별도 썸네일 경로만 head의 단일 `og:image` 후보를 서버 내부에 보관한다.
- 프로세스별 분당 사용자 20/초기 도메인 20/전체 60 요청, redirect 목적지에도 도메인 한도를
  적용한다. cache hit·동일 요청 합류도 요청 한도를 소비한다. active quota는 퇴출하지 않는다.
- 동일 사용자/resource/id/version/정규화 URL의 SHA 키로만 합류·캐시한다. pending 4개,
  cache 256개/10분, actor/domain counter 각각 256개 한도다. 실패는 캐시하지 않는다.
  다중 프로세스 전체를 통합한 quota/cache는 아니며 재시작하면 초기화된다.
- 한 요청자의 취소는 대기만 끝낸다. 공유 조회 및 다른 요청자는 유지하고, 작업이 끝날 때까지
  pending 슬롯을 점유한다. 자동 재시도·실패 캐시·영구 저장은 없다.

## 검증·운영 상태

- missing-module RED 후 구현했다. 독립 transport 검사에서 public IP predicate 역전 RED를
  발견해 수정했다. 취소된 waiter가 즉시 끝나지 않던 실제 RED도 수정했다.
- 최종 Node 24.21.0 전체 75파일 **1,661 tests PASS**, TypeScript 및 production Docker build PASS.
  실제 외부 DNS/TLS `https://example.com/` 조회 1개를 opt-in으로 포함했다. 다른 네트워크/
  권한/redirect 공격 검사는 mock transport/source 기반이며 실제 고객 인증 검수가 아니다.
- 새 loopback production build의 375/1440 기존 붙여넣기/카드/전환/삭제/재편집/표/sticky
  browser 6 tests/8.440초 PASS. 메모리 prototype 검사이며 OS clipboard/IME 검수가 아니다.
- ready 200/write false, 실제 GET/HEAD 405·anonymous POST 401·형식만 맞는 가짜 쿠키 POST의
  WRITE_DISABLED 503을 확인했다. 마지막 검사는 인증 성공을 의미하지 않는다.
  검증 harness의 헤더 대소문자와 WP gate 환경변수 이름을 바로잡고 다시 확인했다.
- Next write 0/scope disabled, WP scope disabled를 유지했다. loopback preview만 교체했다.
  새 DB/S3 쓰기·stage 인증 fixture 쓰기·census는 수행하지 않았다.
- CP72 당시 후속이던 조회/재시도 UI와 stale 응답/제목 보존은 CP73에서 구현했다.
- #47은 In Progress다. CP74에 설명/조회시각 저장을 추가했다.
  CP75에 이미지 transport/cache와 managed 썸네일을 추가했다. CP76에 [클릭 후 선택 재생](next-cms-link-player.md)을 추가했으며 oEmbed 조회는 남아 있다. 공개 Next·고객 쓰기·독립 source
  adapter 및 G4/G5/main 전환은 완료되지 않았다.

## CP74 저장과 재조회 제안

조회 성공 시 설명·조회시각을 검증하고 카드 v2로 저장한다. 설명·제목이 제공되지 않아도 성공
조회시각은 보존한다. 수동 제목은 유지하고, 기존 v2 재조회는 설명/시각을 자동 덮어쓰지 않는다.
**가져온 설명 적용**으로 둘을 함께 적용하며 제목 제안은 별도로 적용한다. 한 제안의 적용은
다른 제안을 보존한다. URL 변경·문서/권한/버전 변경·삭제·재생성·Undo 이후의 응답은 기존
stale 보호를 따른다. 입력칸을 수정하지 않고 나올 때는 제안을 취소하지 않는다.

저장 wire/native 형식과 stage 리비전 증거는 [카드 계약](next-cms-link-cards.md#설명조회시각-저장--cp74)에 있다.
조회시각의 유효한 형식은 실제 조회·출처를 인증하는 증거가 아니다. CP74 당시 후속이던
이미지는 CP75, 선택 플레이어는 CP76에 추가했다. oEmbed 조회는 남아 있으며 운영 조회 gate는 계속 닫혀 있다.

## CP75 서버 이미지 후보와 managed 썸네일

메타 HTML 수집 cache는 텍스트 응답과 별개로 단일 `og:image` 후보를 서버 내부에 보관한다.
`POST /api/cms/link-thumbnail`만 이 후보를 받아 동일 DNS/TLS/peer/redirect transport로
최대2MiB JPEG/PNG/WebP를 읽고 sharp0.35.5로 static WebP를 만든다. 기존 native fixture
미디어 업로드와 owner 참조 저장을 사용하며 원격 이미지 주소는 client/정본에 전달하지 않는다.
텍스트 메타 API 응답의 exact7필드는 바꾸지 않았다. 캐시도 조회 전/후 권한·버전 검사를 대신하지 않는다.

[썸네일 계약](next-cms-link-thumbnails.md)에 v3 wire/native, 별도 이미지 quota/cache,
native decoder 취소 한계와 검증 상태를 기록했다. Node2,175/PHP32/타입/build는 통과했고,
loopback prototype 브라우저9도 통과했다. 전체 Node에는 실제 example.com DNS/TLS opt-in1 PASS가
포함된다. Stage 소유4 tests/18.304초 PASS: native REST upload1/attachment1/신규5 S3객체와
4 canonical writes, pending 승격/리비전 왕복/detail photoCount1/일반 링크 왕복/projection/고정점/
invalid422 rollback/날짜/inventory를 확인했다. cleanup6종 잔여0, census PASS다.
custom16 tables 포함 scoped read-only snapshot이 generated_at만 제외하고 정확히 일치하고
changedSections=[]다. 증거: `artifacts/next-cms-cp75-census-comparison.json`. 전체 백업은 아니다.
mutation qualifier의 외부 요청/S3쓰기는0이며 최종 소유 inventory에는 신뢰된 S3 읽기를 허용했다.
기존 CP74 회귀5 tests/29.353초/9 canonical writes도 PASS/cleanup0이다.
live 쓰기는 disabled이며 HTTP BFF Stage 업로드 검증을 주장하지 않는다. #47은 In Progress다.
