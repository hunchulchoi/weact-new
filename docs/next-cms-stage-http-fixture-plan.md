# CP362 — Stage CMS fixture HTTP 계획 생성기

## 목적과 현재 상태

CMS #73의 실제 signed fixture 저장 수용 검증을 준비한다. 기존 CP77 HTTP stack은
로컬 `weact-stage-*`, 호스트 bind mount와 공개 loopback 포트를 전제로 하므로
현재 Portainer Stage에 그대로 실행할 수 없다. 이 checkpoint는 실행자가 아니라
실제 관측값을 검사하는 **pure 계획 생성기**다. 계획 생성은 저장 acceptance가 아니다.

`build_plan(evidence, run, qualified_commit, now=...)`는 private RAM의 Docker inspect
환경값을 검증한 뒤 조건부 구성 초안을 돌려준다. `build_inventory_plan(inventory,
run, qualified_commit, observed_at=..., now=...)`는 Root의 env 없는 safe inventory를
직접 검사한다. 양쪽 결과의 `safe_summary()`는 항상 `status: blocked`,
`executed: false`, `acceptanceCompleted: false`다. `proof/codeVerified` 같은 JSON
자가 증명은 입력으로 받지 않는다. 현 모듈에는 ready 승격·배포·실행 경로가 없다.

CLI는 stdin의 exact JSON 중 한 가지를 받고 summary만 stdout에 출력한다.

- `{evidence, run, qualifiedCommit, now}`
- `{safeInventory, observedAt, run, qualifiedCommit, now}`

2MiB·strict UTF-8·decoded 중복키·정규 비음수 정수 lexeme를 검사한다.
Unknown keys/숫자 exponent·fraction·-0/invalid input은 고정 오류로 종료한다.
Credential은 stdin/RAM에서만 취급하며 raw Env/private payload/exception cause를
출력하거나 파일에 저장하지 않는다. stdout은 Portainer 요청 본문이 아니다.

## 실제 관측 정본

Root의 `artifacts/next-cms-cp362-inventory.json`에서 아래 사항을 읽었다.

- Portainer stack **38**, endpoint **3**, 프로젝트 `weact-new`
- qualified deployment commit `71dbd8fe422d1e613bd7a2ab8a46db1bdeb8832d`
  (`hash`와 `actualHash` 일치, CP360 readonly)
- 실제 세 서비스 `weact-new-wordpress-1`, `weact-new-nginx-1`,
  `weact-new-next-cms-1` 모두 running/healthy
- 원본 공유 volume **weact-new_wp_data**: WordPress RW, nginx RO, Next mounts 없음
- 실제 external local bridge networks: `traefik_default`, `mariadb_default`,
  `minio_default`, `opensearch_opensearch-net`; 각 attached NetworkID를 동일 inventory와 비교
- 실제 baked images는 관측된 Docker `sha256:` image ID로만 참조하며 mutable tag를 실행에 사용하지 않음
- WordPress custom entrypoint/`php-fpm`, nginx entrypoint/`nginx -g daemon off;`,
  Next Node entrypoint/`node server.js`, Next user `node`를 검사
- source HostConfig의 privileged/host-network/public-port/custom-capability 변형 거절

Image inspect 404는 metadata 부재로 취급할 수 있고, 200이어도 image revision이 null인
현재 관측은 qualified code와의 일치 증명이 아니다. Stack commit·image ID 자체를
그 증명으로 승격하지 않는다. Inventory acquisition 중 컨테이너 교체 404가 있었으며
Root가 이름으로 다시 읽은 안정된 새 artifact를 사용했다. 파일 mtime은 소비 시점의
bounded freshness 입력으로만 사용했으며 원격 multi-read 원자성을 증명하지 않는다.

실제 safe inventory 소비 결과는 `next-cms-cp362-stage-http-plan-observed.log`에 있다.
Env가 의도적으로 없으므로 **privatePlanAvailable=false/plannedContainers=0**이고,
코드·설정·네트워크·fixture 실행 관련 미충족 증거를 정확히 출력했다.

## 조건부 private 구성 초안

Raw inspect의 실제 environment가 RAM으로 제공될 때만 private draft를 구성한다.
그 반환값에도 `executionAllowed: false`가 고정되어 있고 실행 승인이 아니다.
검증된 source Env만 복사하며 기존 Stage DB/MinIO 주소·자격을 새로 발명하지 않는다.

- run은 lowercase UUID4. network/ephemeral WP volume/4개 container 이름은 run에 묶음
- owner/run/source-stack/endpoint/commit/30분 expiry label; Traefik/Sablier labels는 false
- 원본 WP volume은 copy-init에 `/source` RO로만 연결
- 별도 run-owned volume `/target`에 WP 파일을 복제하고 현재 image의
  `/opt/weact/plugins/{weact-core,relevanssi}`와 `/opt/weact/themes/weact`만 overlay
