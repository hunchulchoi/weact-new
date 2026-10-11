# CP401 — 소유 private native의 고정 Exec RAM 실행

이 모듈은 private CMS fixture의 provisioning과 draft HTTP 드라이버를 실제 Docker Exec 요청으로 연결하는 도구다. 기본 API client·CLI·환경 credential loader는 없다. 이번 증거는 주입한 Docker 모델 테스트이며 실제 Stage/HTTP/계정/DB/S3 작업을 실행하지 않았다.

## 단일 발급 경로

`scripts/fixtures/next-cms-private-exec.py`를 한 번 import하고, 그 모듈의 `next_runtime`과 `native = next_runtime.native`를 사용한다. COPY는 `native.copy.prepare_copy`, native는 `native.start_native`, Next는 `next_runtime.start_next`로 발급한다. qualified Git context도 같은 `native.e.qualified_git_context`에서 발급한다. 다른 module instance의 handle, 복제한 객체, JSON의 `verified:true`는 인수하지 않는다. Native/COPY/Next ownership registry를 새로 만들거나 옮기지 않는다.

공개 실행 API는 두 개뿐이다.

- `provision(issued_native, trusted_api, mode, *, qualified_context, issued_next=None, provision_s3_endpoint=None, now=None, monotonic=...)`: mode는 `setup`, `inspect`, `cleanup`, `issue_session` 네 개다.
- `draft_http(issued_native, issued_next, trusted_api, issued_session, root_identity, *, qualified_context, now=None, monotonic=...)`: `root_identity`는 Root가 별도로 확인한 `{id: positive int, publicId: lower canonical UUID}`다. 실제 드라이버가 해당 run의 root/current membership을 다시 확인한다.

Next를 이미 연결했다면 provisioning에도 같은 `issued_next`를 넘겨야 한다. network는 발급된 native 하나 또는 native+그 Next만 허용하며 foreign member는 거절한다. 매 실행의 시작·Exec 시작 직전·종료 후 COPY volume/exited0/profile, native running/image/Env/RO mount/user/security/labels, Next profile, network, run TTL, source configured/actual commit와 closed process flags를 현재 조회한다. source의 Git archive/config 증거와 copied plugin/theme/config/vendor/MU를 검증하고, 실행할 baked PHP의 원문을 issued Git manifest와 대조한다. Provision은 호출되는 CP386 script의 원문도 대조한다.

## 고정 명령과 환경

Docker Exec create 대상은 발급된 native ID 하나다. `User=www-data`, `AttachStdin=false`, `AttachStdout=true`, `AttachStderr=false`, `Tty=false`이며 Cmd는 아래 중 하나다. PHP script의 추가 argv가 없어 native entry의 `argc=1` 조건을 보존한다.

- `['php', '/workspace/scripts/fixtures/next-cms-private-provision.php']`
- `['php', '/workspace/scripts/fixtures/next-cms-private-draft-http.php']`

명령·path·user·추가 Env를 caller가 지정하는 API는 없다. Exec create/start는 각각 한 번이며 before/after Exec inspect의 ID, ContainerID, ProcessConfig, attachments, Running=false를 대조한다. 실행 전에는 명시적인 `ExitCode:null` 또는 정수 `0`만 허용하고, attached start 완료 후에는 명시적인 정수 `0`만 허용한다. ExitCode 누락·boolean·float·문자열·비정상 종료는 어느 단계에서도 거절한다. 외부 helper나 셸을 호출하지 않는다.

Provision Env만 CP393의 mode/session channel과 CP386의 exact run/allow/Stage test/remote DB opt-in을 전달한다. DB는 inherited `stage.devfor.link:3306`이어야 하며 DB 이름/user/password, salts, 원본 native Env를 변경하지 않는다. 실제 native의 inherited S3가 `http://minio:9000`이면 CP386의 remote scope 검사와 맞지 않아 기본값은 거절한다. Root가 `provision_s3_endpoint='https://stage.devfor.link'`를 명시한 경우에만 **그 Exec 프로세스에 한해** 고정 endpoint를 override한다. 이 옵션에는 다른 URL이 허용되지 않는다. CP386 provisioning의 S3 호출0 경계와 storage write0 검증을 유지하며 native HTTP media의 원래 MinIO Env는 그대로다. 이 flag 자체가 외부 storage 작업을 허가하는 것은 아니다.

HTTP Exec에는 현재 발급된 RAM cookie, 현재 actor/session expiry, own Next origin, Root 확인 root identity와 `exec-ram` channel만 전달한다. S3 endpoint/DB/generic gate override를 추가하지 않는다. 실제 run/private flags는 검증한 native Env에서 상속한다.

