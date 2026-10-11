# 대시보드 최근 글 표시 기준의 URL 복원

## 요구사항과 실제 결함

Plane MVP #49의 현재 원문은 최근 공개글 중심의 분류·필터와 같은 기준으로 이동하는 상세/목록, 권한 철회와 갱신 반영을 요구한다. 읽기 전용 확인에 사용한 자료는 `artifacts/next-cms-cp494-plane-issues.json`이다.

기존 대시보드는 최근 수정글/최근 공개글을 바꾸면 화면 상태와 API 조회만 바꾸었다. SSR과 기존 API는 이미 `content=published`를 지원하지만 선택한 기준이 주소에 반영되지 않아 새로고침하거나 목록을 방문한 뒤 돌아올 때 기본 수정글 기준으로 돌아갈 수 있었다. 글·작성자·날짜·상태·게시판 이동은 이미 구현돼 있어 다시 만들지 않았다.

## 변경된 사용자 흐름

- 최근 공개글 선택은 `/admin/dashboard?content=published`, 최근 수정글은 `/admin/dashboard`를 사용한다. 같은 선택은 중복 history와 조회를 만들지 않는다.
- 계정 범위가 바뀔 때는 현재 history 항목을 새 SSR 기준으로 맞춘다. 새 history 항목을 만들지 않는다. 다른 문서에서 돌아오며 이전 SSR frame이 재사용돼 주소와 기준이 다르면 이전 카드를 비우고 현재 주소의 표시 기준을 다시 조회한다.
- 뒤로/앞으로 이동에서는 표시 기준만 읽고 기존 고정 dashboard GET을 호출한다. 기존 통계·제목은 즉시 비우고 현재 권한으로 다시 조회한다. history state에 통계·제목·계정 DTO를 넣지 않는다.
- 기준 시각·게시판 링크·공개 상태와 정렬 기준은 기존 검증된 DTO와 링크 생성 규칙을 그대로 사용한다. URL의 fragment 및 Next router의 기존 history state는 유지한다.
- 잘못된 query, 중복 key, 잘못된 percent UTF8, 미등록 기준은 카드와 진행 중 조회를 비우고 고정 오류를 표시한다. 유효한 주소로 돌아오거나 명시적 다시 불러오기로 회복할 수 있다.

기존 45초 전체 조회 기한, actor/입력 snapshot과 generation 비교, 취소, 늦은 응답 무시, 401/403 후 private 내용 제거, 로그아웃 중 차단을 유지한다. 합성 composition/inert 및 이전 owner의 분리된 DOM 이벤트도 요청을 만들 수 없다.

## 범위와 검증

소유 파일은 DashboardWorkspace, 신규 `dashboard-mode-history.test.tsx`, 이 문서 세 개다. 기존 source/API/권한/쓰기 설정 및 기간 집계/후원 연결은 수정하지 않는다. 브라우저 history는 현재 열람 권한이나 게시 권한을 발급하지 않는다.

68539ae8bd2a54ceb0d1b248a6f1ff2a707707d4의 별도 detached worktree에서 개발했다. 설치된 Next의 Server/Client Components 및 Linking and Navigating의 Native History API 지침을 확인했다. 기본 결함은 신규 14개 중 13개 실패로 재현했고, 잘못된 query 이후 같은 기준 복원 결함도 별도 실패로 확인한 뒤 수정했다. 최종 합성 검증은 18개 신규 테스트와 기존 dashboard 회귀 및 타입 검사로 기록한다. 실제 브라우저, 고객 계정, 원격 API, OS IME 검수 완료를 주장하지 않는다.

최종 결과: Node 24 / Vitest `--maxWorkers=1`, 16개 suite 311개 테스트 통과(신규 18개 포함, skip 0), 실행 8.90초. 전체 `tsc --noEmit` exit 0, `git diff --check` 통과. logs는 worktree의 `artifacts/next-cms-dashboard-mode-history-{red,expanded-red,cached-frame-red,related-final,typescript-final}.log`이며 기존 main checkout 및 CP497 archive는 수정하지 않았다.
