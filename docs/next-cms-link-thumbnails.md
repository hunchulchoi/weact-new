# Next CMS 링크 카드 썸네일 — CP75

Plane #47/M10의 저장 가능한 썸네일 체크포인트다. 외부 `og:image` 주소는 서버에서만
사용하고, 검증·정규화한 이미지 bytes를 기존 WordPress/MinIO 미디어 경로로 업로드한다.
브라우저와 저장된 카드에는 원격 이미지 주소·S3 주소·인증 nonce를 넣지 않는다.
기존 [v1 정적 카드와 v2 메타 카드](next-cms-link-cards.md)는 유지한다. CP75의 저장된
YouTube 카드도 링크와 정적 사진이다. CP76은 [클릭 후 플레이어](next-cms-link-player.md)를
일시적인 DOM으로 추가했다. iframe을 저장하지 않으며 oEmbed 조회·자동 재생은 구현하지 않았다.

## 조회·업로드 경계

`POST /api/cms/link-thumbnail`은 exact 5문자열 JSON만 받는다.

```json
{"resource":"stories.rescue","id":"wp:42","version":"sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa","url":"https://weact.org/news","mutationId":"12345678-1234-4234-8234-123456789abc"}
```

- 요청 JSON은 8KiB/fatal UTF-8/중복 키 검사와 5초 body deadline을 적용한다. query string,
  추가 키, 이미지 주소 override, 잘못된 resource/ID/version/UUID/비정규 URL은 거부한다.
- 선택한 WP 로그인 쿠키, 정확한 Origin, same-site 요청과 기존 쓰기 gate가 필요하다.
  현재 사용자·owner의 view/edit/editable·정확한 resource/ID/version을 조회 전에 검사한다.
- 기존 제한된 HTML 메타 cache에서 후보를 구한다. head 직접 자식의 모호하지 않은
  `og:image`가 정확히 하나인 경우만 읽는다. 상대 URL은 조회된 최종 HTML URL 기준으로
  해석하며 `base`, body 이미지, 임의 client 이미지 주소를 사용하지 않는다.
- 후보 없음은 `{ "upload": null }`이다. 이미지 처리 뒤 업로드 전에, native 업로드 뒤
  응답 전에 재인증하고 동일 actor·권한·owner version을 다시 검사한다. 캐시는 권한을
  대신하지 않는다. 최종 검사에서 거부되어도 이미 생성된 pending 매체를 정본에 연결하지 않는다.
- 응답은 `{upload: CmsMediaUploadResult|null}`이며 원격 후보 주소는 반환하지 않는다.
  오류와 정상 응답 모두 `private, no-store`, `Vary: Cookie`, `nosniff`다.
- native 업로드는 기존 fixture-only `CmsUpload`를 사용한다. pending attachment와
  업로드 receipt만 만들고 owner 본문·버전·리비전·projection은 변경하지 않는다.
  기존 private 원본과 WebP 4변형 계약을 사용하며 정본 저장에서 pending을 원자적으로
  `saved`로 승격한다. 쓰기·원본 접근·미디어 보관 계약을 완화하지 않는다.

client는 fixed same-origin POST, credentials same-origin, no-store, redirect error,
caller 취소+65초 deadline을 사용한다. 64KiB 제한 응답의 중복 키·fatal UTF-8·exact shape를
검사하고 업로드 mutation/owner, 만료 최대30분, 매체 identity와 detail960/card320 변형을
검증한다. HTTP 경로는 body 이후 60초 취소 신호를 검사하지만 기존 source 호출은 자체
timeout을 사용하므로 정확한 전체 응답 시간 상한을 보장하는 것은 아니다.

## 이미지 transport·정규화·cache