## bounded Docker 전송과 stdout

전체 helper deadline은 monotonic 180초다. profile/source/create/inspect API는 기존 bounded Requests를 재사용해 각 최대30초로 요청한다. attached Exec start는 고정 CP396의 최대120초 workflow를 수용하도록 최대150초와 남은 전체시간 중 작은 값을 전달하고 호출 후에도 elapsed deadline을 검사한다. DI port는 `request(method,path,body,limit=...,timeout=...) -> (status:int,raw:bytes)`이며 **실제 Root transport가 스트리밍 중 timeout/byte cap과 API HTTP header 상한을 시행해야 한다**. 동기 callback이 영원히 block하면 Python만으로 선점할 수 없다. HTTP header와 raw transport를 파일/log에 복사하지 않는다.

Exec start 응답은 최대128KiB다. non-TTY Docker multiplex의 8-byte header만 허용하고 stdout stream=1, reserved bytes=0, 완전한 payload, 최대64 frames, 합계32KiB를 검사한다. stderr/plain fallback/truncated frame/과대 frame을 거절한다. frame을 합친 뒤 정확한 고정 marker와 물리적으로 한 줄인 strict UTF-8 JSON을 검증한다. 기존 decoder의 decoded duplicate key/BOM/float·비정규 integer 거절을 재사용한다.

Provision safe counts는 mode별 exact shape와 actors/drafts/residual 경계를 검사한다. CP406 setup/inspect의 optional `root:{id,publicId}`는 safe integer/lower UUID4 exact shape로 유지하고 cleanup에는 허용하지 않는다. 이 identity는 후속 고정 드라이버 입력이며 새 grant가 아니다. 기존 root없는 receipt도 호환한다. 반환한 `customerConserved:true`는 native fixture가 보고한 값이며 독립적인 고객 보존 증명으로 승격하지 않는다. `actualHttpAcceptance:false`, `customerConservationVerified:false`를 추가한다.

`issue_session`만 exact4 raw cookie envelope를 받아 `PrivateSession`에 private RAM으로 보관한다. repr는 credential을 생략하고 JSON serialization/safe summary를 제공하지 않는다. `.credentials()`는 trusted Root의 RAM 소비에만 사용할 exact4 복사본이다. cookie username/run, expiry, actor, name, token/HMAC shape를 검사한다. 이는 native cookie 검증을 대체하는 grant가 아니다. 다른 run/native의 session이나 복제한 session은 draft HTTP에 사용할 수 없다.

HTTP 결과는 CP396 exact safe receipt를 root ID/UUID, created owner, versions/hashes, 고정9 requests/create1/draft save1/reopen1/preview1/publish0과 대조한다. 원본문·title·nonce·쿠키·raw exception을 반환하지 않는다. `actualHttpAcceptance:false`, `cleanupVerified:false`, `customerConservationVerified:false`를 유지한다.

## 실패와 후속 정리

에러는 고정 `Private CMS execution refused`와 `execution_uncertain` boolean만 가진다. attached start를 시도한 후 오류/timeout/late drift/잘못된 receipt면 실행됐을 가능성을 표시한다. 자동 retry, 새 mutation UUID, 성공·미반영 추정, arbitrary kill/delete는 없다.

Root는 어떤 실패에서도 먼저 실행 요청이 더 진행되지 않도록 own process/container를 quiesce하고, 별도의 owned fixture cleanup과 현재 잔여/고객 보존 조회를 수행해야 한다. 필요하면 살아 있는 검증된 runtime에서 고정 cleanup mode를 사용하지만 이 helper가 Native/Next/network/COPY를 삭제하지는 않는다. 만료·profile/source drift 때문에 실행을 거절한 경우도 임의 실행으로 우회하지 않는다. Docker Exec RAM capture가 Docker logs에 들어가지 않는 계약은 Root actual transport가 지켜야 하며 이 도구는 hostile Python caller로부터 RAM을 격리하지 않는다.

## 증거

missing-module RED를 `artifacts/next-cms-cp401-private-exec-red.log`에 보존했다. 전용 테스트는 실제 issued Git/COPY/native/Next chain을 synthetic Docker ports와 조합하여 고정 명령/Env, source/code/MU/RO profile/TTL/network, create allowlist, split frames/byte caps/strict JSON, RAM cookie와 동일 issuer, late timeout/권한 frame 변경, 모호한 POST의 재시도0, safe result를 검증한다. 실제 Stage/API/DB/S3 실행 및 실제 HTTP acceptance는 Root 후속 작업이다.

