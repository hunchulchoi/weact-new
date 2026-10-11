# 게시글 목록 페이지 번호로 이동

## 요구와 실제 연결

Plane MVP개발 #42 (`b13e82b3-af4c-48c1-86cc-261c1e249e92`)는 서버 페이지네이션, 페이지 이동, 검색·정렬 조건 보존과 키보드 사용을 요구한다. 기존 ContentGrid의 이전/다음은 유지하고 한국어 '이동할 페이지' 입력과 '페이지 이동' 버튼을 추가한다. 새로운 데이터 API나 클라이언트 정렬은 만들지 않는다.

현재 결과의 total/perPage로 범위를 계산한다. 0건은 1페이지로 돌아갈 수 있으며, 복원된 빈 나중 페이지도 실제 현재 번호와 원래 총건수를 표시한다. 정규 십진수 1..100000만 받고 현재 결과의 마지막 페이지를 넘는 번호·공백·부호·소수·지수·전각 숫자·선행 0을 거절한다. 총 페이지 수가 100000을 넘더라도 원래 총건수를 축약하지 않는다. 직접 이동 상한만 기존 서버 상한을 따른다. 이전/다음의 기존 hasMore 판정은 그대로다.

Enter/버튼은 기존 onPageChange를 호출한다. 실제 AuthenticatedWorkspace GET/URL 상태 경로를 사용해 검색어·공개 상태·정렬을 보존한다. 현재 페이지는 재요청하지 않으며, 한 이동 뒤 새 결과 frame이 올 때까지 중복 이동을 막는다. 여러 번 이동하고 같은 페이지로 돌아와도 새 frame에서는 다시 이동할 수 있다.

## 범위와 접근성

resource·현재 view 권한·필터·결과·로딩/오류·일괄 작업 frame을 전달 직전 다시 확인한다. 같은 참조의 객체가 변경되어도 거절한다. 오래된 분리 DOM submit, 권한 철회, 조회 중/오류, 일괄 공개 확인/실행, inert 영역, 검색/페이지 입력 IME 조합 중에는 이동하지 않는다. frame 변경은 입력·오류·중복 방지 상태를 초기화한다.

명시적인 label, 숫자 키보드 힌트, 범위 설명, 한국어 alert/aria-invalid를 사용한다. CSS는 기존 위액트 녹색/flex-wrap을 사용하고 500px 이하에서 줄바꿈한다. DOM 시험은 실제 브라우저 픽셀 배치나 OS IME 합격을 대신하지 않는다.

컴포넌트 자체는 fetch/storage/DB/API 쓰기를 하지 않으며, 서버 현재 권한을 대신하는 grant가 아니다. 일반 콘텐츠 저장·원본 편집기·개체/사진 정책은 변경하지 않는다. 원격 조회/Stage/고객 자료 변경은 이 작업에서 수행하지 않았다.

## 개발 증거와 소유

별도 detached 작업트리 `weact-grid-page-jump`에서 기준 34e22e23e09926f00ddafd682a7e41d2da9adb0a로 구현했다. apps/cms/AGENTS.md 및 설치된 Next accessibility/client component 문서를 읽었다.

- 최초 genuine RED: 신규 모듈 미존재 및 ContentGrid 직접 이동 입력 미존재. 11 FAIL/3 PASS와 unit import 실패를 보존했다.
- 신규 41 tests GREEN: 경계/키보드/IME/inert/current scope drift/bulk review/빈 페이지/SSR/중복 요청/동일 frame 재방문/실제 workspace GET 및 URL·필터 보존.
- 관련 9 suites는 기존 목록/열/필터/빈 페이지/선택/일괄 공개/URL parser를 포함한다. Vitest maxWorkers=1.
- 전체 TypeScript 검사 exit 0. 증거: artifacts/next-cms-grid-page-jump-* 로그 및 manifest.

소유 6경로: 신규 GridPageJump.tsx, grid-page-jump.css, 신규 두 테스트, 이 문서, 기존 content-grid.tsx import/pager wiring. 공유 작업트리·Git commit/push·Plane 업데이트·원격 API/Stage/DB/S3 변경은 없다.
