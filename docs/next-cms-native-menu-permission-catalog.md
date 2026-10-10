# Native 메뉴 권한 목록 — CP320

Plane #48의 전체 관리 메뉴 권한 계약을 네이티브 조회·변경 입력에 연결한다.

기존 네 개 안내 페이지와 다섯 소식 게시판에 `adopt`(개체 관리, animals), `popups`(팝업 관리, management), `schedules`(일정 관리, management)를 순서대로 추가해 12개 계약으로 맞췄다. 개체 관리는 관리자 개체 접근 권한이며 공개 “가족을 기다려요” 입양 상태 필터와 별개다.

create/delete N/A는 기존 네 안내 페이지에만 적용한다. 새 관리 자원은 네 CRUD 동작 각각 allow/deny/unset을 조회하고 boolean 변경안을 검증한다. 이전 9개 변경안은 불완전 입력으로 거절한다. 알 수 없는 기존 정책 키와 논리적으로 변하지 않은 메타데이터는 보존한다.

TDD: 실제 기존 9개 catalogue가 새 12개 테스트를 실패한 RED 기록 `artifacts/next-cms-cp320-catalog-red.log`를 보존했다. Native 조회/Input/재인증/fixture-only CAS writer 통합은 `artifacts/next-cms-cp320-native-green-retry.log`에 기록한다. 기존 최대 동작 수 fixture 30은 새 42개 논리 동작 수 식으로 변경했으며 최초 실패도 보존한다.

Stage의 쓰기 게이트는 닫혀 있다. 이 변경은 실제 계정 권한 변경이나 MariaDB 동시성 수용 검수가 아니다.
