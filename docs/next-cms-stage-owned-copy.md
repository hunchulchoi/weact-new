# CP371 / CP378 — 소유된 Stage COPY-only primitive

CMS fixture의 **복사 검증 단계만** 수행하는 DI 모듈이다. 현재 개발 증거는 synthetic Docker state machine이며 실제 Stage 실행은 Root 후속 작업이다. 기본 Docker API, 자격증명 로더, CLI, 자동 실행은 없다. CP362 계획과 CP368 읽기 증거의 기존 파일은 변경하지 않았다.

## API

```python
copy = prepare_copy(run, trustedDockerApi, repository)
safe = copy.safe_summary()
cleanup_copy(copy, trustedDockerApi)
```

`run`은 소문자 UUID4다. `repository`에서 Stage 360의 **고정 커밋** `71dbd8fe422d1e613bd7a2ab8a46db1bdeb8832d` Git blob을 읽는다. HEAD·작업 트리·호출자의 `verified:true`는 증거로 받지 않는다. optional `now/monotonic/sleep`는 신뢰된 내부 호출 및 disposable 테스트에 사용한다.

CP385의 optional `qualified_context`가 있으면 신뢰된 호출자가 이 모듈의 `e.qualified_git_context(repository, immutableSHA)`로 발급받은 정확한 context만 사용한다. 생략 시 기존 Stage360 기본값을 유지한다. 다른 모듈 instance·subclass·JSON·duck object는 허용하지 않는다.

주입된 API의 유일한 전송 인터페이스:

```python
request(method, path, body=None, *, limit, timeout) -> (status: int, body: bytes)
```

Root의 신뢰된 adapter는 지정 timeout을 실제로 강제하고 응답을 bound/close해야 한다. 이 동기 primitive는 adapter가 무시한 blocking I/O를 강제로 종료할 수 없다. endpoint 3 고정 경로만 사용하고, Portainer 자격증명/환경은 adapter RAM에만 존재해야 한다. 경로·이미지·command·source volume을 사용자 입력으로 선택하지 않는다. 재시도는 없다.

## 생성 전 읽기 검증

1. run-owned 이름의 container와 volume을 조회한다. 어느 이름이든 이미 있으면 POST/DELETE 없이 거절한다.
2. CP368 `qualified_git_manifest` + `collect_read_evidence`를 실제 읽기 흐름에 적용한다. baked/live core·theme·fixture·nginx·entrypoint 코드, salts 외 config-template 일치, 정적 환경 참조와 closed process env가 필요하다.
3. stack 38 configured/actual deployment hash가 Stage 360과 일치하고, 현재 WordPress container ID/image SHA 및 원본 volume이 `weact-new_wp_data`인지 확인한다.
4. source image inspect가 200이면 실제 source container image SHA와 ID가 같아야 한다. 404일 때만 CP378의 고정 후보 검증을 허용한다. 다른 오류는 fallback 없이 거절한다. 이미지의 기본 Env에 DB/S3/worker/private credential 설정이 있으면 거절한다. caller boolean은 증거가 아니다.
5. 실제 원본 wp-config와 baked Relevanssi 원문을 메모리에 읽고, 생성 직전 전체 source snapshot을 재확인한다.

CP368의 미증명 Next compiled-image 출처는 미증명으로 남는다. 이 primitive는 Next를 만들거나 실행하지 않는다.

## COPY-only 자원

