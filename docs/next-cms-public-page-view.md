# CP148 공개 고정 CMS 페이지 텍스트 화면

## 구현 범위

MVP #60의 공개 안내 페이지 화면이다. `PublicPageView({content:PublicPageReceipt})`는 CP144/CP147의 정확한 8필드 공개 receipt만 받는다. `page`는 `about`, `volunteer`, `donate`, `stories` 중 하나이며, 관리자 resource인 `stories.intro`를 별도 공개 slug로 만들어내지 않는다. 제목·요약·본문은 실제 CMS 문자열만 표시한다. 컴포넌트는 자료를 조회하거나 정본·권한을 수정하지 않고, source와 route가 확인한 공개 receipt를 서버 렌더링한다.

`h1`과 `aria-labelledby`가 있는 `article`로 페이지 제목을 제공한다. 요약이 실제 빈 문자열이면 요약 영역을 숨긴다. 빈 본문을 가상의 소개·참여·후원 문구로 채우지 않는다. 본문 전체를 하나의 텍스트 노드에 넣고 `white-space: pre-wrap`, `tab-size: 4`를 적용한다. 문자열을 trim하거나 문단별로 재구성하지 않아 들여쓰기·연속 공백·빈 행·표 셀의 탭을 보존한다. CR/CRLF도 입력 문자열에서 변경하지 않는다. HTML 파서가 SSR 문서의 CR을 LF로 처리하는 표준 동작은 시각적 줄바꿈을 유지한다.

실제 `publishedAt`가 있을 때만 `공개일`을 표시한다. 원본 UTC 값을 `time`의 `datetime`에 보존하고 화면 날짜는 `Asia/Seoul` 기준으로 표시한다. 게시일 미상인 null은 날짜 영역 전체를 숨긴다. `modifiedAt`를 공개일로 대신 표시하지 않는다. 변경 시각은 receipt 유효성 확인에만 사용하며 화면에 별도로 노출하지 않는다.

## 신뢰와 표시 경계

화면은 정확한 필드 집합·고정 slug·공개 상태·sha256 버전·정상 UTF-16 문자열·제목1200bytes/요약64KiB/본문1MiB·정확한 UTC 날짜를 재검사한다. 제목에는 ASCII 제어문자를 허용하지 않고 요약·본문에는 LF/TAB/CR만 허용한다. 필드가 없거나 형식이 잘못되면 일반 오류 문구만 보여주고 본문을 표시하지 않는다. 공개 여부의 실제 권위는 native/source에 있으며, UI 검사로 비공개 자료를 공개할 수 없다.

문자열은 React 텍스트로 escape한다. `dangerouslySetInnerHTML`, 자동 URL 링크, HTML 태그 해석, 사진·iframe·영상 삽입, 새 media authority 생성은 없다. 본문에 `<img>`, `<script>`, URL 또는 엔티티처럼 보이는 글자가 있어도 그대로 텍스트로 표시한다. 페이지 사진·표의 원래 배치·영상·후원 결제·신청 접수는 이번 구현 범위가 아니다. 이 범위 설명은 개발 문서에만 남기고 실제 제품 화면에는 구현 방식 안내 문구를 표시하지 않는다.

## 디자인과 검증

WEACT 녹색 `#146d63`, 한국어 시스템 글꼴, 유연한 제목 크기와 행간을 사용한다. 너비는 최대960px이며 500px 이하에서는 여백과 본문 크기를 조정한다. 모든 하위 요소의 최소 너비를0으로 하고 긴 단어는 줄바꿈한다. CSS는 `weact-public-page` 내부로 범위를 한정한다. 화면에 버튼·링크·폼이 없어 JavaScript가 없어도 내용과 날짜를 읽을 수 있다.

전용 Vitest 테스트에서 컴포넌트 미생성 import 실패 RED를 기록한 뒤 실제 화면 구현으로 GREEN을 확인한다. 네 slug, h1/article, 원문 공백·CRLF·탭, 게시일 미상·KST·과거 연도·미래/잘못된 날짜, HTML/URL escape, 빈 자료, 크기·제어문자·상속 필드·추가 필드 거부, fetch 없는 SSR,500px CSS 경계를 검사한다. 추가 변경에서는 본문 위 구현 설명이 없는 것을 먼저 RED로 확인한 뒤 해당 note를 제거했다. 실제 CMS 본문과 사진·링크를 생성하지 않는 경계는 유지했다. CP147 공개 page source/value와 기존 공개 글·목록 화면 회귀를 함께 실행한다. CSS 정적 검사는 실제 브라우저 레이아웃/가로 넘침 측정을 대체하지 않는다.

증거는 `artifacts/next-cms-cp148-public-page-view-red.log`, `next-cms-cp148-public-page-view-green.log`, `next-cms-cp148-public-page-view-typescript.log`에 보존한다. 구현 설명 제거의 별도 증거는 `next-cms-cp148-page-note-removal-{red,green,typescript}.log`다. route 연결·전체 production build·실제 stage/browser 검수·배포는 Root가 별도로 진행한다. 이 작업에서 고객 DB/S3/쓰기 gate/기존 native endpoint와 bootstrap을 변경하지 않는다.