## CP415 — 생성된 Exec의 실제 Docker 상태

Root의 CP414 safe 진단에서 attach start 전 신설 Exec 두 개가 `Running:false, ExitCode:null`을 반환했다. 기존 검증이 이 상태를 정수 0으로만 제한하여 provisioning과 cleanup을 실행 전에 거절한 실제 호환 오류였다. CP415는 실행 전 상태만 위 규칙으로 구분한다. 완료 후 null은 성공으로 인정하지 않으며 실행 불확실 상태로 거절한다. 새 synthetic 모델은 생성 시 null, start 완료 시 0으로 전환한다. 기존 0 생성 상태도 회귀로 검증한다. absent/nonzero/boolean/float/string 사례와 start 전 거절·start 후 거절의 실행 불확실 표시는 유지한다. 고정 명령·환경·출력·issuer·물리적 HTTP 증거 계약에는 변경이 없다. RED 로그는 `artifacts/next-cms-cp415-private-exec-red.log`이며 이 변경의 Stage 재실행은 Root가 별도로 수행한다.

## CP456 — 실패 진단의 제한된 RAM 전달

고정 provisioning marker의 실패 envelope만 `bounded_failure(row)`가 검증한다.
정확한 기존 FAIL/SOURCE_UNAVAILABLE/httpValidated:false 필드를 요구한다.
알 수 없는 outer 필드는 envelope 전체를 거절하여 `None`을 반환한다.
진단의 잘못된 타입·추가 필드·고정 enum 위반은 diagnostic 전체를 폐기하고
기존 세 필드만 반환한다. 허용된 phase와 readonly 진단만 깊은 복사본으로
돌려주며 raw exception/SQL/path/Env/credential을 보존하지 않는다.

`ExecError.boundedFailure`는 이 검증된 optional 실패 복사본이다. attached
start가 실패하고 completed inspect에서 nonzero를 거절하기 **전**에 bounded
stdout marker를 읽어 실패 관측을 보존한다. 오류 문자열은 그대로 고정되어
있고 종료코드 0·closed process·현재 소유/source 검증 조건은 바꾸지 않는다.
실패 receipt는 권한이나 성공·cleanup·customer conservation 증명이 아니다.
외부 Root driver는 이 필드 또는 동일 함수의 반환값만 안전한 진단으로
수용해야 하며 raw attached stdout을 로그에 복사하면 안 된다. 기존
`execution_uncertain` 의미와 자동 retry 금지는 유지한다.

session envelope와 HTTP workflow의 private 값은 이 실패 decoder에 들어가지
않는다. Docker framing/strict UTF-8/JSON/32KiB 출력 cap 및 fixed PHP marker가
먼저 통과해야 한다. malformed diagnostic은 기존 일반 오류가 남고,
unknown outer/cookie 필드가 있으면 진단을 포함한 전체 전달이 거절된다.
합성 Docker model과 실제 pinned PHP main offline 증거만 추가했으며 실제
Stage/API/Exec를 실행하거나 CP446 원인을 해결했다고 주장하지 않는다.

## CP474 — HTTP 드라이버의 별도 실패 envelope

`bounded_http_failure(row)`는 `result:FAIL`, `code:SOURCE_UNAVAILABLE`, `actualHttpAcceptance:false`, `cleanupVerified:false` exact envelope와 optional `diagnostic:{phase,reason,status}`만 받는다. phase는 HTTP entry/context와 고정 9단계, reason은 context/transport/status/headers/json/dto/deadline, status는 null 또는 int100..599이다. bool/float/string status, 알 수 없는 enum/필드와 raw payload는 진단에서 제외한다. 잘못된 diagnostic은 기존 generic HTTP FAIL로 축약하며 outer 추가 필드는 전체 거절한다. 반환은 독립 복사이다.

Provisioning의 `bounded_failure()`는 HTTP envelope를 받지 않고 이전 계약을 유지한다. `ExecError`는 두 별도 decoder 중 맞는 실패만 `boundedFailure`에 담으며 generic exception 메시지는 바뀌지 않는다. HTTP stdout marker를 completed 검사 전에 검증하여 nonzero 종료의 고정 실패 단계도 보존한다. 이것이 완료 확인을 대신하지 않는다. ExitCode0/Runningfalse/ProcessConfig/current source·runtime 검증, attached deadline/cap, inherited ENV, uncertainty와 cleanup 정책은 그대로이다. HTTP 진단은 실제 mutation 실패/미반영이나 Exec 종료, 성공 acceptance를 뜻하지 않는다.
