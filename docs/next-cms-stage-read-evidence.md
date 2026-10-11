# CP368 / CP384 — Stage clone 준비를 위한 GET 읽기 증거

이 모듈은 CP362의 차단된 fixture 계획을 실행하지 않는다. 실제 Portainer/Docker **GET만** 사용하여 Root가 고정 SHA로 선택한 Stage 코드·환경·기동 구성을 관찰한다. 기본값은 Stage 360이다. 컨테이너 exec/start/create, DB·객체 변경, fixture 생성, 기존 서비스·환경 변경은 없다.

## 고정된 정본과 경계

- Stack 38 / endpoint 3 / `weact-new`만 조회한다.
- 기본 배포 커밋은 `71dbd8fe422d1e613bd7a2ab8a46db1bdeb8832d`다. CP384부터 Root가 qualified immutable commit의 canonical lowercase40 SHA를 명시할 수 있다. HEAD/태그/uppercase/nonexistent SHA는 거절하며 현재 HEAD나 작업 트리를 증거로 쓰지 않는다.
- `qualified_git_context(repository, commit=QUALIFIED_COMMIT)`는 해당 Git commit object와 정확한 tree/blob manifest로 immutable `QualifiedGitContext`를 발급한다. Git의 symlink·submodule은 거절한다. 기존 `qualified_git_manifest()`는 같은 blob을 돌려주는 호환 API다.
- 시작/끝 모두 stack configured hash와 **actual deployment hash**, 현재 세 컨테이너의 ID/image ID/closed process environment/기동 명령/전체 설정·mount·network 구성을 검사한다. 교체·변경이 있으면 결과를 반환하지 않는다. 자동 재시도는 없다.
- `sourceStable`은 이 조회 전후 **컨테이너 및 배포 구성** 일치다. 파일시스템 전역 잠금이나 DB 정본 CAS 증명이 아니다. 이후 변경까지 보증하지 않는다.

## 실제 비교하는 파일

Docker container archive GET으로 아래 원문을 메모리에 읽는다. 추출·실행하지 않는다.

| Stage 위치 | 비교하는 고정 Git 정본 |
| --- | --- |
| baked `/opt/weact/plugins/weact-core` 및 live `/var/www/html/wp-content/plugins/weact-core` | `wp-content/plugins/weact-core` 전체 tracked 파일 |
| baked `/opt/weact/themes/weact` 및 live `/var/www/html/wp-content/themes/weact` | `wp-content/themes/weact` 전체 tracked 파일 |
| `/workspace/scripts/fixtures` | `scripts/fixtures` 전체 tracked 파일 |
| `/usr/local/bin/weact-entrypoint.sh` | `docker/wordpress/entrypoint.sh` |
| nginx `/etc/nginx/conf.d/default.conf` | `docker/nginx/default.conf`에 Dockerfile의 정해진 upstream 치환 적용 |
| `/usr/local/etc/php/conf.d/weact-uploads.ini` | `docker/php/uploads.ini` |

기대 파일 누락·추가·바이트 차이는 `qualifiedCodeMatches:false`로 기록한다. nginx 치환은 `wordpress:9000`을 `weact-new-php:9000`으로 바꾸는 기존 Dockerfile 동작만이다. 존재하지 않는 image revision이나 빌드 증명은 만들지 않는다.

## 설정의 제한적인 읽기 증명

실제 wp-config와 **동일 컨테이너에서 관찰한** `wp-config-docker.php` 템플릿을 읽는다. 여덟 salt fallback의 정상 PHP 단일 인용 문자열만 제외하고 나머지 원문이 동일한지 확인한다. DB/table-prefix `getenv_docker` 호출 및 공식 템플릿의 직접 eval 또는 `configExtra` 할당/eval 형태를 정적으로 검사한다.

