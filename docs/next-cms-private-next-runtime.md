# CP395 사설 Next 실행 DI 헬퍼

`scripts/fixtures/next-cms-private-next-runtime.py`는 Root가 명시적으로 호출하는 사설 초안 파일럿 실행 helper입니다. 기본 Docker client, CLI, credential loader, HTTP/ready probe, fixture provisioning 및 자동 실행은 없습니다. 오프라인 테스트에서는 합성 Docker API만 호출합니다.

## 발급과 호출 순서

Root는 이 모듈을 한 번만 import하고 해당 모듈의 `native.copy`와 `native.e` 인스턴스에서 COPY/context/native 핸들을 발급해야 합니다. 다른 module instance의 핸들, 복사/직렬화/직접 생성한 핸들은 허용하지 않습니다.

```python
# runtime = importlib로 위 고정 helper를 한 번 로드한 모듈
context = runtime.native.e.qualified_git_context(repo, qualified_commit)
owned_copy = runtime.native.copy.prepare_copy(run, api, repo, qualified_context=context)
owned_native = runtime.native.start_native(owned_copy, api, qualified_context=context)
owned_next = runtime.start_next(owned_native, api, qualified_context=context)
# Root의 별도 소유 client/probe 및 실제 acceptance는 여기서 수행하지 않습니다.
runtime.cleanup_next(owned_next, api)
runtime.native.cleanup_native(owned_native, api)
runtime.native.copy.cleanup_copy(owned_copy, api)
```

API는 `start_next(issuedNative, trustedApi, *, qualified_context, now=None, monotonic=...)` 및 `cleanup_next(issuedNext, trustedApi, *, monotonic=...)`입니다. Native issuer의 실제 state, started flag, UUID/TTL, 발급된 COPY의 보존된 값 및 동일 qualified commit/manifest를 검사합니다. 원본 context 객체 identity가391 state에 저장되지 않으므로 객체 identity 동일성을 주장하지 않습니다. 이 발급 검사는 신뢰된 Python caller를 위한 protocol이며, private module memory를 고의로 조작하는 Python code의 sandbox가 아닙니다.

## 원본과 이미지 검사

모든 원본 서비스의 fresh full snapshot 및 기존 closed-write/draft/worker gates를 읽고 COPY volume/container/profile, copied plugin/theme/config/vendor bytes, MU wrapper, native full profile을 재검증합니다. 생성 전과 시작 전, 시작 응답 후 다시 source/context/expiry/image/profile을 검사합니다.

Next 이미지는 원본 `next-cms.Image`의 immutable `sha256:` ID만 사용합니다. Image Config는 `docker-entrypoint.sh`, `node server.js`, User `node`, WorkingDir `/app`, volume 없음, 제한된 public 기본 환경과 compose label만 허용합니다. 상속 환경은 PATH/Node·Yarn version 및 기본 Node production/telemetry/host/port만 허용하며 8KiB로 제한합니다. private/grant/DB/S3/credential 환경을 상속하지 않습니다.

이 검사는 compiled Next commit을 증명하지 않습니다. `safe_summary()`는 `compiledNextCommitVerified:false`, `acceptanceCompleted:false`를 명시합니다. Root가 별도로 Git/build/image qualification을 해야 하며 단순 컨테이너 시작을 CMS HTTP 성공으로 해석해서는 안 됩니다.

## 전용 Next 실행 profile

컨테이너명은 `weact-cms-fixture-<run>-next`, 네트워크는 발급 native의 기존 소유 네트워크뿐입니다. 새 네트워크를 생성하지 않습니다. 네트워크 label/ID/driver/subnet과 구성원을 검사하며 native 및 발급된 Next만 허용합니다. probe/client를 추가하면 먼저 제거해야 이 helper의 정리를 실행할 수 있습니다.

- 원 native 소유 label + 고유 `weact.fixture.next-attempt` UUID
- private compose project/service, Traefik/Sablier false
- Entrypoint `node`, Cmd `server.js`, User `node`, `/app`
- rootfs read-only, CapDrop ALL, no-new-privileges, restart no
- host port/bind/volume/mount/device/다른 network 없음
- `/tmp` 64MiB 및 `/app/.next/cache` 64MiB의 고정 tmpfs만 허용
- 자동 image healthcheck는 NONE; 별도 health 검증 없음

Docker의 created/Runningfalse/ExitCode0 단계는 bridge endpoint가 아직 할당되지 않아 NetworkID와 EndpointID가 정확히 빈 문자열일 수 있습니다. 이 경우에만 고정 owned NetworkMode와 fresh network profile/다른 구성원 없음으로 검사하고, Next가 아직 구성원으로 등록되지 않았는지도 확인합니다. running 단계는 정확한 발급 NetworkID와 Next 구성원 등록이 필요하며 빈 값/다른 ID는 계속 거절합니다. 이 좁은 예외는 실제 Root의 Native created inspect 관찰(CP398)에 맞춘 합성 RED→GREEN으로 검증합니다.

