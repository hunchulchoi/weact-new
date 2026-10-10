# CP317 — 전체 관리 메뉴 12개 권한 표시·변경안 검토

## 잠긴 카탈로그

기존 순서 `about`, `volunteer`, `donate`, `stories.intro`, `stories.rescue`, `stories.animal_updates`, `stories.press`, `stories.notice`, `stories.report`를 보존하고 뒤에 `adopt`, `popups`, `schedules`를 append합니다. 리소스 ID는 공개 URL·표시 이름·역할에서 추론하지 않습니다. shared `clientPermissionResourceType(id)`는 page/stories/animals/management를, `clientPermissionIsPage(id)`는 기존 4개 page 여부를 반환합니다. unknown ID는 고정 오류로 거절합니다.

| 추가 ID | 한국어 메뉴 | type | 표시·변경안 대상 |
| --- | --- | --- | --- |
| adopt | 개체 관리 | animals | 조회·추가·수정·삭제 |
| popups | 팝업 관리 | management | 조회·추가·수정·삭제 |
| schedules | 일정 관리 | management | 조회·추가·수정·삭제 |

표시 이름은 검증된 native receipt 값을 유지합니다. `adopt`는 비공개 개체 관리 권한입니다. 공개 ‘가족을 기다려요’는 공개 상태 필터의 별도 영역이라는 안내를 정책 표 아래 제공합니다. public visibility나 domain axes가 CRUD 설정에서 새로 부여되지 않습니다.

page N/A는 `about`, `volunteer`, `donate`, `stories.intro`의 create/delete에만 적용합니다. 새 animals/management의 네 작업에는 기존 allow/deny/unset 저장 상태를 표시하고 boolean proposal로 검토할 수 있습니다. 관리 메뉴를 page처럼 취급하여 create/delete를 N/A로 만드는 기존 분류는 제거합니다.

## 실제 제품 연결과 보호

매트릭스, 로컬 입력, 전후 확인, 입력→확인 wrapper 모두 같은 카탈로그 길이·타입 helper를 사용합니다. exact 12 resource/각 대상 12 row를 요구하고 이전 9개 partial receipt, 순서 변경, 누락, unknown row/type, 허위 N/A를 거절합니다. 서버·네이티브 adapter도 별도 체크포인트에서 이 exact shape로 맞춰야 합니다. 예전 응답에 새 메뉴의 허구 권한을 채우거나 자동 fallback하지 않습니다.

12개 정책을 한 proposal에 담고 신규 관리 CRUD 변경을 실제 전후 표로 표시합니다. 취소 후 입력·재검토, disabled/self 대상 전체 거절, source/actor/version/epoch/target/same-object mutation guard, captured callback, IME/inert, dirty/no-op, 논리적으로 같은 unset 보존과 page N/A를 유지합니다. 표시된 policy는 실행 권한이 아니며 `canEdit:false`는 그대로입니다. 기존 로컬 검토 연결의 확인 버튼은 callback 없을 때 비활성입니다. 비밀번호/API/role/cap/write gate/실제 native policy 저장을 이 UI 변경으로 추가하지 않습니다.

기존 공식 #146d63/500px CSS와 표의 수평 스크롤을 재사용합니다. 새 고정 sticky 도구나 별도 권한 타입 모델은 만들지 않습니다. 실제 OS IME·고객 계정·DB·Stage·정책 저장은 시험하지 않았습니다.

## TDD 증거

literal 12-menu fixture가 실제 기존 매트릭스에서 거절되는 RED를 먼저 확인했습니다. `artifacts/next-cms-cp317-permission-catalog-red.log`는 16 FAIL / 21 PASS입니다. 새12 렌더, 관리CRUD 변경/확인, N/A 거절, shared type/unknown ID, 예전9 receipt 폐기와 기존 회귀는 `next-cms-cp317-permission-catalog-{green,related,typescript}.log`에 기록합니다. source/server-input/native의 변경은 별도 소유자가 담당합니다.

최종 관련 검증은 Node 24.21.0 `vitest run`으로 UI/서버 입력·읽기/SSR/계정 표시 13 suites를 함께 실행하여 **425 PASS**를 확인했습니다(`next-cms-cp317-permission-catalog-related.log`, 4.48s). 소유 UI/공통 helper는 6 suites **184 tests**이며 기존 147개에서 새 카탈로그/연결/거절/교체 37개를 추가했습니다. 전체 TypeScript는 `next-cms-cp317-permission-catalog-typescript.log`의 exit 0입니다. 12개 메뉴의 런타임 권한·저장/재인증 정본은 기존 native policy와 후속 adapter가 판단하며 이 UI가 권한을 부여하지 않습니다.
