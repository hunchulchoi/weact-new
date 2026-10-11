# CP400 공개 HTTPS 초안 파일럿 배포 계획

CMS 합성 계정의 한시적인 초안 작성 시험을 준비하는 **미적용 운영 계획**이다. 실제 Stage API, 환경값, 고객 계정·글, 저장소에는 접근하지 않는다. 신규 overlay와 순수 Python DI 계획만 제공한다. private Next/native qualification, 해당 run 소유 actor 및 grant 준비, 실제 HTTPS 시험은 Root의 별도 작업이다. 이 문서나 JSON의 `qualified: true`는 활성화 권한이 아니다.

## 변경 범위

`compose.next-cms-draft-pilot.deploy.yaml`을 기존 `compose.deploy.yaml` 및 `compose.next-cms.deploy.yaml` 뒤에 적용한다.

- wordpress: `WEACT_NEXT_CMS_DRAFT_PILOT_ALLOW=1`, 필수 공유 run, `WEACT_DEMO=0`.
- next-cms: `WEACT_CMS_DRAFT_PILOT_ALLOW=1`, 같은 Native run 변수의 필수 값.
- run 보간은 두 서비스 모두 `${WEACT_NEXT_CMS_DRAFT_PILOT_RUN:?owned pilot run required}`이다.

서비스, 포트, 마운트, 라벨, worker, sourceOrigin, publicOrigin은 변경하지 않는다. 일반 write enabled=0/scope=disabled는 기존 CMS overlay대로 유지된다. Demo 시작 처리는 overlay에서 닫는다. 전용 파일럿은 기존 native 소유 scope와 TTL을 통과하는 초안 작업에만 쓰인다. 공용 게시판 설정, 공개 게시, 삭제, 고객 자료 작성 권한은 이 계획에서 만들지 않는다.

## DI API

고정 파일을 `importlib`로 읽고 아래 API를 사용한다. helper는 네트워크 client, credential loader, 자동 적용 CLI를 제공하지 않는다. 직접 실행은 고정 거절 JSON만 출력한다.

```python
context = plan.prepare_open(
    fresh_normalized_stack, owned_run,
    expected_commit=qualified_commit,
    expected_ref=qualified_readonly_tag,
    expires_at=expiry, now=now,
)
open_request = context.open_payload(fresh_normalized_stack_again, now=now)
# Root 리뷰 후에만 별도 API client로 적용한다.
close_request = context.close_payload(fresh_normalized_pilot_stack, now=later)
summary = context.safe_summary('close', now=later)
```

`context`는 같은 module instance의 private RAM registry에 발급된다. 복제, 새 생성, JSON 복원, 호출자가 주장하는 boolean으로 close 계획을 발급할 수 없다. 이것은 최초 설정 보존을 위한 운영 객체이며 PHP session/grant나 private qualification을 증명하지 않는다. `open_request`/`close_request`는 Env와 Git 인증을 포함할 수 있으므로 로그·파일·proof·도구 출력에 넣지 않는다. `safe_summary`만 공개한다.

## 정규화 계약 및 drift 거절

Root는 **최신 실제 조회**에서 아래 알려진 설정을 정확히 보존한 객체를 만든다. 단순한 저장된 과거 JSON을 fresh 조회라고 사용하지 않는다. 정규화 대상 밖의 Portainer 운영 설정은 Root가 따로 검토해야 한다.

- exact stack: `Id=38`, `EndpointId=3`, `Name=weact-new`, `Status=1`, `GitConfig`, `AdditionalFiles`, `Env`, `AutoUpdate`; optional positive `SourceID`.
- exact GitConfig: `URL`, `ReferenceName`, `ConfigFilePath`, `ConfigHash`, `TLSSkipVerify`; optional `Authentication`.
- repository는 기존 Forgejo URL, base는 `compose.deploy.yaml`, TLS skip은 false, ref는 `refs/tags/next-cms-cpN-stage-readonly`, hash는 Root가 별도 검증한 40자리 commit과 일치한다. 이 helper가 remote tag의 불변성이나 compiled 이미지 commit을 증명하지 않는다. 해당 tag에 새 overlay가 포함되어 있어야 한다.
- baseline files는 정확히 `[compose.next-cms.deploy.yaml]`, Env는 19개이다. 이름 중복·추가 필드·잘못된 UTF-8·각 값 64KiB 초과·총 1MiB 초과를 거절한다. source는 `http://weact-new-nginx-1`, public origin은 `https://weact-new.devfor.link` 그대로여야 한다.
- 일반 write gate는 0/disabled, 표시된 worker gate는 0이어야 한다. 다른 draft/private/write-pilot 환경값이 이미 있으면 거절한다. 기존 unknown 일반 Env는 순서와 원값을 보존한다.
- AutoUpdate는 명시 null 또는 기존 exact Interval/Webhook/JobID/ForceUpdate/ForcePullImage이다. 생략은 거절한다.

