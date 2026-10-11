# CP391 — private native CMS runtime 준비 primitive

이 모듈은 Root가 승인한 immutable Git context와 완료된 COPY를 받아 전용 native PHP server를 준비하는 **DI 제품 코드**다. 기본 Docker/Portainer client, CLI, 자격증명 조회, 자동 실행, WordPress HTTP probe, fixture provisioning은 없다. 이 체크포인트의 증거는 disposable Git 객체와 synthetic Docker callback이며 실제 Stage/DB/S3 작업은 수행하지 않았다.

## API와 발급 경계

```python
context = runtime.copy.e.qualified_git_context(repository, qualified_sha)
owned_copy = runtime.copy.prepare_copy(
    run, trusted_api, repository, qualified_context=context)
native = runtime.start_native(
    owned_copy, trusted_api, qualified_context=context,
    network_subnet=reviewed_unused_private_subnet)  # 생략하면 Docker 기본 IPAM
safe = native.safe_summary()
runtime.cleanup_native(native, trusted_api)
# Root는 probe를 먼저 정리한 뒤 native를 정리하고, 마지막에 COPY를 정리한다.
runtime.copy.cleanup_copy(owned_copy, trusted_api)
```

`runtime.copy`는 기존 `next-cms-stage-owned-copy.py`의 전용 module instance다. 그 module의 실제 `prepare_copy` 완료 결과만 private WeakKeyDictionary에 등록한다. 동일 class 수동 constructor·복제 handle·다른 module instance·`verified:true` JSON은 허용하지 않는다. 등록된 handle의 필드가 바뀌거나 완료 상태가 사라지면 거절한다. context도 동일 dependency가 Git 객체로 발급한 sealed exact class여야 하며 COPY commit과 같아야 한다. trusted Python 내부 코드 경계이며 hostile Python 실행을 격리하는 sandbox는 아니다. 기존 COPY 파일은 수정하지 않았다.

trusted API의 계약은 기존 COPY와 같다:

```python
request(method, fixed_path, body=None, *, limit, timeout) -> (status, bytes)
```

전체 준비 예산은 300초, 독립 정리 예산은 60초, 각 API는 최대 30초다. callback은 실제 I/O timeout·응답 cap/close·endpoint 3·retry 금지를 구현해야 한다. 동기 Python callback이 timeout을 무시하고 영원히 block하는 경우, 호출 후 monotonic 검사만으로 이를 중단할 수는 없다. 개발 모듈은 자격증명 header를 받아 전달하는 별도 API를 만들지 않는다. trusted adapter만 자신의 RAM credentials로 고정 Portainer 경로를 호출한다.

## COPY와 코드 확인

- 발급 COPY의 정확한 volume/container profile, stopped `exited`/ExitCode 0, TTL을 확인한다. original source container ID는 새 native ID로 허용하지 않는다.
- 현재 source configured/actual commit과 세 service profile/closed Env를 기존 `read_snapshot`으로 다시 읽는다. 현재 코드·config template/env 참조 증거는 `collect_read_evidence`로 다시 비교한다. COPY source IDs와 현재 IDs도 일치해야 한다.
- 현재 immutable image inspect의 Env/허용 compose label은 COPY가 실제 검증한 image와 같아야 한다. 태그를 새 native 생성에 사용하지 않는다.
- 복사 core/theme는 context Git 원문, Relevanssi는 현재 source 원문, copied wp-config는 현재 source config 원문과 비교한다.
- context에 정확한 `scripts/fixtures/next-cms-private-bootstrap.php`와 CP390 `next-cms-private-http-router.php`가 있어야 한다. router는 같은 image의 `/workspace/scripts/fixtures/next-cms-private-http-router.php` archive 원문과 일치해야 한다. 파일이 없는 기존 context에 임의 worktree 파일을 섞지 않는다.
- 완료 COPY container의 `/target/wp-content`에만 PUT archive한다. 파일은 `mu-plugins/next-cms-private-bootstrap.php` 하나, mode 0644, regular file이며 symlink가 없다. 해당 파일의 원문과 readback mode를 다시 확인하고 copied core/config가 그대로인지 비교한다. archive를 host에 extract하지 않는다.

MU 설치는 COPY의 **소유 volume 변경**이다. 실패 후 이 volume을 원상복원했다고 주장하지 않으며 Root가 기존 `cleanup_copy`로 마지막에 제거한다. 원본 volume에 PUT하지 않는다.

## 생성 profile와 환경

고정 이름은 `weact-cms-fixture-{run}-native`, network는 뒤에 `-net`을 붙인다. 기존 이름이 있으면 입양·재시도·삭제하지 않는다. 새 network는 local bridge/IPv6 off/internal false/attachable false이며 외부 DB로 나가는 연결을 위해 egress가 가능하다. traefik/sablier false와 run/commit/expiry/고유 native attempt label로 현재 시도 자원을 구분한다.

