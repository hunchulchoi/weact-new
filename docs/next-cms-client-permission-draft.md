# CP300 클라이언트 권한 로컬 입력

## 구현 범위

`ClientPermissionDraft`는 검증된 `ClientPermissionsPage`의 현재 클라이언트 한 명을 선택한 상태에서 메뉴별 조회·추가·수정·삭제 및 계정 추가·삭제 위임을 로컬 체크박스로 편집합니다. 공개된 읽기 계약 `canEdit: false`는 유지됩니다. 독립 `enabled`는 이 컴포넌트의 로컬 입력·검토 허용 여부이며 실제 저장 권한이 아닙니다. 기본값은 false입니다. 현재 읽기 전용 런타임에 이 편집기를 연결하지 않았습니다.

새 파일은 컴포넌트, CSS, 전용 테스트, 이 문서 4개입니다. 네트워크 요청, 비밀번호 입력, 저장 콜백, 브라우저 저장소, 네이티브 등록 또는 gate 변경은 없습니다.

## 입력과 검토

- props: `currentPage`, `targetId`, `scopeToken`, `authorityEpoch`, 선택적 `enabled`/`busy`, `onReview`, 선택적 `onDirtyChange`.
- page는 exact 9개 정렬된 자원과 bounded 클라이언트 목록을 검사합니다. 예상하지 않은 필드/프로토타입, 손상된 SHA 버전, 잘못된 대상·상태·순서·N/A 및 개발자 actor가 클라이언트 목록에 포함된 모순된 projection는 비공개 내용을 표시하지 않고 거절합니다.
- 저장 상태 allow만 true이며 deny/unset은 false입니다. 안내 페이지 4개의 추가·삭제는 변경 불가능한 ‘해당 없음’이고 patch 값은 false입니다.
- 변경을 취소하면 현재 저장 baseline으로 복원합니다. 논리 boolean 차이가 없는 입력은 검토를 호출하지 않습니다. unset을 체크 후 다시 해제한 경우도 변경 없음입니다.
- 명시적으로 ‘변경 내용 검토’를 누를 때만 UUID4와 exact 6필드 `ClientPermissionPatch`를 만듭니다. proposal은 원본 receipt와 분리된 복사본이며 비밀번호가 없습니다. proof는 actorId/version/targetId/authorityEpoch입니다.
- 같은 입력의 중복 클릭은 동기적으로 차단합니다. 이후 로컬 입력이 바뀌면 새 검토가 가능합니다. 검토는 저장이 아니며 재인증·최신 권한·네이티브 원자적 저장은 후속 부모 흐름이 담당합니다.
- native 후속 merge는 같은 effective boolean의 raw presence/value를 보존해야 합니다. 전체9 map을 전달한다고 unset을 deny로 일괄 재작성하거나 unknown/publish metadata를 제거하는 계약이 아닙니다.

## 현재 범위와 이탈

actor/target/조회 sourceToken/버전 또는 선택한 저장정책 변경 시 입력을 초기화합니다. 동일 receipt 객체를 다른 sourceToken으로 재사용하면 숨기고 새 receipt를 요구합니다. 동일 actor의 권한철회(enabled=false)와 authorityEpoch 변경은 로컬 입력을 보존하되 검토를 차단합니다. 비활성 대상, busy, 조합 입력, inert/aria-disabled, 분리된 DOM, unmount 및 이전 props 이벤트는 입력/검토를 차단합니다. dirty 안내는 부모의 로컬 이탈 보호를 위한 것이며 저장 성공 증명이 아닙니다.

기본 체크박스/fieldset/legend, 한국어 label, focus-visible, 최소44px 컨트롤과 500px 이하 단일 열을 제공합니다. 테스트는 jsdom 합성 이벤트/React 상태 검증이며 실제 OS IME·고객 계정·stage 저장 검증으로 주장하지 않습니다.

## TDD 증거

새 모듈이 없는 실제 import 실패 RED를 기록하고 구현했습니다. 추가 행동 검증에서 권한철회 입력의 disabled 속성, owner 전환 후 이전 컨트롤 이벤트, source receipt 재사용 복구 7개 RED를 재현하여 수정했습니다. dedicated/related/type 로그는 `artifacts/next-cms-cp300-draft-*.log`에 있습니다. 기존 API/native/customer 데이터/DB/S3/Git/Plane 쓰기는 없습니다.

최종 신규 37개 및 관련 5개 suite 총232개 PASS, whole `tsc --noEmit --incremental false` PASS입니다. 모순된 self-target receipt 및 같은 객체의 render 후 버전 변경도 각각 실제 1개 RED를 기록한 뒤 수정했습니다. 검토 callback은 실행 직전 현재 receipt bytes와 authorityEpoch를 다시 검사합니다. 같은 draft의 batched 중복 클릭도 한 번만 전달됩니다.
