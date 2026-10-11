# CMS 메뉴 권한 새로고침 (CP367)

관리자 메뉴 권한 화면의 현재 서버 설정을 명시적인 GET으로 새로 읽는 기능이다. 일반 쓰기 설정이 꺼져 있어도 조회할 수 있으며 새로고침 자체는 정책 변경 요청을 하지 않는다.

## 동작

- `AuthenticatedClientPermissions`에 한국어 새로고침 버튼, 진행 상태, 성공 및 고정 실패 안내를 연결한다. 기존 browser read transport의 `/api/cms/client-permissions` 경로만 사용한다. 일반 `writesEnabled: false`에서도 조회할 수 있다.
- 클릭 즉시 현재 검토·재인증 subtree를 제거하고 범위 epoch를 바꾼다. 이전 요청을 abort하고 accepted mutation receipt를 비운다. 재인증 비밀번호 제거는 현재 Confirmation의 unmount cleanup을 사용한다. 기존 local draft를 새로운 서버 권한표에 자동 재적용하지 않는다.
- 한 번의 새로고침만 진행한다. 진행 중 버튼을 비활성화하고 한국어 status와 aria-busy를 표시한다. 기존 요청이 abort를 무시해도 호출자 대기는 5초로 제한한다. 시간 초과 후 명시적인 새로고침은 가능하나 오래된 응답은 적용하지 않는다.
- 현재 서버에서 확인했던 actor ID와 label이 같은 엄격한 권한표만 적용한다. 소유 초기 props/frame, 전체 원본 fingerprint, epoch, 연결된 DOM과 abort를 다시 확인한다. 같은 source 객체가 제자리에서 변하면 해당 객체를 다시 신뢰하지 않고 정보를 비운다. 새로 검증된 source 객체 identity로 교체해야 복구된다. 조회 후에도 inert/연결 상태를 재검사한 뒤에만 현재 page와 cache를 함께 교체한다. malformed, 다른 actor, 제자리 변경, 범위 교체 및 unmount 이후 응답은 적용하지 않는다.
- AUTH_REQUIRED/FORBIDDEN은 이전 권한표와 대상 계정 정보를 비우고 로그인·권한 다시 확인 링크를 표시한다. 기타 조회 실패는 서버 원문 메시지 없이 고정 안내를 표시한다. 이전에 확인한 설정은 보존하되 성공적인 새 조회 전까지 저장 readiness를 제공하지 않는다. 실패한 조회를 빈 목록이나 최신 설정이라고 표시하지 않는다.
- IME 조합 또는 inert subtree에서 새로고침을 실행하지 않는다. 서버가 이미 완료한 정책 변경을 abort가 되돌린다고 주장하지 않는다. 새로고침 뒤 source DTO `canEdit: false`, 네이티브 권한, 일반 쓰기 게이트는 변경하지 않는다.

## 책임 경계

이 기능은 현재 CMS 메뉴 권한표를 다시 읽는 UI 흐름이다. source/native writer/Matrix/Editor/Workflow/Confirmation의 입력·권한·CAS 정책은 변경하지 않는다. 재인증 또는 저장 중 사용자가 새로고침하면 이전 작업의 결과를 현재 화면에 적용하지 않고 새 서버 조회 결과를 기준으로 시작한다. 조회 타임아웃은 원격 작업의 실제 종료 보증이나 전역 권한 snapshot 보증이 아니다.

## 검증

새 버튼이 없던 실제 기존 컴포넌트에서 17개 테스트가 RED였다. 이후 같은 source 객체의 제자리 변경을 리렌더만으로 새 서버 receipt로 받아들이던 추가 경계 1개도 RED로 확인하고 거절했다. 최종 전용 21개 테스트는 읽기 전용 설정에서 조회, 한 요청, spinner, 실제 Matrix/Workflow/Confirmation의 검토·비밀번호 제거, 저장 중 refresh abort, 권한 회수 후 wipe, 안전한 재시도, 다른 actor, 제자리 변경, unmount, ignored callback 5초와 늦은 응답을 검사한다. 합성 browser transport를 사용하며 Stage 데이터나 정책은 변경하지 않는다. Vitest는 `--maxWorkers=1`로 실행한다.
