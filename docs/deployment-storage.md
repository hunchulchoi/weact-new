# CP32 · 배포 목록 API의 저장소 설정 불일치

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