open은 공유 Native run Env **한 개**와 pilot AdditionalFile **한 개**만 추가한다. close는 현재 pilot 상태가 발급 context의 예상 상태와 전체 동일할 때만 원래 Env19/files를 돌려준다. Env 순서·값·인증·AutoUpdate·hash/ref·Status 등의 동시 변경은 거절한다. 다른 run 및 다른 overlay는 지우지 않는다.

Git 인증은 Portainer [2.45.1 update handler](https://github.com/portainer/portainer/blob/2.45.1/api/http/handler/stacks/stack_update_git.go)의 보존 경로를 따른다. 기존 SourceID가 있으면 그대로 보내며 inline 인증 변경을 하지 않는다. inline Authentication은 Username/Password와 optional Provider/AuthorizationType/GitCredentialID를 확인하고 기존 인증을 전달한다. nonzero credential/provider 참조에 SourceID가 없으면 지원하지 않고 거절한다. API가 가린 빈 Password는 빈 값 그대로 보내 기존 서버 비밀번호 유지 동작을 이용한다. 실제 숨겨진 비밀번호 변화 여부를 이 helper가 검증한다고 주장하지 않는다. 정규화 시 원래 Authentication/SourceID를 누락하면 안 된다. [RepoConfig의 인증 응답 정제](https://github.com/portainer/portainer/blob/2.45.1/api/git/types/types.go)도 이 경계에 포함된다.

## 적용·종료 책임

run은 lowercase UUIDv4이고 `now < expires_at <= now+1800`이어야 한다. open은 만료 이후 거절한다. **overlay 자체에 자동 종료 타이머는 없다.** native actor scope의 만료와 별개로 Root가 해당 TTL 안에 public 시험을 끝내고 close를 적용해야 한다. 만료된 뒤에도 context 기반 owned close는 가능하다. 프로세스/context 유실 시 자동 복원하지 않으며 Root가 실제 fresh 상태와 소유 증거를 확보해 별도 복구한다.

helper는 기존 ref를 바꾸지 않는 POST `/api/stacks/38/git?endpointId=3` 계획만 만든다. POST는 Git 설정 저장 단계이므로 Root가 fresh GET으로 Env/files/ref/AutoUpdate 보존을 확인한 후 별도 redeploy 및 health/HTTPS qualification을 수행한다. 동시 webhook/deployment와 충돌하면 무조건 새 상태를 확인하고 중단한다. 이 도구가 apply/redeploy의 원자성이나 자동 close 완료를 보장하지 않는다. 실제 write pilot은 private 실제 검증이 성공하고 Root가 검토한 뒤에만 활성화할 수 있다.

## 오프라인 TDD

- 신규 module 미존재 RED: `artifacts/next-cms-cp400-draft-plan-red.log`.
- 신규 16 tests + 기존 stage plan 11 tests, 총 27 PASS: `artifacts/next-cms-cp400-draft-plan-related-green.log`.
- stale stack/commit/ref, Env19 drift, 일반 gate, run mismatch, TTL, 발급 객체 복제, credential/source reference, AutoUpdate, 잘못된 UTF-8, exact overlay, safe output 및 close 보존을 확인한다.
- 테스트는 합성 자격정보와 객체만 사용한다. Stage API/DB/S3/계정/환경/서비스 변경 0. 실제 private/public HTTP 허용 증거는 이 checkpoint에 없다.
