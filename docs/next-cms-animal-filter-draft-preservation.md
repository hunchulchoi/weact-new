# CP457 — 개체 목록에서 입력 중 이름 보존

## 제품 동작

MVP #42의 이름 검색·상태 구분·페이지 이동 흐름을 수정한다. 이름 검색은 검색 버튼으로 제출하며, 상태 필터나 이전·다음 페이지는 마지막으로 제출한 검색어를 사용한다.

수정 전에는 이름을 입력한 뒤 상태를 선택하거나 페이지를 바꾸면 `navigateList`가 적용된 검색어로 입력을 덮어썼다. 기존 개별 상태 조건 해제는 입력을 보존했으므로 같은 목록 안에서도 동작이 달랐다.

- 보호·입양·입양 신청·공개 상태 및 공개 목록 변경과 이전·다음 페이지 이동은 미제출 입력을 그대로 보존한다. 앞뒤 공백과 Unicode도 변경하지 않는다.
- 조회 GET 및 URL/history에는 적용된 검색어만 사용한다. 입력 중 문자열을 자동 제출하거나 history state에 저장하지 않는다.
- 검색 버튼을 누르면 보존한 입력을 정확히 제출하고 offset을 0으로 바꾼다. 선택한 상태 필터는 유지한다.
- 조회 대기 중 추가 입력, 실패 및 수동 재조회도 입력을 덮어쓰지 않는다.
- 이름 검색 조건 해제·전체 해제는 입력을 지우는 기존 명시 동작을 유지한다. 상세에서 목록으로 복귀 및 브라우저 Back/Forward는 저장된 적용 검색어로 복원한다.
- actor 또는 SSR 초기 범위 교체는 이전 입력을 버리는 기존 범위 초기화를 유지한다. 이전 응답은 현재 목록에 적용하지 않는다.
- IME 조합 중 이동 차단, 미저장 상세 보호, 읽기 권한 오류, 사진 identity, 이름/상태 저장 및 API 계약을 변경하지 않는다.

`AnimalWorkspace`의 `navigateList`에 입력 보존 선택지를 추가하고 상태/페이지 호출에만 사용했다. 새로운 API·설정·권한·서버 쓰기 경로는 없다.

## 검증

- 실행 환경: Node 24.21.0, Vitest `--maxWorkers=1`.
- 실제 변경 전 RED: 신규 13개 중 11개 실패, 2개 통과. 다섯 상태축과 페이지 이동에서 입력 손실 및 후속 검색이 이전 이름으로 실행되는 문제가 재현되었다.
- 변경 후 신규 13개 통과. 적용 q/offset/상태, 명시 제출, pending 추가 입력, 503 후 수동 재조회, 검색 해제, 합성 composition 이벤트와 actor 교체를 확인했다.
- 관련 14 suites / 188 tests 통과: URL/Back·Forward, 조건 해제, 이름/상태 저장, 이력/사진, 목록 복귀 focus 및 표시 열 회귀를 포함한다. 전체 TypeScript 검사 exit 0.
- 로그: `artifacts/next-cms-cp457-animal-query-draft-red.log`, `artifacts/next-cms-cp457-animal-query-draft-green.log`, `artifacts/next-cms-cp457-animal-query-draft-related.log`, `artifacts/next-cms-cp457-animal-query-draft-types.log`.

테스트는 합성 React/DOM 흐름과 기존 BFF GET 계약을 사용한다. 실제 OS IME·원격 배포·고객 DB 쓰기를 검증했다고 주장하지 않는다.

## 소유 파일

1. `apps/cms/src/components/AnimalWorkspace.tsx`
2. `apps/cms/tests/animal-filter-draft-preservation.test.tsx`
3. `docs/next-cms-animal-filter-draft-preservation.md`

`apps/cms/AGENTS.md`와 설치된 Next `use-client` 가이드를 읽었다. 컴포넌트의 기존 client 경계, SSR props 및 URL navigation 구조를 유지한다.
