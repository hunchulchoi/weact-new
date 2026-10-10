# CP304 — 권한 초안과 전후 검토 연결

신규 `ClientPermissionEditor`는 CP300 입력과 CP299 검토를 실제 한 흐름으로 연결합니다. 기존 read receipt의 `canEdit:false`를 수정하지 않으며 비밀번호/API/네이티브 저장/권한 부여는 구현하지 않습니다.

## Props

`{currentPage: ClientPermissionsPage, targetId: number, scopeToken: unknown, authorityEpoch: number, enabled?: boolean, onConfirm?: (patch: ClientPermissionPatch, proof: ClientPermissionReviewProof) => void | Promise<void>}`.

`enabled` 기본 false. 서버 read DTO가 실제 개발자 정책 읽기 모드에서 발급된 경우에만 상위 화면이 제공해야 합니다. 이 컴포넌트는 이름이나 콘텐츠 CRUD로 개발자 역할을 추론하지 않습니다. 클라이언트 부모에서 callback을 생성하며 서버 컴포넌트에서 함수 props를 직렬화하지 않습니다.

## 사용자 흐름

1. 현재 target의 tracked 9메뉴·독립 계정 추가/삭제 위임을 편집합니다. N/A는 고정이고 논리 변화가 없으면 검토를 누를 수 없습니다.
2. ‘변경 내용 검토’에서 실제 변경 전후 표를 표시합니다. 초안은 숨기고 inert 처리하여 기존 checkbox 이벤트가 검토 도중 제안을 바꾸지 않습니다.
3. ‘편집으로 돌아가기’는 실제 입력을 유지하고 동일 입력의 재검토를 허용합니다. 이 연결을 위해 승인된 기존 `ClientPermissionDraft.reviewResetToken?`를 좁게 추가했습니다. 토큰 변화는 consumed/reviewed 상태만 초기화하고 값·dirty·현재 source/권한 guards는 유지합니다. 재검토는 새 UUID를 생성하며 중복 클릭은 계속 한 번만 소비합니다.
4. `onConfirm`이 없으면 ‘로컬 검토만 가능합니다. 권한은 저장되지 않습니다.’를 표시하고 확인 버튼을 비활성화합니다. 편집 복귀는 가능합니다.
5. callback이 있으면 기존 검토가 현재 patch6와 actor/version/target/epoch proof를 전달합니다. 응답 값으로 저장 성공을 만들지 않습니다. 실패는 원래 제안/UUID를 보존하고 명시 재확인을 허용합니다.

화면의 ‘저장 기능은 아직 연결되지 않았습니다.’ 안내는 현재 제품 범위를 명확히 합니다. 확인 상태는 변경안 검토/전달 상태이며 정책 저장 완료가 아닙니다. 후속 실제 쓰기 연결 시 부모/네이티브의 인증·재인증·CAS·논리값 차이만 merge·감사·receipt 검증이 필요합니다.

## 범위와 경계

- actor/source receipt/version/target/epoch/scope 변화에서 이전 proposal과 입력을 즉시 폐기합니다. scope가 교체되었는데 receipt 객체만 재사용되면 이전 정책을 표시하지 않고 새 receipt를 요구합니다.
- 비활성/자기 대상/no-op를 차단합니다. 이전 DOM/콜백, unrendered source mutation, unmount, inert/aria-disabled, IME, pending 중복 및 pending 취소를 거부합니다.
- callback 진행 중 source를 바꾸면 늦은 완료/실패가 새 대상에 나타나지 않습니다. 이미 외부 부모 callback에 위임한 부수효과의 rollback/abort는 이 컴포넌트의 역할이 아니며, 실제 저장은 다시 현재 서버 권한을 확인해야 합니다.
- readonly 기본 호출은 유지합니다. globals/서버/API/서버 flags/cookie/password/기존 readonly 매트릭스는 바꾸지 않습니다. 공식 녹색 #146d63과 500px 이하 레이아웃을 사용합니다.

## 증명

실제 missing component RED 후 제품을 작성하고, 취소→입력 보존→재검토의 실제 disabled 문제를 통합/직접 테스트로 RED 재현했습니다. 승인된 토큰 reset으로 GREEN을 확인했습니다. Node 24.21.0 결과는 `artifacts/next-cms-cp304-permission-editor-*.log`에 보관합니다. OS IME/실제 서버 정책 저장/Stage는 시험하지 않았습니다.