- 이름은 CP362 `weact-cms-fixture-{run}-copy` / `...-wp-data`와 동일하다.
- owner/run/expiry(+1800초)/stack/endpoint/고정 source commit와 고유 copy-attempt UUID 표식을 container·volume에 붙인다. traefik/sablier는 false다.
- volume은 새 소유 이름의 `local` driver이며 임의 driver options가 없다. Docker volume create가 기존 이름을 반환하는 race도 고유 attempt 표식으로 구별한다.
- container는 실제 image SHA, `/bin/sh -eu -c`와 **CP362의 고정 copy command만** 사용한다. WordPress entrypoint/php-fpm/nginx/Next를 실행하지 않는다.
- `Env:[]`, network mode `none`, 추가 network/DB 환경/공개 port/privileged/host namespace 없음, read-only root filesystem, 재시작 없음이다.
- 원본 volume은 `/source` **RO**, 새 소유 volume은 `/target` RW다. 두 mount의 `VolumeOptions.NoCopy=true`로 Docker의 초기 volume population도 금지한다.
- image의 선언된 volume은 `/var/www/html` 하나만 허용한다. 이 위치를 `ro,nosuid,nodev,size=1m,mode=0555` tmpfs로 가려 익명 volume 생성을 방지한다. 실제 inspect의 두 소유 volume 외 mount는 `/tmp` RW 또는 `/var/www/html` RO tmpfs만 허용한다. 다른 volume/type/destination은 거절한다.
- root shell의 복사에 필요한 CHOWN/DAC_OVERRIDE/FOWNER만 추가하고 나머지 capabilities는 drop한다. no-new-privileges를 적용한다.

명시적 `POST volumes/create`, `POST containers/create`, `POST container/start`는 각각 한 번뿐이다. copy container의 시작은 앱 시작으로 표시하지 않는다. source container 설정·원본 mount는 변경하지 않는다.

## Docker inspect 의미 검증

start/대기/readback/cleanup마다 issued container ID·정확한 이름·image·labels·원본 RO/target RW/no-copy·network-none·고정 command·보안 profile을 검사한다. 원본 세 container ID는 copy ID가 될 수 없다.

동등한 Docker 표현만 정규화한다:

- `CHOWN` / `CAP_CHOWN` 등 정확한 세 capability와 `ALL` / `CAP_ALL`, 배열 순서만 허용한다. 추가/중복 capability는 거절한다.
- no-new-privileges의 bare / `:true` / `=true`만 허용한다. false와 추가 security options는 거절한다.
- target mount의 omitempty `ReadOnly:false`, `RestartPolicy.MaximumRetryCount:0`, 비어 있는 PortBindings의 null/{} 표현을 허용한다.
- 이미지 기본 Env 값은 그대로여야 한다. Docker가 추가 HOSTNAME을 Config.Env에 포함한 경우 copy container ID 앞 12자와 Config.Hostname이 같을 때만 허용한다. 추가 DB Env·중복 key·다른 값은 거절한다.

이 정규화는 synthetic inspect 변형 회귀로 검증했다. 실제 Stage Docker 직렬화 확인은 Root 후속 실행 증거다.

## 완료/readback 및 실패

- 전체 primitive 예산 300초, API 호출 최대 30초, copy 완료 대기 120초/최대 122회 poll이다. copy exit code 0만 통과한다. 신뢰된 adapter가 bounded I/O 계약을 지켜야 한다.
- Docker archive GET으로 복사된 core·theme를 고정 Git 원문에, Relevanssi를 실제 source baked 원문에, wp-config를 실제 source 원문에 비교한다. CP368의 TAR/JSON/budget 방어를 재사용하고 디스크로 추출하지 않는다.
- 원본 config를 재조회하고 CP368 실제 코드 증거 및 stack/container/Env/image/mount/network snapshot을 끝에 다시 확인한다. source 변경이나 readback 차이는 성공이 아니다.
- POST 응답이 불확실해도 재시도하지 않는다. 이름과 **이번 시도의 고유 attempt 표식**을 다시 읽어 이번 생성 자원인지 확인한 후만 정리한다. 외부 race 자원은 입양하거나 삭제하지 않는다.
- 실패 시 정리는 이번 시도 소유 자원만 대상으로 한다. `CopyError`는 고정 이유와 `cleanup:notNeeded|completed|blocked`만 제공한다. 원문 cause/Env/config/password나 그 해시는 출력하지 않는다.
- ownership/profile이 달라졌거나 정리 API가 실패하면 `blocked`로 남긴다. 무조건 force cleanup을 성공으로 주장하지 않는다.

## 별도 cleanup

`cleanup_copy`는 in-process issued handle만 받는다. JSON run/name/`verified:true`를 삭제 proof로 받지 않는다. container와 volume **둘 다** 정확한 labels/시도/name/ID/mount/network를 확인한 후 container를 `v=false`로 제거한다. 이후 volume 표식을 다시 검사하고 해당 소유 volume만 삭제한다. container 제거 사이 volume 교체가 있으면 volume은 삭제하지 않는다. `weact-new_wp_data` 및 원본 Stage container는 삭제 경로가 될 수 없다.

