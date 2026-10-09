# CP29 · 공식 원본 로고와 파비콘

사용자 요청에 따라 CP25의 텍스트 로고와 임시 W 아이콘을 공식 원본으로 교체했다.
버건디·아이보리 UI에 원본 컬러 로고를 그대로 표시한다.

- 로고: https://weactkorea.org/base/img/logo_c.svg
- 파비콘: https://weactkorea.org/base/img/logo_favicon_32x32.ico
- 확인 페이지: https://weactkorea.org/default/
- 공식 `/default/inc/layout.css`의 `header .logo_color`와 푸터 이미지가 같은 컬러
  SVG를 참조한다. HTML의 `link[rel="shortcut icon"]`에서 ICO를 확인했다.
- 다운로드 바이트를 수정하지 않고 테마 assets에 보관했다. `brand-sources.json`에
  원본 URL, 확인 시각, SHA256과 변환 없음 정보를 기록했다. 외부 이미지 요청이 없다.
- 헤더·푸터는 동일한 로고를 사용하며 홈 링크의 접근성 이름은 `WEACT 홈`이다.
  원본 비율을 유지하고 모바일 크기를 조정했다. 임시 아이콘 파일과 장식 점은 제거했다.
- 기존 아이콘과 다른 파일명으로 연결하여 기존 `/favicon.svg` 캐시와 분리했다.

## TDD와 검증

새 원본 자산·템플릿·브라우저 계약이 기존 구현에서 실패하는 것을 먼저 확인했다
(5 tests: 2 failures / 1 error). 적용 후 브랜드 5 + 도메인 10 tests가 통과했다
(8.547s). 홈·입양 목록·상세의 접근성 3 tests도 375/768/1440에서 통과했다
(15.182s). 375/1440 스크린샷을 확인했고 읽기 전용 서브 에이전트 검토에서 결함이 없었다.

브라우저는 로고·아이콘 HTTP 200, 원본 SHA256, 로고 비율·이름, 가로 넘침 없음과
기존 버건디 색상을 확인한다. 결과는 ignored `artifacts/brand-cp29-{red,green,a11y}.txt`와
`artifacts/brand-{375,1440}.png`에 있다. CP29에서는 관련 18 tests를 실행했다.
CP28의 233 전체 회귀는 이 변경 이전 실행이다. 이번 작업은 stage DB/S3를 수정하지 않는다.