이 결과는 관찰한 두 파일의 일치와 정적 환경 참조를 뜻한다. 템플릿의 공급망·실행 결과·clone에서의 실제 환경값 평가·cron 차단 증명이 아니다. **wp-config, template, Env, salts 원문 및 이들의 해시를 stdout/artifact에 기록하지 않는다.** 안전한 boolean과 정해진 실패 식별자만 출력한다. 자격증명은 `infra-env portainer`를 통해 프로세스 메모리/환경에서만 받는다.

## 입력·아카이브·전송 제한

- 실제 CLI는 외부 evidence JSON이나 `verified:true`를 받지 않는다. `collect_read_evidence(trusted_get, issued_context)`의 의존성 주입은 신뢰된 내부 호출/순수 테스트용이다. 기존 dict manifest 인자는 CP360 default 호환 seam이며 새로운 commit binding은 발급된 context로만 전달한다.
- API path는 고정 stack/세 container inspect/승인된 archive path만 허용한다. GET 외 메서드, exec/logs/임의 파일 path는 지원하지 않는다. TLS 검증을 유지하고 redirect는 거절한다.
- inspect JSON 2 MiB, 파일 2 MiB, 설정 256 KiB, TAR 32 MiB/1,000항목, 전체 응답 128 MiB 제한이다. UTF-8/JSON 중복 키·비정규 정수·float/상수는 거절한다.
- TAR는 비압축 regular file/directory만 읽는다. 절대경로·경로 탈출·중복·symlink/hardlink/device/FIFO·PAX/sparse·대용량 선언·압축·비정상 trailing payload를 거절한다. 실제 디스크 추출은 없다.
- `Accept-Encoding:identity`, 크기 제한, 선언 Content-Length와 실제 길이 일치를 검사한다. 요청별 I/O timeout은 최대 30초, 전체 처리에는 180초 예산을 검사한다. 이미 진행 중인 blocking read는 해당 I/O timeout까지 기다릴 수 있다. 모든 응답은 종료 시 close한다.
- 조회/파싱 오류는 고정 원인만 노출한다. Portainer 응답 원문이나 private exception cause는 출력하지 않는다.

## 실제 관찰과 남은 증거

`artifacts/next-cms-cp368-read-evidence-observed-final.log`의 실제 GET 결과:

- Stage 360 actual hash 및 시작/끝 구성 일치.
- baked/live/fixture/nginx/entrypoint/PHP 설정 **307개 파일 비교 일치**.
- 관찰한 config와 image template은 salts 제외 동일, 정적 환경 참조 존재.
- Next compiled image와 해당 Git 커밋의 일치는 **미증명**.

모든 결과는 항상 `status:blocked`, `executed:false`, `executionAllowed:false`, `acceptanceCompleted:false`, `publishedFixtureAllowed:false`다. CP362는 변경하지 않았다. 남은 작업은 Next 빌드 출처 검증, clone 환경 평가/cron 차단, 복사 후 원문 확인, 읽기 전용 기동, 격리 network 및 loopback probe, 승인된 draft 저장·재열기·private preview와 cleanup census다. 공유 DB의 공개 게시 fixture는 금지한다. GET 계획/증거만으로 Stage signed 저장 수용시험 완료를 주장하지 않는다.

## TDD 증거

- Missing-module 실제 RED: `artifacts/next-cms-cp368-read-evidence-red.log`.
- 공식 template 공백/할당 형태 및 숨겨진 TAR trailer 추가 실제 RED: `artifacts/next-cms-cp368-read-evidence-edge-red.log`.
- 순수 테스트 17 GREEN: `artifacts/next-cms-cp368-read-evidence-green.log`.
- 실제 설정 원문·환경·자격증명은 로그에 없다. 테스트 데이터는 disposable synthetic byte fixture다.

실제 읽기 실행은 skill의 RAM 자격증명 wrapper로만 수행하며 결과 출력은 모듈의 고정 safe summary다. 컨테이너 상태가 변한 실패 관찰을 성공 로그로 덮어쓰지 않는다.


## CP384 — 다음 qualified 배포의 commit binding

