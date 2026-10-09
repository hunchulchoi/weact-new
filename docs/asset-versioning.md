# CP31 · 배포 후 이전 색상이 남는 자산 캐시

사용자가 실제 `https://weact-new.devfor.link/`에서 버건디 화면을 보고했다.
조사 시 Portainer의 main 배포 해시는 `cada262`였고 컨테이너는 healthy였다.
공개 CSS도 녹색 HEAD의 SHA256과 일치했다. 그러나 Cloudflare 응답이 동일한 CSS
주소에 `Cache-Control: max-age=14400`을 제공했다. 사용자의 브라우저 저장소를 직접
검사하지는 않았지만 이전 파일이 남을 수 있는 고정 주소를 수정했다.

## 계약

- `asset-versions.php`는 필수 `style.css`, `assets/site.js`의 내용 SHA256을 계산한다.
- 템플릿은 CSS·JS URL에 각각 `?v=<sha256>`을 붙인다. 같은 내용은 같은 주소를,
  다른 내용은 파일 수정 시각이 같아도 새 주소를 사용한다.
- index는 현재 버전 배열을 공개 render config에 포함한다. 기존 HtmlCache의
  projection 해시에 함께 반영되어 CSS/JS만 바뀌어도 이전 HTML이 재사용되지 않는다.
- 직접 템플릿 렌더링에도 같은 계산을 사용한다. 필수 자산 누락은 명시적으로 실패한다.
- CDN 전체 캐시 삭제나 사용자 DB/S3 변경 없이 새 자산 주소로 갱신한다.

## TDD

버전 helper 누락 및 기존 미버전 URL의 RED를 먼저 확인했다. PHP 계약은 CSS/JS
digest, 반복 계산 안정성, 동일 mtime의 내용 변경, 개별 자산 변경, 새 render URL,
HTML cache key 갱신, 필수 파일 누락을 검사한다. 브라우저는 로컬 HTTP 응답의 실제
바이트 SHA256과 URL 버전까지 비교한다.

최종 관련 회귀 20 tests GREEN(39.493s): 새 계약 1, 브랜드 5, 도메인 10,
HTML cache 계약 1, 공개 접근성 3. 홈·입양 목록·상세를 375/768/1440에서 확인했다.
읽기 전용 서브 에이전트 검토에서 추가 결함 없음. 전체 회귀 실행을 의미하지 않는다.
기록: ignored `artifacts/assets-cp31-{red,green,final}.txt`.

배포 검증에서는 실제 공개 HTML의 버전 URL, 해당 CSS/JS 응답 digest와 녹색 computed
style, Portainer의 최종 main 해시를 함께 확인한다. 실행 결과는 Plane에 기록한다.
