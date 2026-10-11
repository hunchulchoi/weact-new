# CP363 메뉴 권한 검토와 비밀번호 확인 연결

## 실제 화면 연결

`ClientPermissionWorkflow`는 기존 `ClientPermissionEditor`의 비밀번호 없는 검토 콜백을 CP361 `ClientPermissionConfirmation`에 연결한다. 검토 당시의 전체 권한표와 exact patch만 복사하여 고정한다. 현재 권한표의 `canEdit:false`는 바꾸지 않는다. 준비 여부는 부모의 연결 상태이며 네이티브 저장 권한이나 쓰기 gate를 뜻하지 않는다.

검토 후 비밀번호 확인 화면이 활성화되면 기존 Editor를 mount 상태로 보존하면서 hidden/inert로 차단한다. 이전 checkbox와 검토 버튼으로 변경안을 바꿀 수 없다. 취소 시 기존 검토로 돌아가며, **편집으로 돌아가기**를 누르면 원래 변경안을 유지한 채 다시 편집·검토할 수 있다. 서버 처리 중 취소는 확인 컴포넌트가 소유한 signal을 중단한 뒤 화면을 복구한다. 서버 변경 취소나 rollback을 주장하지 않는다. 늦은 처리 결과는 화면에 반영하지 않는다.

비밀번호는 workflow state·검토 snapshot·patch·완료 콜백·로그에 보관하지 않는다. 실제 확인 컴포넌트가 비밀번호를 받아 현재 callback과 signal에만 전달하고 지운다. Workflow는 callback의 입력이 고정한 patch와 같으며 password 외 추가 필드가 없는지 확인한다. 실제 네이티브 전송은 Root의 후속 runtime/BFF 연결이 담당한다. 직접 fetch와 자동 재시도는 없다.

## 현재 문서와 callback 경계

전체 source page identity/내용, actor, target, version, scopeToken, authorityEpoch, ready 및 callback identity를 재확인한다. 이 경계가 바뀌면 이전 credential frame을 폐기하고 이전 callback을 차단한다. 비활성/self target, 잘못된 catalog/N/A 변경, 무변경 제안은 확인하지 않는다. 원래 JSON key 순서가 달라도 검증된 권한표의 값이 같으면 허용한다.

현재 frame당 한 flight만 허용한다. 이 workflow를 통해 성공한 현재 flight의 검증된 결과가 있어야 완료 콜백을 한 번 전달한다. 결과는 exact 6필드이며 현재 actor/target/mutationId, 새 version, 변경 순서·필드·변경안과 일치한다. 다른 credential frame의 취소/완료/전송 callback이 새 검토를 건드리지 못한다. password IME 중에는 전달을 차단하면서 입력을 보존하며, 현재 reviewed와 callback identities는 불필요한 rerender로 바꾸지 않는다.

`PermissionMatrixWorkspace`는 optional `ready=false`, `onConfirm`, `onComplete`를 추가했다. `allowDraftReview=true`만으로는 기존 로컬 Editor 경로를 유지한다. 준비 상태와 callback이 모두 있는 경우에만 Workflow를 사용한다. 기본 읽기 전용 안내와 동작은 그대로이며 연결된 모드는 검토·비밀번호 확인 안내를 제공한다.

## 소유와 검증

변경 파일은 네 개다.

- 신규 `apps/cms/src/components/ClientPermissionWorkflow.tsx`
- 신규 `apps/cms/tests/client-permission-workflow.test.tsx`
- 기존 `apps/cms/src/components/PermissionMatrixWorkspace.tsx`
- 이 문서

기존 Editor/ChangeReview/Confirmation 자체는 이 작업에서 변경하지 않았다. Root가 기존 Editor에 `confirmationReady` optional prop을 추가했고, Workflow는 준비 상태와 callback이 모두 있을 때 이 값을 전달한다. 기본 문구는 그대로이고 준비된 모드는 검토 뒤 내 비밀번호로 확인한다고 안내한다.

`artifacts/next-cms-cp363-permission-workflow-red.log`에 missing-module 실제 RED를 기록했다. `integration-red.log`에는 실제 Confirmation의 처리 중 취소 복귀 RED, `old-frame-red.log`에는 이전 credential callback이 다음 검토를 지우는 실제 RED를 기록했다. 실제 Editor와 Confirmation을 함께 렌더한 합성 DOM 검증이며, 네이티브 저장·실제 계정 변경·OS IME·Stage 검증으로 주장하지 않는다.

모든 Vitest 실행은 `--maxWorkers=1`이다. 최종 자체 32개, 관련 7 suites/265 tests와 전체 TypeScript 검사가 통과했다. `related-final.log`, `typescript-final.log`에 재검증 결과를 기록한다. 실제 비밀번호 확인 컴포넌트의 IME/입력 보존/취소/완료도 포함한다. native/BFF/runtime/환경/gate/DB/S3/Git/Plane 변경은 수행하지 않았다.