고정 환경은 NODE_ENV production, HOSTNAME 0.0.0.0, PORT3000, telemetry disabled와 CP394 exact private tuple입니다. `WEACT_API_BASE_URL=http://<issued-native-name>:18082`, 같은 run의 private/draft flags, 공개 Origin `https://weact-new.devfor.link`, 일반 WRITE_ENABLED0/WRITE_SCOPEdisabled, prototype1, searchBackendwordpress만 설정합니다. 원본 Next의 runtime Env/DB/S3 secrets는 복사하지 않습니다. 이 설정은 native actor/run/TTL/rescue 권한 검사를 대체하지 않습니다.

## 실패와 정리

전체 준비 budget300초, 정리60초, API callback timeout 최대30초입니다. callback은 실제 timeout/byte bound와 retry 금지를 지켜야 합니다. 동기 callback을 helper가 강제 선점할 수 없으므로 사전·사후 monotonic 검사는 cooperative 경계입니다.

모호한 POST를 재시도하지 않습니다. 고정 이름을 GET으로 재조회하고 고유 attempt label과 전체 profile이 일치하는 해당 Next만 정리합니다. 다른 profile, 외부 네트워크 구성원, 잘못된 Env/마운트/label/image는 정리를 차단합니다. 모호한 DELETE는 자동 재시도하지 않고 이후 Root의 명시적 cleanup에서 fresh absence를 확인합니다. 정리는 native가 중단되었더라도 그 실제 소유 profile을 검사하며 Next만 제거합니다. native/network/COPY/원본 볼륨을 삭제하지 않습니다.

오류는 고정 reason과 cleanup 상태만 반환하며 원문 API 오류·환경·salt·쿠키·비밀번호를 출력하지 않습니다. `safe_summary()`/repr에 private source data가 없습니다. Root 순서는 client 제거 → Next → native/network → COPY입니다.

## 오프라인 검증

```sh
python3 -m unittest tests.test_next_cms_private_next_runtime tests.test_next_cms_private_native_runtime
```

실제 issuer COPY→native→Next 합성 API 연결, forged/다른 context/expired 핸들, source/image/private defaults, COPY drift, profile/env/label/mount 변경, 외부 network member, 이름 충돌, 모호한 create/delete, timeout 및 늦은 expiry를 검증합니다. 시험은 Docker daemon/Stage/DB/S3/HTTP 호출 및 실제 계정 작성 없이 synthetic ports와 임시 Git fixture만 사용합니다. 실제 private Next 및 signed actor draft acceptance는 Root의 후속 실행입니다.

## CP438 실제 Docker inspect 호환성

Root의 실제 읽기에서 `Healthcheck.Test`를 `NONE`으로 요청해도 Docker는 image의 `Interval=15000000000`, `Timeout=5000000000`, `StartPeriod=15000000000`, `Retries=3`을 최종 config에 병합했다. 이전 helper는 요청의 Test-only 객체와 비교해 아직 시작되지 않은 정확한 소유 Next를 거절했다.

이제 원본 immutable image의 Healthcheck도 현재 `apps/cms/Dockerfile`에 선언된 정확한 CMD-SHELL 명령 및 위 네 숫자로 검증한다. 추가 키·누락·다른 명령·시간·재시도 값은 허용하지 않는다. 검증한 image Healthcheck를 생성 전/시작 전/시작 후 fresh image 비교에 포함하고, 발급된 private state에는 해당 timing 값과 `Test:['NONE']`을 합친 최종 예상 config를 보관한다. container inspect는 이 전체 객체와 정확히 일치해야 한다. 실제 healthcheck 실행이나 compiled commit 증명이 추가된 것은 아니다.

같은 Docker 응답에서 빈 `HostConfig.Mounts`는 아예 생략되어 있었다(CP439 추가 관측). 누락·명시 null·빈 배열만 빈 설정으로 허용한다. nonempty 배열·객체·bool·문자열은 거절한다. 별도의 실제 top-level `Mounts` 목록은 기존대로 빈 목록 또는 고정된 두 tmpfs만 허용하며 bind/volume/device 권한은 늘리지 않는다. `RestartPolicy.MaximumRetryCount=0`의 기존 제한과 created endpoint의 빈 ID 경계도 그대로 유지한다.

faithful synthetic Docker 모델은 image timing 상속, omitted HostConfig.Mounts, Docker의 restart retry 기본값을 실제로 반환한다. 이 모델의 기존 거절 RED와 수정 GREEN, 이미지 Healthcheck 변경/변조, null·빈 배열, 잘못된 mount, 늦은 image 변경 뒤 owned cleanup을 검사했다. 실제 잔여 리소스 삭제 및 Stage 재실행은 Root가 수행하며 이 테스트는 Docker API·컨테이너·DB에 접근하지 않는다.