## 범위와 수용시험

safe summary는 copied-code/config/source 일치만 표시한다. `nativeStartupReadOnly:false`, `acceptanceCompleted:false`, `publishedFixtureAllowed:false`를 유지한다. DB/객체 작업은 없으며 공개 port나 앱 process를 만들지 않는다.

이 결과는 전체 WordPress data volume의 원자 snapshot이나 media/DB 정합성 증명이 아니다. 공유 원본 파일시스템은 전역 잠금을 하지 않는다. 검증한 code/config 외 가변 파일의 동일 시점 일치, clone cron/config 실행, 앱 기동, 격리 HTTP/session, draft 저장·재열기/private preview, cleanup census는 Root 후속 증거가 필요하다. 공개 게시 fixture는 허용하지 않는다.

## TDD

- missing-module RED: `artifacts/next-cms-cp371-owned-copy-red.log`
- ambiguous creation/Docker omitempty RED: `...-edge-red.log`
- unsafe host profile RED: `...-profile-red.log`
- capability/HOSTNAME normalization RED: `...-normalization-red.log`
- engine volume population 방어 RED: `...-nocopy-red.log`
- source container ID 오인 방어 RED: `...-source-id-red.log`
- 최종 새 25 tests GREEN: `artifacts/next-cms-cp371-owned-copy-green.log`

실제 고정 Git manifest 전체를 synthetic copy/readback에 연결한 회귀가 포함된다. 실제 Portainer/Docker 호출·Stage 생성·DB/S3 변경은 이 개발 과정에서 0이다.

## CP378 — 운영 이미지 ID 404의 후보 검증

Root의 실제 CP371 조회 3회는 운영 image ID inspect 404 때문에 POST 0으로 막혔다. 현재 fixed tag의 ID가 운영 ID와 다르므로 태그 존재만으로 복사 권한을 만들지 않는다. 관찰 기록은 `artifacts/next-cms-cp371-actual-copy.json`, `next-cms-cp371-image-read.json`, `next-cms-cp378-image-profile.json`이다. 이 기록은 COPY 성공이나 CMS 저장 수용시험 증거가 아니다.

운영 image ID가 **404일 때만** `weact-new-wordpress`를 GET한다. 반환된 immutable `sha256:` ID를 다시 inspect하여 ID/config/entrypoint/Env/volume 선언을 검증하고, container create에는 이 SHA만 넘긴다. tag 이름으로 create하지 않는다. network-none의 소유 container를 **정지된 created 상태**로 만든 뒤 다음 8개 archive를 RAM에서 비교한다.

| 후보 baked 경로 | 비교 정본 |
| --- | --- |
| `/opt/weact/plugins/weact-core` | Stage360 Git core 전체 |
| `/opt/weact/themes/weact` | Stage360 Git theme 전체 |
| `/workspace/scripts/fixtures` | Stage360 Git fixture 전체 |
| `/usr/local/bin/weact-entrypoint.sh` | Stage360 Git custom entrypoint |
| `/usr/local/etc/php/conf.d/weact-uploads.ini` | Stage360 Git uploads 설정 |
| `/opt/weact/plugins/relevanssi` | 현재 원본 container의 baked vendor 원문 |
| `/usr/src/wordpress/wp-config-docker.php` | 현재 원본 container의 template 원문 |
| `/usr/local/bin/docker-entrypoint.sh` | 현재 원본 container의 official entrypoint 원문 |

원본 template/official entrypoint/vendor를 다시 읽고, CP368의 실제 baked/live code evidence와 원본 config/runtime snapshot도 start 직전에 재확인한다. 불일치·위험 TAR·이미 시작된 후보는 start 0이며, 이번 attempt의 소유 자원만 guarded cleanup한다. 이미지 raw Env와 config/template/entrypoint 원문 및 config 관련 해시는 출력하거나 artifact에 저장하지 않는다.

