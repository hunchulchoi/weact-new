# CMS 목록 검색 조건 초기화

## 범위

MVP #42의 콘텐츠 목록에서 제목 검색과 상태 조건 때문에 결과가 없을 때, 두 조건을 한 번에 지울 수 있도록 `검색 조건 초기화` 버튼을 제공한다. 현재 정렬, 업무 메뉴, 보조 열 선택은 유지한다. 제목 검색과 상태 조건이 이미 없으면 버튼은 비활성화된다.

기존 `ContentGrid.onFiltersChange`를 한 번 호출한다. 실제 `AuthenticatedWorkspace`의 기존 탐색 콜백이 첫 페이지와 관리자 URL을 함께 갱신하고 새 목록을 GET으로 읽는다. 그리드 자체는 별도의 요청이나 페이지 변경 콜백을 추가하지 않는다. PrototypeWorkspace도 기존 필터 콜백의 첫 페이지 복귀를 사용한다.

## 입력과 현재 화면 보호

- 버튼을 키보드로 실행하면 제목 검색 입력으로 포커스가 돌아간다.
- IME 조합 중, 일괄 확인 화면 또는 일괄 작업 중, inert 상태, 현재 열람 권한이 없는 경우 초기화를 막는다.
- 현재 필터·메뉴·목록 화면의 스냅샷과 이벤트 프레임을 검사한다. 분리된 이전 버튼과 변경된 입력 객체의 이벤트는 무시한다.
- 실제 관리자 편집 화면에는 목록 그리드가 없으므로 편집 중 초기화로 문서를 이탈하지 않는다. 기존 부모의 저장·업로드·미저장 이탈 보호는 그대로 사용한다.
- 필터가 실제로 바뀌면 기존 목록 선택 키가 변경되어 일괄 선택은 초기화된다. 정렬과 보조 열 설정은 변경하지 않는다.

새 서버 API, 권한, 저장소 설정, 쿠키 또는 로컬 저장소를 추가하지 않는다.

## 검증

신규 `grid-filter-reset.test.tsx`는 기존 컴포넌트에서 버튼이 없어 15개 실패하는 RED를 먼저 기록했다. 구현 후 17개가 통과했다. 빈 결과, 제목·상태 각각의 초기화, 정렬·열 보존, 로딩·실패 상태, 키보드와 포커스, IME·inert·권한·일괄 작업 차단, 이전 이벤트 거절, 실제 관리자 URL과 첫 페이지 GET, 편집 중 버튼 미노출을 포함한다.

증거 파일:

- `artifacts/next-cms-grid-filter-reset-red.log`
- `artifacts/next-cms-grid-filter-reset-green.log`
- `artifacts/next-cms-grid-filter-reset-related.log`
- `artifacts/next-cms-grid-filter-reset-typescript.log`

검증은 합성 React DOM과 mock HTTP 기준이다. 실제 고객 데이터, Stage 요청, OS IME 또는 화면 크기 실기 검증을 수행한 것으로 주장하지 않는다.