- copy-init은 network none. 원본 custom entrypoint를 원본 volume에서 실행하지 않음
- WordPress는 복제 volume RO/direct `php-fpm`; worker/native search serving=0,
  data scope `weact-new`/prefix `weactnew_`/native fixture write scope
- nginx는 복제 volume RO/direct nginx. 새 격리 network에서만 `weact-new-php`
  alias를 사용하여 baked upstream을 기존 서비스와 충돌 없이 사용
- nginx alias `weact-new-nginx-1`로 기존 Next fixed source allowlist 유지
- WordPress만 기존 mariadb/minio networks에 연결. Traefik/OpenSearch에는 연결하지 않음
- Next `HOSTNAME=127.0.0.1`, `PORT=18082`, publicOrigin `http://127.0.0.1:18082`:
  기존 config가 허용하는 fixture origin을 사용. 공개 PortBindings/PublishAllPorts=0
- Next namespace 내부의 loopback HTTP로 후속 검증. Host proxy/공개 route를 만들지 않음
- read-only rootfs + bounded tmpfs, copy/FPM/nginx의 필요한 고정 capability만 명시.
  Next healthcheck는 3000 대신 18082에 맞춤

이 topology의 bootstrap/copy/healthcheck가 실제 Stage에서 성공했다는 주장은 하지 않는다.
기존 custom entrypoint sync/chown을 실행하지 않아 원본 filesystem을 바꾸지 않도록
계획했으나 복제 안정성·파일권한·실제 process startup은 후속 Root 실증 대상이다.

## 반드시 남아 있는 실행 전 요구

현재 builder는 다음을 증명할 수 없으므로 모두 blocker로 유지한다.

1. Qualified commit과 세 baked image/code의 실제 hash 일치
2. 복제 wp-config가 runtime Env를 동적으로 읽는지와 native staging/prefix 정합성
3. `DISABLE_WP_CRON=true`가 실제 적용되고 worker/cron 실행이 중지됐는지
4. 실행 직전 source container/image/network/volume/gate 재조회 및 provenance 일치
5. source RO copy·baked overlay·copied config readback 및 startup 부작용 없음
6. WP/plugin init가 fixture 생성 전에 원본 고객 자료를 변경하지 않는지
7. 기존 compose에 명시된 IPv4 pool 부족 환경에서 격리 named network를 안전하게 할당할 수 있는지
8. 공개 port 없이 private namespace HTTP/nonce/session/CMS scope가 실제 동작하는지
9. Root의 run-owned draft fixture 생성·정리 승인, before/after census와 고객 정본 불변 증거
10. Raw Env의 RAM-only 공급(현재 safe inventory에는 없음)

네트워크가 부족하다고 기존 public shared network에 nginx/Next를 붙이는 fallback은 없다.
Missing volume/image/code를 이름 추측이나 새 build로 대체하지 않는다. Payload는 전체
관측 context가 유효할 때의 검토용이며 이 모듈을 실행자로 재사용하면 안 된다.

## Acceptance 및 정리 범위

후속 실증 범위는 **draft 저장 → 같은 signed scope로 재열기 → private preview**다.
공유 DB에서 publish fixture를 만들면 실제 공개 목록에 나타날 수 있으므로
`publishedFixtureAllowed=false`, `publishAcceptanceCompleted=false`가 고정이다.
새 계정·fixture·DB·S3 객체·grant를 이 모듈이 만들지 않는다.

정리는 runtime을 유지한 채 Root가 기존 fixture cleanup을 먼저 실행하고 DB/S3
run-owned residual=0 및 customer census를 확인한 뒤, exact owner/run labels를
다시 검사하여 Next/nginx/WP/copy → 별도 volume → 격리 network 순서로 진행해야 한다.
기존 volume/network/live service를 지우는 계획은 없다. 이 모듈은 정리도 실행하지 않는다.

## TDD와 한계

- 신규 missing-module 실제 RED 기록 후 실제 planner 구현
- 신규 13 tests PASS: scope/commit/image/mount/network/host config, 원본 RO/별도 copy,
  no public ports, gates/loopback, RAM secret containment, fake proof 거절, blocked safe
  inventory, strict JSON/UTF-8/duplicates/numbers/bytes, stale inventory, immutable copies
- 기존 CP77 helper 회귀 16개 중 14 PASS/2 FAIL은 기존 upstream exact-one guard가
  현재 native-search와 일반 PHP의 동일 upstream 두 개를 거절하는 별도 baseline 문제.
  Root가 후속 checkpoint에서 수정하며 이 세 파일 범위에서는 변경하지 않음

로그: `artifacts/next-cms-cp362-stage-http-plan-{red,green,related,observed}.log`.
Python synthetic tests만 사용했다. Docker/Portainer call, Docker exec, 실제
DB/MinIO/fixture/account/customer mutation은 모두 0이다. 실제 저장 acceptance는 아직 0이다.
