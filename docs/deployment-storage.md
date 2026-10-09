# CP32 · 배포 목록 API의 저장소 설정 불일치

**정정: 아래 CP32의 외부 주소 전환은 CP33에서 철회했다. stage 서버 내부에서는
`http://minio:9000`이 맞다. 현재 적용 계약은 CP33과 CP34 절을 따른다.**

실제 사이트의 pretty REST와 `?rest_route=` 목록 요청 모두 HTTP500 `weact_failure`였다.
실행 중인 WordPress에서 Repository를 직접 호출해
`Storage requires HTTPS or explicit stage configuration` 예외를 확인했다.
목록 projection은 gallery 생성 전에 Storage를 생성하므로 잘못된 endpoint가 목록도 막았다.

배포 파일의 기본값과 Portainer에 명시적으로 저장된 `S3_ENDPOINT`가 모두
`http://minio:9000`이었다. 앱은 staging 환경, `weact-new` scope, `weact-new/` prefix,
명시적 HTTP 허용이 있는 `stage.devfor.link`에만 HTTP를 허용한다.

## 수정과 검증

- compose 기본값을 `http://stage.devfor.link:9000`으로 맞췄다.
- 서버에 저장된 endpoint도 같은 값으로 수정해야 한다. 명시적인 환경값은 compose
  기본값보다 우선한다. 나머지 환경값과 Git/autoupdate 설정은 보존한다.
- Storage의 HTTP 허용 경계는 유지한다. `minio`와 `localhost` 거절 회귀를 보강했다.
- 실제 컨테이너에서 stage DNS·9000 연결이 성공했다. 해당 PHP 프로세스에만 올바른
  endpoint를 지정하면 기존 입양 대기 total43/items4/gallery8이 반환됐다.
- 같은 조건에서 실제 사진 39,224 bytes를 읽고 저장된 SHA256과 일치함을 확인했다.
  데이터 재수집이나 DB/S3 변경은 하지 않는다.

TDD: compose 계약 RED(3 tests 중 기본 endpoint 1 failure)를 확인한 뒤 수정했다.
최종 집중 23 tests GREEN(41.487s): 배포 계약3, 브랜드5, 도메인10, 자산버전1,
HTML cache1, 공개 접근성3. 읽기 전용 서브 에이전트 검토에서 추가 결함 없음.
전체 회귀 실행을 의미하지 않는다. ignored 결과: `artifacts/data-cp32-{red,final}.txt`.

배포 완료는 실제 공개 목록 200, 탭별 데이터 수, 사진 200/유효 WebP, 홈 카드 표시와
상세 화면으로 검증하고 Plane에 결과를 기록한다.

## CP33 · stage Docker 내부 MinIO 경로 지원

사용자가 stage 서버에서는 `minio:9000`을 사용한다고 확인했다. CP32에서 저장소의
외부 접속 주소를 배포 환경에 적용한 판단이 잘못됐다. 실제 결함은 Storage가 기존
stage 내부 서비스 주소를 지원하지 못한 것이었다.

- 배포 기본값과 Portainer `S3_ENDPOINT`를 `http://minio:9000`으로 복원한다.
- 배포 compose에만 `WEACT_ALLOW_STAGE_INTERNAL_S3=1`을 지정한다.
- 내부 HTTP는 staging 환경 + 이 명시적 opt-in + 정확한 host `minio`/port `9000`
  + `WEACT_ALLOW_STAGE_HTTP=1` + `weact-new` scope + `weact-new/` prefix에서만 허용한다.
- 로컬 compose는 바꾸지 않는다. 로컬 개발은 외부 `stage.devfor.link`에 연결하며
  로컬 MinIO/DB를 새로 실행하지 않는다. 기존 stage Docker MinIO를 사용한다.

TDD RED 4 tests 중 2 failures 후 구현. 최종 집중 24 tests GREEN(41.075s): 배포3,
브랜드5, 도메인10, 자산버전1, HTML cache1, storage retry1, 공개 접근성3.
내부 서비스의 정상 GET URL/prefix뿐 아니라 잘못된 host/port, production/development,
내부·HTTP opt-in 누락, 다른 scope/prefix 거절을 검사했다.
ignored 기록: `artifacts/data-cp33-{red,final}.txt`. 전체 회귀 실행을 의미하지 않는다.
실제 배포 endpoint와 목록·사진·홈·상세의 최종 검증은 Plane에 기록한다.

## CP34 · Portainer Environment에서 endpoint 필수 지정

사용자 제안에 따라 배포 접속 주소는 Portainer 스택 Environment에서 관리한다.
현재 스택의 `S3_ENDPOINT=http://minio:9000`은 유지하고, compose의 기본값을 없애
`${S3_ENDPOINT:?set in stack env}`로 변경했다. 값이 없거나 비어 있으면 compose
구성 단계에서 실패한다. 기존 scope/prefix 및 내부 HTTP 허용 조건은 CP33과 같다.

TDD: 필수값 누락 검사 RED(4 tests 중 1 failure)를 확인한 뒤 구현했다.
최종 집중 25 tests GREEN(43.856s): 배포4, 브랜드5, 도메인10, 자산버전1,
HTML cache1, storage retry1, 공개 접근성3. 읽기 전용 서브 에이전트 검토에서
추가 결함 없음. 전체 회귀 실행을 의미하지 않는다.
ignored 결과: `artifacts/data-cp34-{red,final}.txt`.

CP33 실제 배포(v0.1.5)의 내부 endpoint/opt-in과 컨테이너 healthy를 확인했다.
실제 HTTPS 목록은 available43/preparing29/adopted77/honorary6, 총155마리였다.
query REST도 4개를 반환했고 실제 사진 39,224 bytes의 WebP와 SHA256이 일치했다.
375px/1440px 공개 브라우저에서 홈 4마리의 이름과 사진, 가영 상세 사진,
입양 목록 24개 카드와 총43 표시, 가로 overflow 없음을 확인했다.
데이터 재수집이나 DB/S3 변경 없이 복구됐다.
증거: `artifacts/data-cp33-live-verification.json`, `artifacts/data-cp33-browser.json`,
`artifacts/data-cp33-home-{375,1440}.png`.

CP34 배포 후 endpoint/healthy 및 공개 데이터가 유지되는지 다시 확인하고 Plane에
커밋·태그와 검증 결과를 기록한다.
