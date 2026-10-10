# CP153 공개 동물 상세 화면

## 화면과 데이터 계약

MVP 공개 상세 화면 `PublicAnimalDetailView({animal:PublicAnimalDetail})`는 CP149 source가 검증한 현재 공개 동물 DTO만 받는다. 별도 native owner version, 게시 상태·작성자·권한, 사진 identity, 입양·임시보호 신청 grant를 만들어내지 않는다. 실제 동물 이름을 `h1`과 `aria-labelledby`가 있는 `article`로 표시한다. 기본 정보는 현재 동물 종류·성별·나이·체중·중성화·품종·체격·구조일·구조 장소·구조 프로젝트와 저장된 입양·신청 상태다.

동물 종류·성별·중성화 문구는 기존 native 테마의 한국어 label을 따른다. 알려진 dog/cat/rabbit/goat/unknown은 개/고양이/토끼/염소/종류 확인 중으로 표시하고, 그 외 유효한 species code는 그대로 보여준다. 나이는 source가 제공한 `ageMonths`를 살과 개월로 표현한다. 생일이나 현재 시각으로 재계산하지 않는다. actual age가 null이면 정보 확인 중으로 표시하고, exact 이외의 birth precision이면 실제 계산된 나이에 추정 표시를 붙인다. 알려지지 않은 체중·품종·체격·구조 정보는 임의 값을 채우지 않는다.

공개 분류는 명예의 전당 우선, 입양 완료, 미입양/접수 open, 그 외 준비 순서의 기존 네 분류로 표시한다. 공개 분류 영역과 저장된 입양·신청 상태 항목을 별도로 둔다. 입양 상태는 미입양/입양 완료, 신청 상태는 접수 중/검토 중/접수하지 않음으로 나타낸다. 이것은 저장된 상태 표시이며 실제 신청을 허용하는 grant나 버튼이 아니다.

건강·성격·돌봄·구조 이야기는 실제 nullable 필드가 null 또는 빈 문자열이면 해당 이야기 영역을 생략한다. 없는 이야기를 소개 문구나 준비 중 placeholder로 채우지 않는다. 원문 행·연속 공백·탭·CRLF는 trim·HTML 처리·문단 재배열 없이 React 텍스트로 표시하고 `white-space: pre-wrap`, `tab-size: 4`를 적용한다. 입력에 HTML·엔티티·URL 문자가 있어도 텍스트로 escape한다. 제품 화면에는 구현 범위 설명을 덧붙이지 않는다.

## 링크·날짜·미디어 경계

목록으로 돌아가는 링크는 고정 `/public/animals`다. 관련 소식은 최대6개 검증된 소문자 UUID의 source 순서를 유지하며, DTO의 `url`을 읽지 않고 기존 canonical `/?content={UUID}`를 자체 생성한다. 현재 파일럿 글 상세 경로는 별도 `/public/content/{UUID}`이며 이번 화면에서 공개 root 경로를 전환하지 않는다. 관련 소식의 제목·요약과 기존 관계 label(구조 이야기/근황/입양 후기)만 표시한다. source에 없는 외부 링크·신청 URL·원문 URL을 만들거나 노출하지 않는다.

관련 소식 `publishedAt`는 CP149가 보존한 기존 native UTC SQL datetime(선택적1..6자리 microseconds)이다. 알려진 날짜는 원래 정밀도를 ISO `time.datetime`에 보존하고 화면 날짜는 Asia/Seoul 기준으로 표시한다. 게시일 null은 날짜를 숨기며 수정일이나 임의 현재 날짜로 보충하지 않는다. 구조일은 timezone 변환 없는 실제 local date 문자열을 표시한다.

사진 metadata/binary는 Root의 CP151 후속 작업 범위다. 이 화면은 사진 영역·placeholder·URL·외부 영상·자동 네트워크 요청을 넣지 않는다. 입양/임시보호 신청·공유 버튼도 만들지 않는다. 후속 사진 prop을 추가할 때는 별도 권한·identity·조회 검증을 연결해야 하며 plain DTO의 문자열을 media authority로 사용하지 않는다.

## 구현·검증

뷰는 필수 plain field, UUID, 정상 UTF-16/byte/scalar bounds, enum, 날짜, 실제 age/weight, nullable 이야기와 최대6개/중복 없는 관련 소식 identity를 방어적으로 확인한다. 잘못된 자료는 일반 오류만 표시하고 본문·링크를 표시하지 않는다. 추가 URL/HTML/권한/version 주장은 렌더링하지 않는다. 실제 현재 공개 권위는 native와 source에 있으며 이 컴포넌트는 조회나 쓰기를 수행하지 않는다.

WEACT 녹색 `#146d63`, 한국어 시스템 글꼴, 반응형 제목·본문·기본 정보 grid를 사용한다. 500px 이하 여백과 기본 정보 열을 축소하고 긴 텍스트는 줄바꿈한다. 모든 링크는 최소44px 높이와 `focus-visible` outline을 갖고 키보드로 이동할 수 있다. fetch·effect·client-only state 없이 SSR한다. 스타일 selector는 `weact-public-animal` 내부에 한정한다.

컴포넌트가 없는 import RED 후 실제 화면을 구현해 GREEN을 확인했다. 검증에는 실제 표시 필드와 한국어 label, 공개 분류/원래 상태 분리, 나이 미상·추정·관찰 나이, 원문 공백/탭/줄, nullable/빈 이야기 생략, URL 주장 무시, 관련 소식 순서·최대6개·중복/잘못된 UUID 거부, 알려진 SQL microseconds 날짜/미상 날짜, HTML escape, 권한·사진 생성 부재, keyboard tab/SSR no fetch,500px CSS 경계가 포함된다. source/value와 기존 공개 목록·페이지 화면 회귀를 함께 실행한다.

증거 로그는 `artifacts/next-cms-cp153-public-animal-detail-view-{red,green,dedicated,typescript}.log`에 남긴다. CSS 정적 검증과 jsdom 키보드 검사는 실제 브라우저의 레이아웃·가로 넘침을 측정한 증거가 아니다. route 연결·전체 production build·실제 HTTP/stage/browser 검수는 Root의 별도 후속 작업이다. 이번 작업은 신규 component/CSS/test/doc만 수정하며 native/source/routes/DB/S3/Git/Plane을 변경하지 않는다.
