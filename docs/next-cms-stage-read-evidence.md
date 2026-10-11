# CP368 — Stage clone 준비를 위한 GET 읽기 증거

이 모듈은 CP362의 차단된 fixture 계획을 실행하지 않는다. 실제 Portainer/Docker **GET만** 사용하여 Stage 360의 코드·환경·기동 구성을 관찰한다. 컨테이너 exec/start/create, DB·객체 변경, fixture 생성, 기존 서비스·환경 변경은 없다.

## 고정된 정본과 경계

- Stack 38 / endpoint 3 / `weact-new`만 조회한다.
- 배포 커밋은 `71dbd8fe422d1e613bd7a2ab8a46db1bdeb8832d`로 고정한다. 현재 HEAD나 작업 트리를 증거로 쓰지 않는다.
- `qualified_git_manifest()`는 고정 커밋의 `git ls-tree`/`git cat-file` 원문만 읽는다. Git의 symlink·submodule은 거절한다.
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

- 실제 CLI는 외부 evidence JSON이나 `verified:true`를 받지 않는다. `collect_read_evidence(trusted_get, qualified_manifest)`의 의존성 주입은 신뢰된 내부 호출/순수 테스트용이다.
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
