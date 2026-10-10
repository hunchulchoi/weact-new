# CP178 소식 구조화 본문 SSR 연결

## 실제 연결과 정본

기존 시범 `/public/content/{UUID}`의 loader를 `loadPublicRichContentPage`로 전환합니다. CP176 `PublicRichContentSource.detail(UUID)`는 CP177 익명 native `/public-cms/content-bodies/{UUID}`의 현재 exact12 receipt만 수용합니다. 원문 텍스트 endpoint/source/value/article/기존 plain loader 자체는 변경하지 않습니다. rich 조회 실패 시 plain 응답이나 만든 문서로 fallback하지 않습니다.

`PublicRichContentArticle({content,showPhoto?})`는 현재 receipt를 다시 검증하여 실제 kind/category/제목/요약/게시일과 CP161 안전한 `PublicRichBody`를 표시합니다. 소제목, 목록, 기본 서식, 인용, 검증된 표와 plain text 공백/줄바꿈은 React로 escape되어 표시됩니다. raw HTML 삽입, HTML 또는 임의 src에서 권한을 추출하는 처리는 없습니다.

## 문서/메타데이터 현재성

route는 async params exact id/소문자UUID와 빈 decoded query만 허용하고 잘못된 요청은 config/source 전에 notFound로 거부합니다. request primitive UUID React `cache`는 renderer 요청 내 metadata/body가 같은 current receipt를 공유하도록 합니다. source detail의 두 native 전체 wire 검증은 유지하고, process cache 또는 과거 제목/본문을 추가하지 않습니다. 반환 publicId가 다르거나 invalid document/카운터/공개 상태인 경우 loader는 unavailable로 좁힙니다.

canonical은 검증된 UUID로 직접 만든 `https://weact-new.devfor.link/?content={UUID}`이며 원문 URL 필드를 받지 않습니다. 시범 noindex/nofollow와 실제 제목/요약200Unicode SEO를 유지합니다. 알려진 게시 시각만 공개일/KST와 publishedTime metadata에 사용하고, null은 날짜 미상으로 표시하며 modified/created/import 시각으로 보완하지 않습니다. modifiedTime은 실제 receipt의 수정 시각입니다.

native400/404는 notFound,409는 변경 재조회 안내,503/미지/설정 실패는 일반 재시도 안내입니다. 실패 시 과거 제목/본문/canonical/사진을 렌더링하지 않으며 private error payload/SQL을 전달하지 않습니다. 이 안내는 일반 SSR HTML200일 수 있으므로 arbitrary native error HTTP 상태와 완전한 동일성은 주장하지 않습니다.

## 기존 선택 사진과 한계

Root 확인에 따라 기존 `PublicArticlePhoto`의 선택 사진 한 장을 그대로 재사용합니다. route의 showPhoto=true는 동일 publicId/documentVersion과 card_640 URL을 전달하며, 세로사진 contain 표시와 현재 컴포넌트의5초 decode/dimension 검증은 유지합니다. 이 컴포넌트는 원래 `PublicStoryPhoto` 목록 square 이미지가 아니므로 portrait UX를 새로운 crop으로 바꾸지 않습니다.

선택 사진 BFF는 별도의 현재 공개 조건/문서 버전/asset manifest 정본 검증을 수행합니다. 본문 receipt가 읽혔다고 전체 본문 사진·갤러리나 이미지 권한이 새로 생성되는 것은 아닙니다. 사진 요청 중 내용이 바뀌면 해당 BFF가 다시 거부할 수 있습니다. native rich 문서는 미디어/링크를 제거한 projected JSON과 별도 omission counter를 반환하며, display validator의 재투영 omission=0만 수용합니다. 원래 일반 링크의 plain text가 남을 수 있지만 이동 구조는 주지 않습니다. 이를 모든 rich media/gallery/영상 호환이 완료된 것으로 주장하지 않습니다.

카운터/호환 한계는 문서에서 관리하고 제품 UI에 개발 설명을 표시하지 않습니다. 제품은 분류/문서 종류/실제 날짜/본문과 기존 사진 상태만 표시합니다. 실제 category의 목록 이동은 고정 `/public/stories?category={category}&page=1`입니다. 실패 후 분류를 확인할 수 없는 상황의 일반 활동소식 링크는 rescue 첫 페이지입니다.

## 표시와 테스트

공식 녹색 `#146d63`,500px 모바일 폭, 한 article h1/한 main#main, source h2/h3, pre-wrap 및 기존 표의 수평 스크롤/keyboard focus region을 유지합니다. 사진 없는 article SSR은 문서와 링크만으로 사용 가능하며 공통 header/footer/skip target을 중복하지 않습니다.

newarticle/newloader/route 전환은 missing-module RED 이후 구현되었습니다. 실제 rich table/list/marks/정확한 text 공백,5category 이동, unknown 날짜, selected current photo, malformed/다른owner/unsupported document 차단, metadata/body 공유 및 staleSEO 제거를 단위 테스트로 검증합니다. React cache는 renderer-request mock 증명이며 실제 RSC/HTTP proof로 주장하지 않습니다. 증거는 `artifacts/next-cms-cp178-public-rich-content-route-*`입니다.

native 등록, 실제 WordPress stage GET/body+사진 version 연결, 원격 배포 및 browser qualification은 Root 담당입니다. 기존 공개 root cutover/Git/Plane/고객 DB 변경을 이 파일 변경에서 수행하지 않습니다.
