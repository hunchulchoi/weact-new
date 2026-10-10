# CP277 개체 목록의 적용 조건 확인·해제

## 이슈와 현재 운영 기능

Plane MVP개발 #42 `b13e82b3-af4c-48c1-86cc-261c1e249e92`는 개체 목록에서 검색·상태·페이지 범위를 명확히 보여 주고, 조건 변경 뒤 안정적인 ID와 현재 서버 권한으로 조회하도록 요구한다. #54의 버전·충돌·이력 및 기존 상태 writer는 이번 변경 범위에 포함하지 않는다. 두 이슈 원문을 읽기 전용으로 확인했다.

현재 이름 검색과 다섯 상태 select는 있지만, 함께 적용된 조건을 한 곳에서 확인하거나 개별·전체 해제하는 조작은 없었다. 새 `AnimalFilterSummary`가 목록에서 현재 적용된 이름/보호/입양/신청/공개 상태/공개 목록을 고정 순서로 표시한다. 각 조건은 실제 기존 enum의 한국어 표시를 사용한다. 페이지 offset 자체는 검색 조건으로 취급하지 않는다. 적용 조건이 없으면 이 영역을 표시하지 않는다.

## 검색 입력과 적용 조건

- 이름 칩에는 `filters.q`만 표시한다. 입력창에서 수정하고 아직 제출하지 않은 이름을 현재 조회 조건처럼 보여 주지 않는다.
- 상태 조건 하나를 해제하면 다른 적용 조건과 현재 미제출 이름 입력을 보존한다. 서버 요청과 URL에는 적용된 이름만 넣는다.
- 이름 조건 해제는 적용 이름과 입력창 이름을 모두 비운다.
- `조건 모두 해제`는 이름과 다섯 상태 필터를 비우고 입력창도 비운다.
- 조건 해제는 offset을 0으로 돌린다. 보호·입양·신청·공개 상태를 서로 추정하거나 합치지 않는다.

## 기존 조회·권한·탐색 경로 재사용

`AnimalWorkspace`의 기존 `navigateList`를 호출하여 고정 `/admin/animals` URL을 기록하고 현재 서버의 same-origin GET으로 재조회한다. 기존 `animalGridUrl` 검증을 재사용하므로 미지의 필터, 제어 문자, 잘못된 offset 또는 추가 권한 필드를 가진 props에서는 새 조작을 제공하지 않는다.

콜백은 캡처한 목록 generation과 현재 목록 owner 및 로그아웃 상태를 먼저 검사한다. 기존 탐색 차단·조합·온라인 권한 검사·이전 요청 abort 및 늦은 응답 폐기 경로를 유지한다. 401/403 응답에서 이전 행을 다시 표시하지 않는다. 기존 자신의 history에 기록된 조건·페이지로 뒤로 이동하면 서버에서 새로 조회한다. private 행·본문·쿠키·권한을 history나 브라우저 저장소에 추가하지 않는다.

## 화면과 접근성

각 조건 해제와 전체 해제는 한국어 이름을 가진 실제 button이다. 이름·상태 값은 React text로 표시하며 HTML이나 임의 링크를 만들지 않는다. 조합·저장·로그아웃 등 부모가 차단한 동안 모두 비활성화한다. 초점이 있는 해제 버튼을 누르면 목록 이름 검색창으로 초점을 돌려, 사라진 칩 때문에 키보드 초점이 문서 전체로 빠지지 않게 한다. 44px 최소 조작 영역, 긴 이름 줄바꿈, 500px 이하 세로 배치로 좁은 화면을 지원한다.

## 검증과 경계

신규 모듈이 없는 상태와 기존 workspace에 조건 해제가 없는 실제 RED를 먼저 기록한 뒤 제품 컴포넌트와 wiring을 구현했다. component/workspace 테스트는 전체·개별 해제, offset0, 입력 draft 보존, URL 및 history 복원, 최신 props, 잘못된 props, HTML escape, 조합 차단, keyboard focus, actor 변경, 401/403 및 늦은 응답 폐기를 다룬다.

신규 28개 테스트 PASS(1.41초), 기존 이름·상태·사진·이력·열 선택·탐색 회귀를 포함한 12개 suite/127개 PASS(9.14초)다. 소유 파일의 TypeScript 진단은 0개다. 동결 시점 전체 검사에는 병렬 작업 파일 `document-media-photo-preview.test.tsx`의 matcher 타입 진단 1개가 남아 있으므로 전체 TypeScript PASS로 기록하지 않는다.

증거:

- `artifacts/next-cms-cp277-animal-filter-summary-red.log`
- `artifacts/next-cms-cp277-animal-filter-summary-green.log`
- `artifacts/next-cms-cp277-animal-filter-summary-related-green.log`
- `artifacts/next-cms-cp277-animal-filter-summary-typescript.log`

이번 결과는 React/jsdom 및 설치된 Next 16 문서에 따른 제품 구현 검증이다. 실제 OS IME·375/1440 브라우저 수용이나 stage 배포 결과로 주장하지 않는다. Native/API/사진 소스·DB/MinIO·쓰기 gate·고객 정본·Plane·Git·stage는 변경하지 않았다.