후보 검증은 native startup이나 compiled Next 출처 증명으로 승격하지 않는다. `candidateImageUsed`와 `candidateImageManifestVerified`는 COPY handle의 안전 요약에만 추가되며 `acceptanceCompleted:false`, `nativeStartupReadOnly:false`, 공개 fixture 금지는 그대로다. 고정 Git manifest 전체의 synthetic 후보/복사/readback 회귀를 포함한다. 실제 Docker tmpfs 직렬화·실제 COPY·cleanup 검증은 Root 실행이 필요하다.

CP378 TDD:

- 후보/volume mask 실제 baseline RED: `artifacts/next-cms-cp378-candidate-copy-red.log` — 31 tests, 2 failures + 2 errors.
- 원본 코드 변경의 pre-start fence RED: `artifacts/next-cms-cp378-source-fence-red.log` — 35 tests, 1 failure.
- 최종 표적 GREEN: `artifacts/next-cms-cp378-candidate-copy-green.log` — 35 tests.
- 관련 Stage pure 회귀: `artifacts/next-cms-cp378-stage-related.log`.

CP378 개발자의 실제 API/Stage 실행은 0이다. archive 비교는 관찰한 파일의 순차 읽기 검증이며 원본 파일시스템 전역 CAS나 원자 snapshot을 보장하지 않는다.

## CP380 — Docker volume 생성 응답

Root의 실제 COPY 실행에서 volume 생성이 HTTP 200을 반환하여 기존 201-only 검사가 실패했다. volume create만 200/201을 허용하고, 이름·고유 attempt 표식·실제 volume inspect 검사는 그대로 유지한다. container create는 여전히 201만 허용한다. 다른 상태는 성공으로 처리하지 않으며, 응답이 불확실해도 재시도 없이 이번 소유 자원만 정리한다.

- 실제 동작 재현 RED: `artifacts/next-cms-cp380-volume-status-red.log` — 36 tests, 1 error.
- 표적 GREEN: `artifacts/next-cms-cp380-volume-status-green.log` — 36 tests.
- 관련 Stage 회귀: `artifacts/next-cms-cp380-stage-related.log` — 77 tests.

CP380 개발 중 Stage/API 호출은 0이다. 실제 COPY 재실행 및 수용 여부는 Root의 별도 실행 증거다.

## CP382 — 이미지에서 상속되는 Compose 라벨

Root의 실제 Docker inspect에서 이미지의 `com.docker.compose.project`, `com.docker.compose.service`, `com.docker.compose.version` 라벨이 생성된 컨테이너에 상속됨을 확인했다. 이번 생성 라벨만 비교하던 조건 때문에 정지 상태 소유 컨테이너의 검사와 정리가 막혔다. 관찰 기록은 `artifacts/next-cms-cp380-copy-owned-profile.json`이다.

이미지 inspect에서 이 세 key의 문자열만 캡처한다(값별 UTF-8 256 bytes 이하, C0/C1/DEL 없음). 다른 라벨 및 proxy/secret/fixture 권한 라벨은 생성 전에 거절한다. 후보 태그와 immutable ID의 config 일치 검사도 그대로 적용한다. 컨테이너 expected labels는 `{**imageLabels, **issuedLabels}`이며 issued labels가 우선한다. 실제 컨테이너에 추가·삭제·변경된 라벨은 정리 권한으로 인정하지 않는다. 볼륨은 이미지 상속 대상이 아니므로 기존 exact issued labels 검사 그대로다.

create 응답의 nonempty `Warnings`와 알려지지 않은 추가 envelope 필드는 여전히 거절한다. 경고가 있는 응답 뒤 실제 생성된 자원을 발견하더라도 검증된 이미지 상속 라벨과 이번 attempt의 소유 라벨이 일치하는 자원만 정리한다. 원인 미확인 경고나 Portainer metadata를 성공으로 일반화하지 않는다.

- 실제 상속 라벨 RED: `artifacts/next-cms-cp382-image-labels-red.log` — 40 tests, 2 failures + 2 errors.
- 표적 GREEN: `artifacts/next-cms-cp382-image-labels-green.log` — 40 tests.
- 관련 Stage 회귀: `artifacts/next-cms-cp382-stage-related.log` — 81 tests.