`network_subnet`은 Root가 fresh network inventory에서 선택한 canonical RFC1918 IPv4 `/29`만 받는 optional trusted 입력이다. host bits, public/loopback/link-local/IPv6, 다른 prefix 길이는 첫 API 호출 전에 거절한다. 지정하면 `IPAM.Driver=default`와 정확한 Subnet만 생성 요청에 넣으며 inspect에서 같은 Subnet, 자동 Gateway `.1` 또는 미설정, 추가 IP range/auxiliary address 없음까지 확인한다. 이 모듈은 host route나 기존 subnet과의 비중복을 증명하지 않는다. Docker 생성 오류는 재시도 없이 거절한다. 생략 시 기존 Docker 기본 IPAM 동작을 유지한다.

native는 COPY가 검증한 image SHA를 사용한다:

- `User=www-data`, `Entrypoint=[php]`, 고정 `-d display_errors=0 -S 0.0.0.0:18082 -t /var/www/html <baked router>`;
- root filesystem RO, CapDrop ALL/CapAdd 없음, no-new-privileges, restart no, 자동삭제 없음;
- 발급 own volume만 `/var/www/html` RO/NoCopy mount. image의 HTML volume 선언을 이 RO mount로 가린다. 원본 volume·bind·host devices·공개 ports·추가 network·host namespaces는 허용하지 않는다. `/tmp`만 bounded tmpfs RW;
- image의 공유 compose project/service label은 명시 private project와 `private-native`로 덮어쓴다. version은 COPY가 검증한 bounded image 값 또는 고정 `private-fixture`다. Stage 공유 project에 orphan으로 합류하지 않는다.

Env는 fresh source WordPress Env를 private RAM에서 복사하며 DB 이름/user/password·salts·`WORDPRESS_CONFIG_EXTRA`·storage 설정은 원문 그대로 유지한다. 다음만 고정 override한다:

- DB host `stage.devfor.link:3306`;
- private fixture 1, private origin `http://127.0.0.1:18082`, private run은 COPY run;
- demo/worker/search HTTP serve 0;
- native bridge 1, global WRITE_SCOPE `disabled`, draft pilot allow 1와 같은 run.

평가되는 `WORDPRESS_CONFIG_EXTRA`는 단순히 nonempty라는 이유로 허용하지 않는다. 검토된 `compose.deploy.yaml` anchor의 exact PHP 원문(`$$`가 runtime에서 `$`가 된 형태: forwarded-proto 검사, WP_URL의 HOME/SITEURL, staging, DISALLOW_FILE_EDIT, FS_METHOD) 또는 고정 Stage HTTPS HOME/SITEURL와 staging의 세 literal define만 허용한다. 원문 bytes를 유지하며 `WP_URL=https://weact-new.devfor.link`도 필수다. 임의 PHP·추가/중복 define·다른 origin·`WORDPRESS_CONFIG_EXTRA_FILE`은 거절한다. source의 알 수 없는 `WEACT_NEXT_CMS_WRITE_PILOT*` 키도 덮어쓰거나 신뢰하지 않고 거절한다. 기존 snapshot reader는 source WordPress/Next의 draft pilot이 닫혀 있는지도 확인하며 private native에만 위 override를 적용한다.

임의 override dictionary나 caller JSON proof는 받지 않는다. router의 pre-core PHP constants와 clone-only MU SQL fence가 실제로 작동하는지는 Root의 후속 HTTP 검증 대상이다. 이 모듈은 service/public 환경이나 shared account 정책을 수정하지 않는다. storage 설정을 보존하는 것은 S3 접근 성공이나 zero-write 증명이 아니다.

생성된 container의 image/name/ID/command/user/Env/labels/RO mounts/network/security profile을 **첫 start 전에** inspect로 다시 비교한다. source와 MU도 다시 확인하고 TTL이 끝났으면 시작하지 않는다. start 이후 running profile을 확인할 뿐 WordPress 요청은 하지 않는다.

## 실패와 정리

network/container 생성과 start POST는 각각 한 번이다. 모호한 POST는 재시도하지 않으며 같은 고유 attempt labels·전체 profile로 현재 시도 자원을 재조회할 수 있을 때만 정리한다. 다른 자원이면 `cleanup:blocked`다. 오류는 고정 reason과 정리 상태뿐이며 remote error/body/Env/password/config 원문은 전달하지 않는다.

정리도 발급 `OwnedNativeRuntime`만 받는다. network와 native profile을 삭제 전에 모두 검사한다. network에 native 외 member가 있으면 native 삭제도 거절한다. Root의 client probe는 먼저 제거해야 한다. native 삭제 후 현재 name 404와 network의 빈 membership을 다시 읽고 network를 삭제한 뒤 404를 확인한다. ambiguous DELETE 후 다음 **명시** cleanup은 fresh absence로 판단하며 이미 사라진 container DELETE를 반복하지 않는다. COPY container/volume, original IDs 및 원본 volume은 삭제하지 않는다. 소유권 변경이나 API 실패는 정리 성공으로 포장하지 않는다.

