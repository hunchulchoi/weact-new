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

## CP30 · 원래 홈페이지의 녹색 톤앤매너

사용자의 최신 요청에 따라 CP25의 버건디 팔레트를 공식 홈페이지 녹색 계열로 교체했다.
공식 [layout.css](https://weactkorea.org/default/inc/layout.css)와
[common.css](https://weactkorea.org/default/inc/common.css)의 primary/본문/링크/메뉴 색상은
`#086872`이며, [main.css](https://weactkorea.org/default/inc/main.css)의 진한 포인트는
`#005b69`다. 로고의 녹색 `#146d63`를 포커스 색상으로 사용한다.

공식 primary와 hover 색상을 유지하면서 흰 배경 `#fdfdfd`, 옅은 녹색 surface
`#f1f6f4`, 상태·이미지 배경 `#e5f1ee`를 조합했다. 제목·링크·후원 버튼·활성 탭·필터·
상태·사진 fallback·영상 배경·hero overlay·하단 CTA·브라우저 theme-color를 통일했다.
원본 로고와 ICO 바이트, 수집 자료, stage DB/S3는 수정하지 않았다.

TDD RED: 기존 버건디 구현에서 새 색상 계약 2 failures(5 tests, 2.978s).
첫 GREEN: 브랜드 5 + 도메인 10 tests(20.402s), 공개 접근성 3 tests(375/768/1440).
브라우저는 375/768/1440에서 홈과 입양 목록 색상·가로 넘침·원본 자산을 검사한다.
모바일·데스크톱 스크린샷을 확인했다. 이번 변경의 집중 회귀는 총 18 tests이며 전체
회귀 실행을 의미하지 않는다. ignored 결과: `artifacts/brand-cp30-{red,green,a11y}.txt`.

읽기 전용 서브 에이전트 검토에서 녹색 CTA 배경과 녹색 포커스 링의 대비 부족,
입력 테두리 대비 부족을 발견했다. 실제 키보드 focus-visible 검사 RED를 확인한 뒤
CTA 포커스를 흰색으로, 입력·outline 버튼 테두리를 공식 primary로 보강했다.
최종 재검토에서 추가 결함 없음. 최종 통합 18 tests GREEN(38.574s):
`artifacts/brand-cp30-final.txt`. 원본 로고/ICO SHA256과 화면 검사는 계속 포함한다.
