# CP86 관리자 대시보드

Plane WK158999-49의 현재 개체 현황과 최근 수정 글을 구현한다. `/admin/dashboard`는 기존 계정으로 로그인한 사용자가 열람 가능한 자료만 보여준다. 홈페이지 관리 진입 버튼, 콘텐츠 관리와 개체관리에서 연결한다.

## 화면과 집계

- 개체: 전체, 보호 중, 입양 완료, 신청 심사 중. 현재 상태별 집계이며 세 축이 겹친다. 월간 입양 건수나 상태 변경 이벤트 수가 아니다.
- 관리자의 도메인 조회 범위와 같은 `animals JOIN species`, 삭제 제외, operator의 사망 개체 제외 조건으로 한 SQL에서 집계한다. 목록과 같은 필터의 링크로 이동한다.
- 활동 소식: 현재 계정이 볼 수 있는 다섯 소식 분류만 제공한다. 각 분류의 전체 글 수와 수정 시각 내림차순 최근 5개를 표시한다. 초안·비공개·예약·휴지통 상태를 구분한다. 작성일과 게시일을 수정일로 바꾸지 않는다.
- 최근 글 클릭은 `/admin?resource=stories.…&id=wp:N`이다. 서버에서 허용된 분류를 선택하고 기존 객체 인가를 거쳐 상세를 읽는다. 공개 URL로 비공개 글을 연결하지 않는다.
- 후원: 원천이 연결되지 않았으므로 `미연동`만 표시한다. 금액·후원자 개인정보·가짜 0원은 제공하지 않는다.
- 개체 SQL 완료 시각과 전체 응답 완료 시각을 구분해 Asia/Seoul로 표시한다. 여러 서비스의 원자적 공통 스냅샷이나 고정 갱신 SLA를 보장하지 않는다.

## API와 권한

`GET /api/cms/dashboard`는 쿼리를 받지 않는다. 원천 계정 쿠키와 REST nonce는 서버에서만 사용하며 브라우저 DTO에 계정 ID나 자격 증명을 넣지 않는다. 메서드 오류를 포함해 `Cache-Control: private, no-store`, `Vary: Cookie`, `X-Content-Type-Options: nosniff`를 적용한다. HEAD는 조회 없이 빈 본문의 405이다.

CMS와 개체 인증을 따로 확인한다. 처음부터 권한 없는 영역은 숨긴다. 서로 다른 actor가 반환되면 실패한다. 이전에 허용된 영역의 조회 또는 마지막 재확인에서 401/403이면 모아 둔 모든 자료를 버린다. CMS 마지막 전체 리소스 권한과 계정을 다시 비교한다. 이미 허용된 카드의 일반 조회 실패는 `조회 불가`이고 0건으로 표시하지 않는다.

Native `GET /wp-json/weact/v1/next-cms/animal-dashboard`도 쿼리를 받지 않으며 도메인 온라인 세션·nonce·역할·capability를 적용한다. SQL 전후의 계정·역할·capability를 비교한다. COUNT/SUM의 null, SQL 오류, 비정규 정수와 safe integer 초과는 실패한다. 빈 집합만 명시적 COALESCE로 0을 만든다. 쓰기·DDL·미디어 조회는 없다.

Next는 native 집계 응답을 16 KiB, 전체 5초로 제한하며 UTF-8·중복 JSON 키·정수 토큰과 UTC 날짜를 검사한다. 소식 목록은 최대 다섯 분류, 각 다섯 글이며 목록 조회 동시성은 2다. CMS 목록의 기존 transport는 fetch abort에 의존하므로, 비협조적 스트림까지 포함한 별도 전송 제한 보강은 후속 범위다.

수동 새로고침은 표시 중인 개인 자료를 먼저 지운다. 중복 전송·이전 세대 응답·unmount 후 응답을 차단한다. 브라우저 전체 요청은 45초로 끝내며 실패 뒤 명시적으로 재시도한다. 자동 조회나 브라우저 영구 저장은 없다. 500px 이하 개체 카드는 한 열이다.

## 검증과 잔여 범위

TDD의 missing-module 및 실제 실패를 먼저 기록하고 API·화면·드릴다운을 구현했다. Next 전체 회귀, TypeScript, 고정 PHP interpreter의 native 집계와 기존 개체관리 회귀, Docker production 빌드 결과는 `artifacts/next-cms-cp86-*`에 저장한다.

- Next 전체 2,977 PASS, 네트워크 테스트 1 SKIP. TypeScript와 Docker production 빌드 PASS.
- Native 집계 137 assertions, 기존 개체관리 70 assertions와 이름 저장·입력·Repository hooks 회귀 PASS.
- 실제 stage native CLI 1 test / 7.972초 PASS. run `2590e476-92a7-444f-9423-75b9f9ef8994`의 소유 계정과 초안 개체로 독립 집계값 일치, production 집계 SQL 1회, 집계 도중 DML 0, 잘못된 쿼리 400, 해당 테스트 계정 비활성 401, 개체 버전/값 보존을 확인했다.
- 테스트 자료를 정리한 뒤 고객 도메인 9개 테이블의 건수·전체 행 SHA256이 전과 같고, 소유 animals/events/users/sessions/options/references 잔여는 모두 0이다. 생성용 fixture 쓰기와 읽기 API의 고객 자료 쓰기 0을 구분한다. S3/DDL 쓰기 0이다.
- 닫힌 CP86 production preview에서 관리자 페이지 200/noindex, 익명 API 401, HEAD 405/본문 0, POST 405, 잘못된 쿼리 400과 API 비공개 헤더를 확인했다. Next가 Vary 필드를 여러 번 보내므로 전체 필드 목록에서 Cookie 토큰을 검사한다.

실제 stage 결과는 native CLI 검증이다. 로그인한 브라우저/BFF의 전체 성공 화면, 실제 운영자·클라이언트 검수 또는 공개 SSL 배포 검증으로 대신 보고하지 않는다. 소유권 marker 생성 전 중단 계정의 자동 복구 한계도 CP85 fixture와 같다.

이 체크포인트는 기간별 입양 이벤트·생성/게시 기간 필터·후원 원천 연동·전체 권한 위임 UI나 실제 고객 수용을 완료한 기록이 아니다. 고객 자료 쓰기와 G4/G5 전환은 열지 않는다. 팝업 #67과 일정 #68은 별도 관리 기능으로 이어서 개발한다.
