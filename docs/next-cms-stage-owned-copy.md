# CP371 — 소유된 Stage COPY-only primitive

CMS fixture의 **복사 검증 단계만** 수행하는 DI 모듈이다. 현재 개발 증거는 synthetic Docker state machine이며 실제 Stage 실행은 Root 후속 작업이다. 기본 Docker API, 자격증명 로더, CLI, 자동 실행은 없다. CP362 계획과 CP368 읽기 증거의 기존 파일은 변경하지 않았다.

## API

```python
copy = prepare_copy(run, trustedDockerApi, repository)
safe = copy.safe_summary()
cleanup_copy(copy, trustedDockerApi)
```

`run`은 소문자 UUID4다. `repository`에서 Stage 360의 **고정 커밋** `71dbd8fe422d1e613bd7a2ab8a46db1bdeb8832d` Git blob을 읽는다. HEAD·작업 트리·호출자의 `verified:true`는 증거로 받지 않는다. optional `now/monotonic/sleep`는 신뢰된 내부 호출 및 disposable 테스트에 사용한다.

주입된 API의 유일한 전송 인터페이스:

```python
request(method, path, body=None, *, limit, timeout) -> (status: int, body: bytes)
```

Root의 신뢰된 adapter는 지정 timeout을 실제로 강제하고 응답을 bound/close해야 한다. 이 동기 primitive는 adapter가 무시한 blocking I/O를 강제로 종료할 수 없다. endpoint 3 고정 경로만 사용하고, Portainer 자격증명/환경은 adapter RAM에만 존재해야 한다. 경로·이미지·command·source volume을 사용자 입력으로 선택하지 않는다. 재시도는 없다.

## 생성 전 읽기 검증

1. run-owned 이름의 container와 volume을 조회한다. 어느 이름이든 이미 있으면 POST/DELETE 없이 거절한다.
2. CP368 `qualified_git_manifest` + `collect_read_evidence`를 실제 읽기 흐름에 적용한다. baked/live core·theme·fixture·nginx·entrypoint 코드, salts 외 config-template 일치, 정적 환경 참조와 closed process env가 필요하다.
3. stack 38 configured/actual deployment hash가 Stage 360과 일치하고, 현재 WordPress container ID/image SHA 및 원본 volume이 `weact-new_wp_data`인지 확인한다.
4. source image inspect의 ID가 실제 source container image SHA와 같아야 한다. 이미지의 기본 Env에 DB/S3/worker/private credential 설정이 있으면 거절한다. image inspect 404나 caller boolean으로 통과시키지 않는다.
5. 실제 원본 wp-config와 baked Relevanssi 원문을 메모리에 읽고, 생성 직전 전체 source snapshot을 재확인한다.

CP368의 미증명 Next compiled-image 출처는 미증명으로 남는다. 이 primitive는 Next를 만들거나 실행하지 않는다.

## COPY-only 자원

- 이름은 CP362 `weact-cms-fixture-{run}-copy` / `...-wp-data`와 동일하다.
- owner/run/expiry(+1800초)/stack/endpoint/고정 source commit와 고유 copy-attempt UUID 표식을 container·volume에 붙인다. traefik/sablier는 false다.
- volume은 새 소유 이름의 `local` driver이며 임의 driver options가 없다. Docker volume create가 기존 이름을 반환하는 race도 고유 attempt 표식으로 구별한다.
- container는 실제 image SHA, `/bin/sh -eu -c`와 **CP362의 고정 copy command만** 사용한다. WordPress entrypoint/php-fpm/nginx/Next를 실행하지 않는다.
- `Env:[]`, network mode `none`, 추가 network/DB 환경/공개 port/privileged/host namespace 없음, read-only root filesystem, 재시작 없음이다.
- 원본 volume은 `/source` **RO**, 새 소유 volume은 `/target` RW다. 두 mount의 `VolumeOptions.NoCopy=true`로 Docker의 초기 volume population도 금지한다.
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
