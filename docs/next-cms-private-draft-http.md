# CP396 — private Next draft HTTP 실행 드라이버

이 도구는 Root가 발급한 격리 fixture와 private Next에 대해 고정 CMS 흐름을 실행하기 위한 제품 코드다. WordPress를 bootstrap하거나 fixture 계정을 만들지 않는다. 현재 검증은 pinned PHP의 synthetic HTTP callback이며 실제 Stage/DB/S3/계정/HTTP 작업은 수행하지 않았다.

## 호출 계약

`NextCmsPrivateDraftHttp::qualify(array $context, ?callable $http = null): array`는 exact context를 받는다.

| 키 | 계약 |
| --- | --- |
| `run` | lowercase UUID4 |
| `origin` | `http://weact-cms-fixture-<run>-next:3000` 정확히 |
| `publicOrigin` | 고정 `https://weact-new.devfor.link` |
| `actorId` / `rootId` | positive safe integer |
| `publicId` | setup에서 확인한 root의 lowercase canonical UUID |
| `cookieName` / `cookieValue` | 발급된 native logged-in cookie, private RAM 전용 |
| `expiresAt` | 현재 이후 최대 1800초, cookie 안의 expiration과 동일 |

쿠키의 login은 기존 CP386 fixture의 `nextcms_write_<compact run>`이어야 한다. CRLF/control/공백/semicolon과 잘못된 cookie 이름을 거절한다. context 문자열만으로 Docker 자원 소유권이나 native 계정 권한이 증명되는 것은 아니다. Root가 issued runtime·발급 session·setup journal에서 이 값을 가져와야 한다. 실제 인증·메뉴 권한·scope/CAS는 매 요청의 기존 BFF/native가 판정한다. BFF summary에는 slug/run이 없으므로 이를 추정해 검증했다고 주장하지 않는다.

DI callback은 고정 요청 array `{method,url,headers,body,timeoutMs,maxBytes}`를 받아 `{status,headers,body}`를 반환한다. `body`는 이미 압축 해제된 UTF-8 응답 bytes다. callback은 trusted synthetic/executor seam이며 임의 URL 선택 API가 아니다. 모든 URL·method·payload는 드라이버 내부에서 생성한다. callback이 동기 timeout을 무시해 영원히 block하면 PHP에서 선점 중단할 수 없으므로 실제 실행에서는 기본 cURL 또는 같은 timeout/cap를 시행하는 reviewed callback을 사용해야 한다.

## 실제 고정 경로와 순서

1. `GET /api/cms/workspace`: 현재 actor, rescue 하나, view/create/edit true, delete false, bulk publication false, pilot writes enabled 확인.
2. `GET /api/cms/items?resource=stories.rescue`: fresh setup root 하나만 존재하고 ID/UUID가 일치하는지 확인.
3. `GET /api/cms/detail?resource=stories.rescue&id=wp%3A<root>`: 현재 draft·source identity·editable compatibility·공개/삭제/사진 grant 없음 확인.
4. `POST /api/cms/create`: exact resource/title/category/mutationId로 rescue draft 하나 생성.
5. 같은 고정 목록 GET: root와 생성된 draft 두 개의 identity/current membership 확인.
6. 생성된 draft의 고정 상세 GET: create 응답과 전체 DTO equality/CAS 확인.
7. `POST /api/cms/save`: 실제 BlogEditor exact payload, `intent:'draft'`, 새 mutation UUID4, 상세의 version으로 합성 기본 문단과 marked table 저장. 현재 draft pilot source가 native `save`로 매핑한다.
8. 같은 상세 GET: 저장한 title/HTML/version과 전체 DTO equality, author/createdAt/publishedAt/featured/lifecycle 등 불변값 확인.
9. `POST /api/cms/content/wp%3A<created>/preview`: exact resource/version/title/html. private/noindex 응답과 현재 identity·title·version, 표 marker만 제거된 정형 기본 HTML 확인.

create/save는 각각 한 번이며 자동 retry가 없다. publish/visibility/trash/featured/upload/사진 호출은 없다. 사용하는 HTML은 코드 안의 합성 문단·2×2 표뿐이며 사용자나 원본 고객 본문을 입력 받아 재저장하지 않는다. root 문서는 수정하지 않는다. 초기 목록에 다른 문서가 있거나 재사용한 fixture가 이미 두 draft를 가지면 거절하므로 fresh setup을 전제로 한다.

## 전송·응답 경계