## 증거의 범위

`safe_summary`는 run/qualified commit/`nativeStarted`만 포함하고 `nativeStartupReadOnly:false`, `acceptanceCompleted:false`를 유지한다. 고객 DB 보존이나 DB/S3 write 수에 대한 숫자·성공 claim은 없다. 현재 증거로 bootstrap SQL fence, 실제 draft save/reopen/private preview, 고객 보존, 실제 network/Portainer 직렬화를 수용 완료로 승격하지 않는다. Root가 별도 issued handle을 받아 실제 private HTTP와 cleanup/conservation을 검증한다.

전용 synthetic 테스트는 missing-module RED에서 시작했고 실제 COPY primitive와 issued Git context를 사용한다. 성공 profile/원문 MU/mode, private compose label, forged/cross-module handle/context, expiry, source/COPY drift와 시작 직전 재검사, 기존 이름, RO mount/Env/image/label 변경, readback 실패, 모호한 create/delete, callback deadline, unknown create-response field, foreign network member, PHP 환경 allowlist, private subnet/IPAM drift를 검증한다. 기존 read-evidence/COPY 테스트는 별도로 회귀한다.

## CP397 — 실제 Portainer network 생성 응답 호환성

Root의 실제 run `5a5c3ee8-2534-4b10-a880-58d044712fc4`는 소유 COPY/MU/network까지
준비됐지만 201 network create 응답의 부가 메타데이터 때문에 `apiFailed`로 거절됐다.
Native application은 시작하지 않았고 network/COPY container/volume은 정리했다.
독립적인 fresh404 조회는 Root 별도 증거이며 이 합성 테스트 결과에 포함하지 않는다.

Network 응답은 기존 `{Id, Warning}` 또는 추가 `Portainer` 하나만 허용한다.
Warning은 빈 문자열이어야 하며 Portainer는 container create와 동일하게
`{ResourceControl: null | object}` 형식만 받아들인다. 응답 바이트 제한은 기존
Requests 계약이 적용한다. ResourceControl은 버리고 실제 발급 ID·labels·전체
network/Native profile을 다시 읽어 확인하므로 이 값이 소유권을 부여하지 않는다.
알 수 없는 top-level/metadata key, 잘못된 Id/Warning/metadata 값은 계속 거절한다.

새 합성 3개 test methods(정상 metadata2 subcases 포함)는 정상 응답 RED2를 재현한 뒤
GREEN으로 확인한다. Metadata가 있어도 foreign label은 정리를 차단하고, malformed
metadata는 exact owned network만 정리하며 Native create/start는 실행하지 않는다.
로그: `artifacts/next-cms-cp397-network-envelope-{red,green}.log`. 실제 재시도 결과는
Root qualification 보고로 구분한다.

## CP398 — Docker의 시작 전 network ID

실제 후속 run `86798474-488f-4dc1-8a0d-cced50edfa56`는 network와 Native 생성 뒤
첫 start 전에 `ownershipRejected`로 멈췄다. Docker inspect는 `created`/Running=false
컨테이너의 고정 network 이름을 유지하지만 NetworkID/EndpointID가 빈 문자열이었다.
이 형식 때문에 기존 cleanup도 거절했으며 Root가 독립적인 원문/설정/소유권 검증 후
남은 자원을 회수해야 한다. 당시 애플리케이션·계정·HTTP는 실행되지 않았다.

이제 exact owned NetworkMode/name, `created`, Running=false, 빈 NetworkID 및
EndpointID일 때만 추가 fresh network ownership/profile 조회 후 시작 전 profile로
허용한다. Running 또는 다른 상태, 외부 EndpointID, 다른 network ID는 계속 거절한다.
실제 network membership과 image/Env/RO mount/labels/COPY/source/TTL 검사는 유지한다.
신규4 tests는 genuine RED1을 재현했고 running/foreign endpoint 정리 거절을 검증한다.
`artifacts/next-cms-cp398-created-network-{red,green}.log`에 기록한다.

## CP402 — 소유 Native의 제한된 진단 활성화

비공개 Native의 고정 환경에 `WEACT_NEXT_CMS_PRIVATE_DIAGNOSTICS=1`을 추가한다.
원본 Stage 서비스 환경은 변경하지 않는다. CP399 router가 전체 private 컨텍스트를
검증한 경우에만 고정 stage/reason enum을 응답하며 SQL·오류·고객 데이터 원문은
출력하지 않는다. 소유권·SQL 허용 범위·파일럿 권한을 추가하는 설정은 아니다.
새 환경 계약 테스트의 RED 후 관련 runtime/COPY 회귀를 확인한다.