HTML과 이미지는 동일한 [SSRF transport](next-cms-link-metadata.md#실제-목적지-검증)를
사용한다. IPv4 A 응답 전체 public 검사, 선택 주소 pinning, TLS 인증서/SNI/peer 주소·443
검사, 익명 고정 헤더, 매 hop URL/DNS/TLS 검증과 redirect 최대2회를 유지한다.
IPv6-only 사이트는 지원하지 않는다. 외부 쿠키·인증 헤더·proxy 설정을 전달하지 않는다.

- DNS/redirect/body 총5초, header16KiB, 이미지 body2MiB 이하다. HTTP200의 정확한
  JPEG/PNG/WebP MIME와 identity encoding만 허용한다. 길이 불일치·불완전 body는 실패다.
- Sharp **0.35.5**를 명시적으로 고정했다. 전체 PNG CRC/chunk, JPEG EOI/scan,
  WebP RIFF/chunk 경계를 검사해 appended payload, 잘린 container, APNG/animated WebP를 거부한다.
  실제 decoder format과 선언 MIME가 같고 단일 frame이어야 한다. SVG/GIF/HTML은 거부한다.
- width/height 각8192, pixels **16,000,000** 이하로 제한한다. orientation을 적용하고
  960×960 안에 비율을 유지해 줄이며 확대하지 않는다. metadata를 제거한 WebP로 출력한다.
- JS deadline은 metadata·queue·output을 포함해3초다. libvips에도3초 처리 timeout을 설정한다.
  JS 취소와 pipeline destroy는 모든 native decoder 작업을 강제 중단하지 못한다.
  byte/pixel 제한 및 공유 작업4개 제한은 계속 필요하다. libvips timeout은 입력을 열 때
  시작하며 libuv queue 대기 자체는 포함하지 않는다. [Sharp timeout 문서](https://sharp.pixelplumbing.com/api-output/#timeout).
- image cache는 actor/resource/id/version/후보 canonical URL의 SHA key로만 합류한다.
  process별 사용자20/초기 image domain20/전체60회/분, redirect domain quota, pending4개다.
  cache hit와 합류도 요청 quota를 소비한다. actor/domain counter는 각각256개다.
- 정규화 bytes cache는 최대64 entries/총16MiB/TTL10분이다. 실패는 저장하지 않으며
  반환 bytes는 복사한다. 한 caller 취소는 자기 waiter만 끝내고 다른 waiter/shared 작업을
  취소하지 않는다. 공유 작업10초 신호와 fetch5초/image3초 제한을 사용한다.
  quota/cache는 프로세스별이며 재시작·다중 프로세스를 통합하는 영구 저장소가 아니다.

## exact v3 저장 계약

v3는 v2의 설명·조회시각에 owner-bound managed 사진 하나를 추가한다. 아래 줄바꿈 없는
wire의 figure에는 exact 5 data 속성, img에는 src/alt만 있다. figcaption은 반드시 비어 있다.
설명이 null이면 anchor의 `<p>`를 생략한다. thumbnail은 조회시각 없이 저장할 수 없다.

```html
<aside data-weact-link-card="3" data-fetched-at="2026-10-10T06:00:00.123Z"><figure data-weact-photo="1" data-attachment="81" data-uuid="12345678-1234-4234-8234-123456789abc" data-version="1" data-sha="aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"><img src="/api/cms/media?resource=stories.rescue&amp;id=wp%3A42&amp;attachment=81&amp;uuid=12345678-1234-4234-8234-123456789abc&amp;version=1&amp;sha=aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa&amp;variant=detail_960" alt="구조 소식"><figcaption></figcaption></figure><a href="https://weact.org/news"><strong>구조 소식</strong><span>weact.org</span><p>현장의 소식과 동행</p></a></aside>
```

native 저장은 `core/html` marker에 exact 사진 identity를 넣고 아래 형식을 사용한다.
native figure 안에 별도 `wp:image` comment를 넣지 않는다. marker 다음/닫는 comment 이전에
native serializer의 줄바꿈을 유지한다.

```html
<!-- wp:html {"weactNextCms":1,"weactLinkCard":3,"thumbnail":{"id":81,"weactNextCms":1,"uuid":"12345678-1234-4234-8234-123456789abc","version":1,"sha":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"}} -->
<aside class="weact-link-card" data-fetched-at="2026-10-10T06:00:00.123Z"><figure class="wp-block-image"><img src="https://weact-new.devfor.link/wp-json/weact/v1/cms-media/42/81/12345678-1234-4234-8234-123456789abc/v1/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa/detail_960.webp" alt="구조 소식" class="wp-image-81" /><figcaption></figcaption></figure><a href="https://weact.org/news" rel="noopener noreferrer"><strong>구조 소식</strong><span>weact.org</span><p>현장의 소식과 동행</p></a></aside>
<!-- /wp:html -->
```

SHA는 detail960 bytes의 실제 digest다. 예시 SHA 자체가 실존 매체 증거는 아니다.
TS/PHP는 exact marker·HTML·owner·source URL·변형·identity와 serializer/KSES 고정점을 확인한다.
attribute apostrophe는 native `&apos;`, text는 `&#039;`로 double escape한다. 임의 추가 속성,
원격 src, caption, 미지원 레거시 구조는 읽기 전용 보호를 유지한다.

정본 save는 기존 attachment lock와 `photoForSave`, managed revision restore는
`photoForRestore` 검사를 재사용한다. parent/actor/run/resource, manifest/version/digest,
fence 및 pending/saved 상태를 검증한다. native v3 사진은 저장된 참조 수집·library·공개/비공개
GET 권한 검사에 포함된다. 공개 사진은 실제 공개 owner의 저장된 참조일 때만 제공하며,
private route는 온라인 세션/객체 권한을 다시 확인한다. 원본은 계속 private이다.

## 에디터 보존

텍스트 카드를 먼저 유지하고 callback이 있는 편집 가능한 WP 문서에서만 썸네일을 조회한다.
실패/후보 없음은 텍스트 카드를 유지한다. 기존 사진은 자동 교체하지 않고 **가져온 썸네일 적용**을
제공한다. **썸네일 삭제**는 v2 텍스트/설명/조회시각을 남기며 S3 객체를 즉시 삭제하지 않는다.
폼 URL 변경, owner/source/version/권한 변경, busy/IME/inert/unmount는 늦은 응답을 막는다.
PM mapping과 exact immutable node를 함께 검사해 삭제·재생성된 카드에 적용하지 않는다.
현재 선택/storedMarks를 보존하고 자동 변경은 별도 Undo 단계를 만들지 않는다.
사진 적용은 남아 있는 제목/메타 제안의 target을 갱신해 해당 제안을 보존한다.

## 검증 상태와 남은 범위

- Root 집계: Node **92 files/2,175 tests PASS**, TypeScript·production build PASS,
  pinned PHP/WordPress **32묶음 PASS**. 전체 Node 집계에는 실제 `example.com` DNS/TLS
  opt-in1 PASS가 포함된다. 독립 thumbnail transport/image/cache scoped 검사는230 PASS,
  당시 네트워크 opt-in1 SKIP이었다. 이 독립 검사에서 새 접속을 하지 않았다는 범위를
  전체 검증의 외부 네트워크 미사용으로 확대하지 않는다.
- loopback production 브라우저9 tests **PASS**. 375/1440에서 v3 저장·재열기, compact 이미지와
  overflow 없음 등을 메모리 prototype으로 확인했다. 실제 고객 인증 HTTP BFF 업로드나
  OS clipboard/IME 검수를 대신하지 않는다. ready200/write false, 두 route의 GET/HEAD405,
  anonymous401 및 closed503도 확인했다.
- Stage native 소유 fixture **4 tests/18.304초 PASS**. 실제 native REST dispatch 업로드1회로
  attachment1/신규 원본+4파생 총5 S3 객체를 만들었다. qualifier는4 canonical writes,
  pending 승격·managed revision 왕복·detail photoCount1·일반 링크 전환·projection/
  KSES 고정점·잘못된 입력422 rollback·날짜·최종 소유 inventory를 확인했다.
  cleanup 계정/글/매체/projection/option/S3의 **6종 잔여0**이다.
- canonical mutation 동안 externalRequests0/S3 writes0이며 최종 소유 inventory에는
  신뢰된 S3 읽기를 허용했다. no-network 관찰자가 inventory를 막던 fixture 문제를
  canonical 단계 뒤 관찰자 제거로 보완하고 재실행했다. HTTP BFF end-to-end Stage
  업로드를 검증한 것은 아니며 live WP/Next 쓰기는 disabled다.
- 기존 CP74 Stage 회귀 **5 tests/29.353초 PASS**, 총9 canonical writes/cleanup0이다.
  실행 전후 census **PASS**: custom16 tables를 포함한 scoped read-only snapshot은
  `generated_at`만 제외하고 정확히 일치하며 `changedSections=[]`다.
  증거: `artifacts/next-cms-cp75-census-comparison.json`. 원문 전체 백업을 대신하지 않는다.
- #47은 **In Progress**다. oEmbed·명시적 선택 영상 재생·고객 인수 검수와 실제 자료 쓰기/
  공개 Next/source adapter/G4/G5/main cutover는 남아 있다. 임의 외부 embed를 허용하지 않는다.