기본 transport는 native cURL이다. URL은 own private HTTP origin만, redirects 0, proxy와 netrc 비활성, 연결 최대 3초, 각 요청 최대 15초, 전체 workflow 120초다. cookie expiry와 monotonic deadline을 호출 전후 다시 확인하며 늦은 응답은 다음 요청이나 성공 proof로 이어지지 않는다. header는 16KiB, JSON 응답은 64KiB, 생성하는 POST body는 8KiB로 제한한다. 전체 고객 corpus를 조회하는 도구가 아니라 작은 합성 fixture 검사이므로 이 응답 상한을 초과하면 실패한다.

cURL write/progress callbacks가 압축 해제 body와 실제 다운로드의 독립 64KiB 상한 및 deadline을 확인한다. 알려진 `identity/gzip/br/deflate`만 받아들이며 Content-Length는 canonical bounded integer여야 한다. identity는 실제 decoded 길이와 같아야 하고 compressed 응답은 wire 길이를 decoded 길이와 같다고 검사하지 않는다. decoded UTF-8/BOM/JSON depth32, decoded duplicate keys, 비정규 숫자 lexeme, unsafe integer, prototype key를 거절한다. 항상 200/JSON/private no-store/Vary Cookie/nosniff가 필요하고 redirect Location은 거절한다. preview는 noindex/nofollow/noarchive도 필수다.

정형 document/page/preview identity와 field whitelist를 검증하며 source version은 현재 응답의 opaque `sha256:` receipt 그대로 사용한다. key order는 equality 판정에 영향을 주지 않으며 array order는 보존한다. 오류의 raw status body/socket/header/exception/쿠키를 출력하지 않는다. mutation 성공 응답을 못 받았거나 재조회가 실패해도 실패·미반영이라고 추정하거나 새 UUID로 retry하지 않는다.

## Docker Exec RAM entry

실제 CLI entry는 baked readonly `/workspace/scripts/fixtures/next-cms-private-draft-http.php` 하나이고 추가 argv는 허용하지 않는다. `WEACT_NEXT_CMS_PRIVATE_FIXTURE=1`과 `WEACT_NEXT_CMS_PRIVATE_SESSION_CHANNEL=exec-ram`이 필수다. Root가 Docker Exec의 private ENV에 아래 값만 전달한다. 쿠키를 argv·파일·journal·artifact·로그로 보내지 않는다.

- `WEACT_NEXT_CMS_PRIVATE_FIXTURE_RUN`
- `WEACT_NEXT_CMS_PRIVATE_NEXT_ORIGIN`
- `WEACT_NEXT_CMS_PRIVATE_COOKIE_NAME` / `WEACT_NEXT_CMS_PRIVATE_COOKIE_VALUE`
- `WEACT_NEXT_CMS_PRIVATE_ACTOR_ID`
- `WEACT_NEXT_CMS_PRIVATE_ROOT_ID` / `WEACT_NEXT_CMS_PRIVATE_ROOT_PUBLIC_ID`
- `WEACT_NEXT_CMS_PRIVATE_SESSION_EXPIRES_AT`

channel flag는 stdout을 Root가 정말 private RAM으로 받는다는 증명이 아니다. 기본 성공 stdout은 고정 `WEACT_PRIVATE_DRAFT_HTTP_JSON=` safe receipt이며 ID/UUID/version/content SHA와 요청 count/boolean만 포함한다. title/본문/author/nonce/쿠키는 없다. 실패는 고정 SOURCE_UNAVAILABLE envelope뿐이다. DI는 `mockWorkflowVerified:true`, 기본 cURL은 `httpWorkflowVerified:true`로 구분하며 양쪽 모두 `actualHttpAcceptance:false`, `cleanupVerified:false`, `customerConservationVerified:false`를 유지한다.

드라이버는 cleanup을 실행하지 않는다. Root는 요청이 더 실행되지 않도록 private process/container를 먼저 중단하고, 기존 CP386 owned fixture cleanup으로 created scope와 mutation receipt를 재조회·정리한 뒤 고객 보존/잔여0을 별도로 확인한다. 이 실행 결과만으로 #73 전체 acceptance나 실제 고객 보존을 선언할 수 없다.

## 현재 증거

missing-module RED부터 synthetic roundtrip을 개발했다. 고정 요청·cookie/Origin·CAS·marked table·전체 reopen/preview equality, 잘못된 owner/UUID/version/actor/context, redirect/status/oversize/BOM/decoded duplicates/canonical integer, 압축 길이/identity 대소문자, 현재 session expiry, error sanitization/자동 retry 없음과 ordinary CLI 거절을 pinned PHP에서 확인한다. 실제 Next/native HTTP와 실제 고객 보존 검증은 Root의 후속 실행 범위다.