Root가 검토한 commit의 고정 SHA를 선택한다. 모듈은 그 검토 자체를 인증하지 않으며,
존재하는 임의 commit에 대해 `qualified:true`나 실행권한을 만들어 내지 않는다.
commit 선택은 trusted Root 호출 코드/CLI에만 있고 HTTP payload·loose JSON evidence에서
받지 않는다. production/customer runtime endpoint는 없다.

```python
context = evidence.qualified_git_context(repository, qualified_sha)
observation = evidence.collect_read_evidence(trusted_get, context)
fresh = evidence.read_snapshot(trusted_get, context=context)
```

- `qualified_sha`: exact lowercase40 SHA. commit type이 아니면 tag object SHA/blob SHA도
  거절한다. `git cat-file` 원문 commit과 blob의 Git SHA-1 framing digest를 재계산한다.
- Git은 `--no-lazy-fetch --no-replace-objects`로 실행한다. 지원하지 않는 Git은 실패하며
  fallback하지 않는다. 현재 로컬 Git2.54에서 옵션 동작을 확인했다. inherited GIT_DIR/
  WORK_TREE/config injection 등 GIT_* 환경을 전달하지 않고 prompt/optional lock도 끈다.
  Git object가 없으면 network fetch/HEAD/tag/currentworktree로 바꾸지 않는다.
- stdout을 pipe에서 한도+1만큼 읽는다. commit/blob2MiB, listing2MiB, file1000개 및
  기존 manifest 전체32MiB를 초과하면 실패한다. Git command 최대10초/전체 manifest
  읽기30초를 검사하고 실패 process는 kill/wait/close한다. stderr를 출력하지 않는다.
- `QualifiedGitContext`는 해당 module의 private issuer가 생성한 exact class만 받는다.
  임의 constructor, duck object/subclass, dict와 `verified:true` JSON은 context가 아니다.
  `.commit`은 수정/삭제 불가, `.manifest`는 private tuple에 보관한 bytes의 fresh dict
  copy이므로 caller가 copy를 수정해도 다음 비교 정본은 바뀌지 않는다. context는
  pickle/JSON proof로 전달하지 않고 같은 module instance의 프로세스 메모리에서만 쓴다.
  이것은 Python API 불변성이고 hostile in-process code에 대한 보안 sandbox는 아니다.
- `read_snapshot(get, *, context=None)`의 기본값은 기존360이다. context를 받으면 GET
  전에 형식을 검사하고 시작/끝 configured/actual deployment hash를 **그 context의
  commit**과 비교한다. safe summary의 qualifiedCommit도 같은 값이다. 다른 Stage hash
  및 조회 중 drift는 실패한다. 코드 바이트 비교·closed gates·private config fences는
  변경하지 않았다.
- CLI에는 optional `--qualified-commit=<canonical-lower40-SHA>`만 추가했다. 지정하지
  않으면360, 잘못된 ref/extra arguments는 Portainer GET client 생성 전에 실패한다.
  CLI의 repository는 기존 script 기준 checkout 경로이며 source SHA를 현재 repo HEAD에서
  추측하지 않는다. caller가 선택한 repository의 해당 immutable object만 읽는다.

**CP384 actual Stage/API 호출0, deploy/owned-copy/DB/S3 변경0**이다. 기존 역사적
CP368 Stage360 관찰 결과를 새 배포 증거로 승격하지 않았다. owned-copy source는 다른
lane의 후속 CP385 연결 대상이며 이 변경에서는 수정하지 않았다.

TDD: 신규 context API missing 실제 RED → 기존17 전부 유지 + 신규9 = **26 tests PASS**.
Disposable synthetic Git repository에서 새 commit object를 만들고 바이트·새Stage hash·
summary binding, before/after drift, immutable copy/constructor/JSON/refs/type/replace/
worktree·Git env redirect·bounded read/expired budget/CLI 동작을 확인했다. 이는 실제
Stage에 commit을 배포하거나 qualified 검토를 완료했다는 뜻이 아니다. 프로젝트 Git
index/commit/push와 실제 network 호출은0이다.

