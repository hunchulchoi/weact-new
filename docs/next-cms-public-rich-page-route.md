# CP172 공개 안내 페이지 rich SSR 연결

## 실제 변경

기존 시범 `/public/pages/{about|volunteer|donate|stories}`의 source loader를 신규 `loadPublicRichPagePage`로 연결합니다. 이 loader는 CP169 `PublicRichPageSource.detail`의 검증된 exact10 receipt만 받아 `PublicRichPageView`에 전달합니다. 기존 native 텍스트 endpoint, `PublicPageSource`, 텍스트 value 및 `PublicPageView`는 그대로 유지합니다. rich 조회가 없는/지원하지 않는 경우 텍스트 응답으로 자동 fallback하지 않습니다.

`PublicRichPageView({content})`는 서버에서 receipt를 다시 검증하고 제목·요약·알려진 공개일·CP161 `PublicRichBody`를 렌더링합니다. 본문 소제목, 목록, 기본 서식, 인용, 검증된 표와 정확한 plain text 공백/줄바꿈이 React로 표시됩니다. raw HTML 삽입, HTML에서 이미지 권한 추출, 임의 src/href 추가는 없습니다.

## 원래 공개 정책과 현재성

async params의 exact4slug와 빈 decoded query 검증을 source/config보다 먼저 수행합니다. page primitive React `cache`는 renderer 요청 안에서만 metadata/body가 같은 현재 rich receipt를 소비하도록 합니다. 한 source detail은 두 native 전체 wire를 비교하므로 HTTP 단계는 두 조회지만 renderer loader는 한 번입니다. 프로세스 캐시·이전 성공 receipt·fake 정적 페이지를 추가하지 않습니다.

source receipt가 다른 slug이거나 구조/공개 상태/날짜/카운터가 잘못되면 loader가 unavailable로 좁힙니다. 공개일 null은 UI 날짜영역과 관련 시각 metadata를 만들지 않습니다. 수정일이나 생성일로 대체하지 않습니다. 알려진 공개일만 정확한 UTC datetime 속성과 Asia/Seoul 표시를 사용합니다.

기존 제목/요약200 Unicode character SEO, 원문 canonical `https://weact-new.devfor.link/?view={slug}`, 시범 noindex/nofollow 정책을 유지합니다. 본문과 metadata는 동일한 현재 receipt를 소비합니다. 400/404는 notFound, 409는 변경 재조회 안내, 503/미지 오류는 일반 재시도 안내이며 이전 제목·본문·canonical을 남기지 않습니다. 장애 안내가 정상 HTML200일 수 있는 기존 SSR 한계는 유지됩니다.

## 표시 범위

이번 연결은 사진/링크 권한을 만들지 않습니다. native projected 문서는 사진과 원격 링크 구조를 제거하고 생략 카운터를 별도 반환합니다. Next는 재투영 omission=0인 문서만 수용합니다. 카운터와 개발 한계는 문서/운영 검증에서 다루며 제품 화면에 '구현상 미지원' 같은 설명을 표시하지 않습니다. 일반 링크의 안전한 텍스트는 native projection 정책에 따라 본문에 남을 수 있지만 이동 기능은 제공하지 않습니다. 이를 모든 rich 미디어/링크 호환이 완료된 것으로 주장하지 않습니다.

새 article은 공식 녹색 `#146d63`, 500px 모바일 폭, pre-wrap/plain text, 한 개 h1을 사용합니다. source 소제목은 h2/h3이며 표는 기존 CP161 수평 스크롤 region, 키보드 tabIndex와 focus 표시를 사용합니다. route는 한 개 `main#main`을 유지합니다. 공통 public header/footer는 layout에서 소비하고 중복 main/skip을 만들지 않습니다.

## 테스트 증거와 배포 경계

새 view/loader tests와 기존 route test의 새 source 계약 전환을 먼저 수행하여 missing-module RED를 기록했습니다. React cache 공유는 renderer-request mock 검증이며 실제 Next RSC/HTTP stage 증명으로 주장하지 않습니다. 단위 테스트는 rich headings/list/table/공백, strict receipt, omission 문구 없는 제품 UI, 4slug, 현재 권한/오류/제목 분리, no stale SEO, 한 main/h1, unsafe body의 자동 fallback 부재를 검증합니다. 로그는 `artifacts/next-cms-cp172-public-rich-page-route-*`입니다.

native parser 등록, 실제 WordPress rich endpoint, 배포 및 브라우저 qualification은 Root 체크포인트입니다. 공개 root rewrite나 일반 cutover, 후원 접수/PG/이미지 업로드/고객 DB 변경은 이번 파일 변경에 포함하지 않습니다.