## CP474 — 고정 실패 단계 진단

`WEACT_NEXT_CMS_PRIVATE_DIAGNOSTICS=1`일 때만 실패 envelope에 `diagnostic:{phase,reason,status}`를 추가한다. 미설정·`0`·다른 문자열은 기존 exact 네 필드 FAIL 응답을 유지한다. 성공 receipt와 HTTP 요청/쿠키/Origin/timeout/검증/자동 재시도 없음 계약은 바뀌지 않는다.

- `phase`: `entry`, `context`, 이후 고정 9요청의 `workspace`, `items`, `root-detail`, `create`, `created-items`, `created-detail`, `save`, `reopen`, `preview`.
- `reason`: `context`, `transport`, `status`, `headers`, `json`, `dto`, `deadline`.
- `status`: 응답 단계에서 확인한 정수 `100..599` 또는 `null`. 응답 본문·URL·헤더·쿠키·환경·SQL·exception 원문은 포함하지 않는다.

분류는 마지막 검증 단계이다. 예를 들어 `transport`는 cURL 연결 실패 외에도 전송 중 제한/헤더 callback 거절 등을 포함할 수 있다. 상태가 200이어도 JSON 또는 DTO가 잘못되어 검수가 실패할 수 있다. 진단은 정확한 내부 예외 원인이나 변경 미반영, 종료/고객 보존, 실제 HTTP acceptance를 증명하지 않는다. 실패 후 저장 요청을 다시 보내지 않는다.

Python Exec는 provisioning과 별도 `bounded_http_failure()`로 이 envelope를 검증한다. outer unknown 필드는 전체 거절하고, diagnostic의 unknown 필드/enum/잘못된 status는 generic FAIL만 남긴다. `ExecError.boundedFailure`는 HTTP 실패도 담을 수 있으며, provisioning 전용 `bounded_failure()`는 기존 계약 그대로이다. HTTP failure marker는 completed 검사 전에 채집하지만, 기존 ExitCode0/Runningfalse/full-profile 검사와 `execution_uncertain` 판정은 완화하지 않는다. 별도 quiescence와 cleanup 증거가 필요하다.

Pinned PHP synthetic callback은 9단계 상태 오류와 transport/header/JSON/DTO/context/deadline 분류를 검증한다. readonly/user33/network-none 실제 CLI main은 기본 응답 불변과 명시적 진단 opt-in을 검증한다. 이 테스트에서는 실제 Next/Stage HTTP, DB, 계정 또는 Exec를 실행하지 않는다. CP470의 137바이트 관측만으로 어떤 HTTP 단계가 실패했다고 판정하지 않는다.

## Native menu and object operations

The workspace resource has no selected post: native `CmsBridge::ops(null, resource)` reports `edit: false`. The fixed driver requires that exact resource shape while retaining `create: true` for the dedicated synthetic draft flow. Individual draft summaries/details independently require view/edit true and create/delete false. The previous oracle incorrectly required menu-level edit true. A production native method test now checks the null-owner behavior, and malformed menu/object grants remain rejected. This corrects the expected DTO; it does not add write permission or prove which step the earlier Stage attempt reached.


## Draft date oracle correction

`CmsCreate` supplies `post_date_gmt` when creating a draft. The existing native
`CmsBridge::summary` projects that date as `publishedAt` for a non-imported post,
and `WordPressSource` preserves the supplied nullable UTC date. A non-null date
is therefore not evidence of publication. The HTTP driver accepts null or a
strict valid UTC seconds date for a draft; it still requires `status: draft`,
`publicUrl: null`, no publication/lifecycle grant, and date equality through
create, fresh detail, save and reopen. Product date semantics are unchanged.

The original driver incorrectly required `publishedAt: null`. The offline
actual `CmsCreate`/`CmsBridge` memory harness supplies its real date to the fixed
nine-request HTTP fixture, which reproduced rejection before this correction.
The separate artifacts-only reproduction also runs the real Next document
projector before the same driver check. Pinned tests retain the nullable case
and reject impossible dates, non-UTC formats, year zero, non-string dates,
published status, public URLs and a date changed by save. No actual HTTP,
account provisioning, database or storage write is performed by these tests.

A HTTP 200 followed by oracle rejection does not mean create did not execute.
Root must independently recover and verify the owned fixture; the driver does
not declare cleanup, conservation or actual Stage acceptance.