로그: `artifacts/next-cms-cp384-qualified-context-{red,green,related}.log`.
최종 관련 read-evidence/owned-copy/stage-plan 회귀82개 PASS와 Python py_compile을 확인했다.
CP385 후속 owned-copy 작업은 이 관련 결과 이후의 독립 변경이며 Root가 통합 재검증한다.
소유 경로는 이 script, 기존 read-evidence test, 이 문서 **3개뿐**이다.


## CP392 — 원본 서비스의 전용 초안 파일럿 게이트

`read_snapshot`는 원래 `wordpress`, `nginx`, `next-cms` 서비스만 관찰한다. 격리된
private clone의 전용 파일럿 허용 설정을 원본의 닫힌 환경 증거로 혼합하지 않는다.
일반 `WRITE_SCOPE=disabled` / Next `WRITE_ENABLED=0`만으로 전용 draft pilot까지
닫혔다고 판단할 수 없으므로 다음 추가 조건을 시작/끝 스냅샷 모두에서 검사한다.

- 원본 wordpress: `WEACT_NEXT_CMS_DRAFT_PILOT_ALLOW`가 없거나 정확한 문자열 `0`.
- 원본 next-cms: `WEACT_CMS_DRAFT_PILOT_ALLOW`가 없거나 정확한 문자열 `0`.
- 각 서비스의 대응 `DRAFT_PILOT_RUN` 키도 없어야 한다. 빈 문자열 키도 허용하지 않는다.
  Native의 run-only/ALLOW0은 실제로 비활성이지만 collector는 보수적으로 거절한다.
  NextConfig도 ALLOW0+RUN present를 불완전 tuple로 거절한다. 이는 active 권한이 있다고
  주장하는 것이 아니라 `closedProcessEnvironment` 증명을 반환하지 않는 경계다.
- `1`, 빈 allow, `true`, `2`, `01`, whitespace 등의 비정규 값은 고정
  `closedGateMismatch`로 실패한다. 원문 환경값이나 private run을 출력하지 않는다.
- 조회 도중 전용 허용 플래그가 활성화되어도 닫힌 결과를 반환하지 않는다. 직접
  read_snapshot의 원인은 closedGateMismatch이며, collector 최종 프레임은 기존
  drift 오류 규칙대로 sourceChanged를 반환한다. 허용값이
  absent→0처럼 변해 양쪽이 닫힌 상태여도 기존 전체 private Config 비교가 drift를 잡는다.

API signature, context issuer/class, Git manifest 경로, 실제 archive 비교 및 실행 권한은
변경하지 않았다. 모든 정상 수집 결과도 계속 executionAllowed/acceptanceCompleted=false다.
실제 Stage/API/환경/계정/DB/객체 변경은 없다. 테스트는 synthetic GET 응답만 사용한다.

TDD: 원본 collector의 잘못된 closed 관찰을 신규 4 methods의 26 subcases에서 실제 RED로
재현했다(`artifacts/next-cms-cp392-closed-pilot-red.log`). 기존 26 tests를 유지하며
정상 explicit0, Native/Next ALLOW1·비정규값·RUN-only 및 lateactivation을 검증한다.
GREEN과 qualified-context owned-copy 회귀는
`artifacts/next-cms-cp392-closed-pilot-green.log` 및
`artifacts/next-cms-cp392-copy-related.log`에 기록한다.

최종 CP392: **30 focused tests PASS / qualified-context owned-copy·plan 포함91 tests PASS /
AST2 PASS**. baseline RED의 26 실패는 실제 누락이며, 초기 신규 lateactivation 테스트의
오류 원인 기대값2개는 기존 collector의 sourceChanged 규칙에 맞춰 수정했다. 제품의
final-frame 오류 매핑은 변경하지 않았다. 직접 read_snapshot은 late closedGateMismatch를
별도로 검증한다. Source/API/issuer signature와 manifest paths 변경0, 소유3paths 동결.
