# CP450 — 고정 안내 페이지의 메뉴 직접 진입

## 요구와 제품 동작

Plane MVP #41(`f6450e99-d54d-4e1d-9f26-c61cb983eea0`)은 고정 안내의 직접 편집, #42(`b13e82b3-af4c-48c1-86cc-261c1e249e92`)는 고정 페이지 네 개에 불필요한 대형 그리드를 강제하지 않는 진입을 요구한다.

위액트 소개(`about`), 함께하기(`volunteer`), 후원하기(`donate`), 활동 소개(`stories.intro`)를 메뉴에서 선택하면 현재 열람 가능한 단일 페이지를 확인하고 상세를 직접 연다. SSR 초기 진입도 동일하다. 글 목록·개체 목록의 검색/필터/정렬/페이지는 바꾸지 않는다.

- 조회는 기존 `items`와 `detail` API만 사용한다. 고정 페이지 발견에는 빈 검색어·모든 상태·첫 페이지를 사용한다.
- 현재 조회 결과의 전체 건수가 정확히 1일 때만 해당 native ID를 연다. 정렬된 첫 행을 정본으로 추정하지 않는다.
- 결과가 0이면 미등록 안내, 복수이면 편집 대상 확인 안내를 표시한다. 페이지 생성이나 정적 본문 대체는 하지 않는다. 기존 테마 fallback과도 별개다.
- 이미 명시된 `wp:N` 상세 URL은 기존 현재 객체 인가에 따라 직접 조회한다. 단일 후보 발견을 명시적 ID 선택으로 대체하지 않는다.
- 페이지 안의 `페이지 다시 확인`은 현재 데이터를 새로 읽는다. 미저장 취소와 IME/저장/업로드 중 이동 차단을 유지한다.

## 정본·권한 경계

공통 `fixed-page-entry.ts`는 고정 리소스 네 개, native `wordpress` 소스, 양의 안전한 ID와 `wp:N`의 일치, null 분류, 열람 권한과 완전한 페이지 형식을 검사한다. 상세는 같은 resource/ID/source/category, 버전·본문·지원 가능 여부를 확인한다. unknown page 타입을 고정 페이지로 확대하지 않는다.

`CmsBridge::ops(null, resource)`의 메뉴 `edit=false`는 객체가 없어서 발생할 수 있다. 따라서 이를 상세의 편집 거부로 해석하지 않는다. 객체 편집 여부는 현재 native 상세의 `operations.edit`가 정본이며, 페이지 생성/삭제는 제공하지 않는다. 기존 local 쓰기 gate와 source decoder의 권한 축소는 유지한다.

SSR은 단일 ID 발견 후 현재 세션과 workspace의 actor·열람 리소스를 재확인하고 그 세션으로 상세를 읽는다. 상세 읽기 후 actor를 다시 확인한 뒤에만 Client Component에 전달한다. 쿠키/nonce/session은 props나 URL/history에 넣지 않는다. 최종 읽기는 영구 권한이나 새 쓰기 grant가 아니다.

클라이언트는 현재 actor/초기 scope·메뉴·요청 세대와 abort 상태를 재확인한다. 이전 메뉴·actor·해제된 컴포넌트의 늦은 응답은 상세나 URL을 복원하지 못한다. 발견 과정의 메뉴 history entry를 replace하여 중간 목록 단계는 남기지 않는다. Back/Forward는 기존 알려진 위치와 현재 권한의 새 읽기를 사용한다.

## 검증 범위

- 초기 실제 기능 RED: 신규 13개 중 11 FAIL / 2 PASS.
- 네이티브 메뉴와 객체의 edit 계약 회귀 RED: 48개 중 2 FAIL / 46 PASS.
- 최종 신규 49개: 네 메뉴/SSR/초기 seed/미등록/복수/오류·재조회/읽기 전용/잘못된 ID·소스·분류/최종 actor 변화/미저장·IME/늦은 응답/Back·Forward/해제를 검증한다.
- 로그: `artifacts/next-cms-cp450-fixed-page-{red,green,related,types}.log`, `artifacts/next-cms-cp450-fixed-page-native-ops-red.log`.

이 체크포인트는 실제 제품의 읽기/편집 진입과 synthetic UI/서버 경계 검사다. 실제 고객 자료 저장, Stage 계정/쓰기 활성화, 원격 브라우저 acceptance 또는 실제 OS IME 검수를 완료했다고 주장하지 않는다. 네이티브 정본·API·권한·DB·스토리지·스키마는 변경하지 않았다.
