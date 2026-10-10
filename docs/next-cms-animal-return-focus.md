# CP249 개체 상세·목록 키보드 복귀

## 제품 범위

MVP #42의 키보드 목록 → 올바른 개체 상세/편집 → 원래 목록 복귀를 연결한다. 기존 네 개 상태, 공개 위치, URL 필터와 offset, 현재 이름 수정 권한, 최신 목록 재조회는 그대로 사용한다. 전체 개체 상태 편집이나 새 native adapter 권한을 추가하지 않는다.

명시적으로 행의 상세 버튼을 누르고 정확한 UUID의 상세 조회가 성공하면 해당 개체 제목에 프로그램 초점을 준다. `목록으로`는 기존 필터와 페이지로 이동하며, 기존 캐시 대신 새로 조회한 목록에서 같은 UUID의 상세 버튼에 초점을 돌려준다. 이름 수정 후에도 이름 문자열 대신 UUID로 연결한다. 현재 목록에서 그 개체가 없어졌다면 이름 붙은 `개체 목록` 영역에 초점을 준다. 제목과 목록 영역의 `tabIndex=-1`은 일반 Tab 순서에 추가하지 않는다.

## 비동기·권한 경계

- 초기 SSR 상세, 필터 새 조회, 브라우저 이력 새 조회 자체는 자동으로 초점을 이동하지 않는다.
- 복귀 응답 대기 중 사용자가 다른 입력에 초점을 주면 그 선택을 보존한다.
- IME 조합, 이름 저장, 로그아웃 중에는 대기하던 초점 이동을 폐기한다.
- 상세 무효화, 계정/초기 자료/필터 scope 전환, 권한 거부, unmount는 이전 초점 대상을 폐기한다. 기존 AbortController/조회 세대 검증 이후 승인된 현재 자료에만 적용한다.
- dirty 이름 이동 확인을 취소하면 입력과 현재 초점이 유지된다.
- 행 DOM refs는 화면 메모리만 사용하며 브라우저 이력이나 저장소에 기록하지 않는다.

## 증거

`apps/cms/tests/animal-workspace-return-focus.test.tsx`에서 실제 React DOM focus를 확인한다. 최초 9개 중 5 FAIL / 4 PASS가 누락을 재현했다. 이후 이름 수정/UUID 재연결, StrictMode, fresh 응답 지연, 행 제거, 계정 전환, 401/403, dirty 취소, 다른 입력, 조합 이벤트, inert 로그아웃, 초기 receipt/필터 refresh를 검증한다. 외부 inert 경계의 별도 RED 1 FAIL / 13 PASS를 확보한 뒤 초점 대상의 현재 DOM/비활성 경계도 검증했다. 최종 신규 14개 및 관련 10개 suite 94개가 PASS(3.48초)이고 전체 TypeScript 검사가 exit 0이다.

로그:

- `artifacts/next-cms-cp249-animal-return-focus-red.log`
- `artifacts/next-cms-cp249-animal-return-focus-inert-red.log`
- `artifacts/next-cms-cp249-animal-return-focus-green.log`
- `artifacts/next-cms-cp249-animal-return-focus-typescript.log`

합성 조합 이벤트 검증은 실제 운영체제 IME 또는 실제 375/1440 브라우저 검증을 대신하지 않는다. 원격 요청, 고객 자료 변경, 새 API/권한 활성화는 하지 않았다.
