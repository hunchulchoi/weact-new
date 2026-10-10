# CP322 — 서버 전용 권한 변경 요청 어댑터

## 등록되지 않은 제품 모듈

신규 `ClientPermissionMutationHttp(origin, fetcher = fetch).change(cookieHeader, input, externalSignal?)`는 CP323과 합의한 고정 native POST `/wp-json/weact/v1/next-cms/client-management/permissions`를 호출합니다. 기존 입력 helper `clientPermissionChangeInput`의 exact7 JSON을 재사용합니다. URL에는 비밀번호·target·policy·mutationId를 넣지 않습니다. 이 체크포인트는 browser route/UI/API 등록, gate 활성화, 고객/Stage 정책 쓰기를 수행하지 않습니다.

origin은 기존 `loadConfig`의 allowlist로 검증합니다. 기존 fixture-only `writesEnabled`가 false이면 `WRITE_DISABLED` 403으로 network 전에 차단합니다. 새 환경변수나 권한은 추가하지 않습니다. 한 canonical WordPress logged-in cookie만 선택하며 cookie/nonce는 서버의 fixed-origin 요청에만 사용합니다. fetch의 credentials는 omit이고 cache no-store/redirect error입니다. 전용 developer permissions-mode native bootstrap이 정본이며 role·manage_options·콘텐츠 CRUD로 이를 추론하지 않습니다.

## 실제 읽기·변경 흐름

전체 작업에 하나의 5초 deadline과 caller abort를 적용합니다.

1. permissions-mode bootstrap에서 actor, nonce, 현재 유효 expiry를 검증합니다.
2. 현재 permissions snapshot을 읽어 exact12 catalog, actor/label, active nonself target을 검증합니다.
3. native POST를 **한 번만** 보내고 bounded response를 검증합니다. password 재인증과 CAS/fixture writer 권한/ledger는 native가 판단합니다.
4. 현재 snapshot을 다시 읽어 response afterVersion 및 각 변경 상태, 전체 제출된 logical boolean과 일치하는지 검증합니다.
5. bootstrap을 다시 읽어 actor/label/current session과 initial/final expiry를 확인합니다. 이전 receipt는 권한의 영구 보증으로 해석하지 않습니다.

이전 불확실한 요청이 이미 commit된 경우 input.version이 current snapshot과 달라도 POST 이전에 무조건 거절하지 않습니다. native가 동일 UUID/patch와 새 password 재인증을 검증하여 replay를 결정합니다. 새 저장 결과는 before snapshot.version이 input.version과 같아야 하고, replay에서는 before snapshot이 input 또는 result 버전이어야 합니다. before가 input 버전이면 모든 실제 논리 변경과 result changes를 비교합니다. accounts bool projection은 원문 필드의 absent와 explicit false를 구분하지 않으므로, false before에 native `deny` 또는 `unset`은 기존 logical-flip 계약에 따라 허용합니다. 같은 UUID를 동시에 요청한 경우 pre snapshot이 아직 input 버전이어도 정상 native replay를 받을 수 있습니다.

POST 이후 snapshot/session/timeout 실패는 성공으로 추정하지 않으며 재요청·보상·rollback도 하지 않습니다. 서버가 commit했을 가능성이 있으므로 후속 UI는 원래 UUID와 frozen payload를 보존해 명시적으로 재시도해야 합니다. 이 모듈 자체의 자동 retry는 0입니다.

## exact response

신규 `ClientPermissionMutationResult`는 `{actorId,targetId,version,mutationId,changes,replayed}` 6개 필드뿐입니다. 변경 항목은 `{resource,operation,before,after}`만 허용합니다. known12 ID/CRUD 순서 후 accounts create/delete 순서, 중복 없는 canonical order, nonempty, 최대 실제 가능한 **42개**(page4의 N/A8 제외)를 검증합니다. before allow/deny/unset, after allow/deny이며 진짜 logical flip만 허용합니다. page create/delete, unknown resource/operation/attrs, 잘못된 actor/target/mutationId, unchanged version, partial changes, proposal과 다른 after는 거절합니다. 원시 native body/error/cookie/nonce/password는 반환하지 않습니다.

POST/인증 receipt는 64KiB, snapshot은 기존 4MiB, 입력 JSON은 기존 32KiB를 제한합니다. strict UTF-8/decoded duplicate key/canonical safe integer lexer를 재사용합니다. 각 chunk를 복사하여 producer reused-buffer 변경을 차단합니다. identity encoding은 Content-Length와 실제 decoded byte 수를 정확히 맞춥니다. canonical gzip/br/deflate는 fetch가 decoded bytes를 반환하므로 declared compressed wire cap과 decoded cap을 각각 검증하고 두 길이를 서로 같다고 강제하지 않습니다. 알 수 없거나 혼합된 encoding은 거절합니다.

HTTP 400/401/403/404/409/422는 기존 safe CmsSourceError로, 413은 safe 400으로, 기타 실패는 generic503으로 전달합니다. native `NO_CHANGE` 422는 safe `INVALID_REQUEST` 422로, native write-disabled503은 generic503으로 최소화합니다. 원본 오류 본문을 읽어 노출하지 않습니다. caller-facing private response headers는 후속 BFF route의 역할이며 여기서는 upstream response headers를 복사하지 않습니다.

stream/header/status rejection, deadline, ignored late fetch/reader에서도 body/reader cancel은 한 번만 시도하며 await하지 않습니다. synchronous cancel/releaseLock throw 또는 never-resolving cancel이 valid receipt나 deadline을 바꾸지 않습니다. 아무 응답도 없는 소스에 대해 fabricated success를 만들지 않습니다.

## 증명

- 실제 module 미구현 RED: `artifacts/next-cms-cp322-permission-mutation-red.log` (2 suites import failure).
- actual before-version/partial changes 경계 RED: `next-cms-cp322-permission-mutation-completeness-red.log` (3 FAIL / 27 PASS).
- source/decoder/실제 private-stream lifecycle focused 결과: `next-cms-cp322-permission-mutation-green.log`.
- 기존 권한 읽기/입력 및 UI 연결 회귀: `next-cms-cp322-permission-mutation-related.log`.
- 전체 TypeScript: `next-cms-cp322-permission-mutation-typescript.log`.

시험은 synthetic cookie/password와 mock fixed-source HTTP만 사용합니다. 실제 native 저장·재인증·Stage/DB/Git/Plane 작업은 수행하지 않았습니다.

최종 Node 24.21.0 focused 2 suites는 **63 PASS**, 기존 입력/읽기/UI와 CP325 실제 Request handler 소비를 포함한 관련 9 suites는 **343 PASS**(2.19s)입니다. 전체 TypeScript exit 0을 기록했습니다. 소유 변경은 신규 contract/source/테스트2/doc의 5파일뿐이며 기존 source와 UI/input contract는 수정하지 않았습니다.