CP382 개발자의 Stage/API 호출은 0이다. 기존 정지 자원의 정리 및 COPY 재실행은 Root가 별도 증거로 수행한다. 수용시험 완료·native startup 증명은 여전히 false다.

## CP383 — Portainer create 응답 envelope

Root가 실제 201 응답을 안전하게 투영하여 `Id`, `Warnings`, `Portainer` 세 top-level key와 경고 0개를 확인했다. 이 API에서는 선택적인 `Portainer`가 정확히 `{ResourceControl: object|null}`인 경우만 허용한다. 기존 Engine 응답 `{Id,Warnings}`도 그대로 허용한다. 다른 top-level key, 잘못된 Portainer 구조, 알 수 없는 추가 key, nonempty Warnings는 거절한다. HTTP 상태는 여전히 container create 201만 허용한다.

Portainer의 ResourceControl 내용은 전송 크기 한도와 strict JSON decoder를 거친 뒤 무시한다. container ID·라벨·volume·profile·소유권 증거로 사용하거나 재전송하지 않는다. Engine ID가 잘못됐거나 실제 소유 라벨이 변조된 경우 ResourceControl에 그럴듯한 ID/라벨이 있어도 통과하지 않는다. 실패 후 정리는 실제 issued attempt의 inspect proof만 사용한다.

- 관찰된 envelope 재현 RED: `artifacts/next-cms-cp383-create-envelope-red.log` — 43 tests, 1 error.
- 표적 GREEN: `artifacts/next-cms-cp383-create-envelope-green.log` — 43 tests.
- 관련 Stage 회귀: `artifacts/next-cms-cp383-stage-related.log` — 84 tests.

CP383 개발자의 실제 Stage/API 실행은 0이며 COPY 및 CMS 저장 수용시험을 완료로 표시하지 않는다.

## CP385 — 발급된 immutable Git context에 연결

```python
context = owned_copy.e.qualified_git_context(repository, qualifiedCommit)
copy = owned_copy.prepare_copy(run, trustedDockerApi, repository,
                               qualified_context=context)
```

Root가 승인한 immutable commit을 선택한다. context factory는 실제 Git commit/blob과 manifest를 검증하지만 그 커밋의 QA 승인이나 compiled Next 이미지를 증명하지 않는다. context는 Git object 원문에서 발급된 in-process 객체이며 caller JSON/`true`를 증거로 승격시키지 않는다. Python API 경계는 악성 in-process 코드를 격리하는 보안 sandbox가 아니다.

explicit context의 manifest를 candidate/pre-start/copy/readback에 사용한다. 모든 `collect_read_evidence`와 `read_snapshot`은 같은 context를 받아 configured/actual deployment hash를 해당 commit으로 검증한다. 컨테이너·볼륨의 commit/source-hash 라벨과 handle의 안전 요약도 같은 commit이다. context의 manifest getter가 반환한 외부 dict를 변경해도 발급된 원문은 바뀌지 않는다. 기존 기본값·recovery용 constructor의 optional default는 유지했다.

다른 hash의 Stage·초기 configured/actual 불일치·검증 중 hash 변경·최종 hash 변경은 통과하지 않는다. 초기 불일치는 POST 0, candidate 검증 중 변경은 start 0/이번 소유 자원 정리, COPY 후 변경은 성공을 반환하지 않고 이번 소유 자원만 정리한다. forged issuer는 CP384 public collector의 검증에서 resource POST 전에 거절한다. 사용자 입력에서 image/path/commit을 선택하는 CLI나 HTTP 경로는 없다.

- 기능 미지원 실제 RED: `artifacts/next-cms-cp385-qualified-copy-red.log` — 48 tests, 5 errors.
- 표적 GREEN: `artifacts/next-cms-cp385-qualified-copy-green.log` — 48 tests.
- CP384 포함 관련 회귀: `artifacts/next-cms-cp385-stage-related.log`.

nondefault synthetic Git commit의 실제 Git objects→issued context→현재 source→후보/복사/readback 연결을 검증했다. disposable Git fixture 외 운영 Git/index/Stage/API/DB/S3 작업은 0이며 수용시험 완료·native startup은 계속 false다.
