# CP425 — 권한 변경안의 계정 전환 보호

Plane MVP #48 (`6112f332-ca8d-4e2f-9646-ea4f06541c83`)의 관리자 선택 → 권한 입력 → 전후 검토 흐름에서, 대상 선택을 바꾸면 입력과 검토안이 확인 없이 사라졌습니다.

## 사용자 동작

- 변경한 권한이나 그 변경안의 검토가 남아 있으면 다른 계정 선택과 선택 해제 전에 “저장하지 않은 권한 변경이 있습니다. 다른 계정을 선택할까요?”를 확인합니다.
- 취소하면 기존 계정, 체크값, 변경 전후 검토가 유지됩니다. 수락하면 이전 입력을 폐기하고 새 계정의 현재 설정을 표시합니다.
- 변경 없음, 같은 계정 재선택, 명시적 변경 취소 뒤에는 확인하지 않습니다.
- 실제 확인 요청 중이나 한글 조합 중에는 대상 선택을 비활성화하고 이벤트 처리에서도 전환을 막습니다. 요청 취소 후에는 무시된 abort의 응답을 기다리지 않고 기존 입력으로 돌아갈 수 있습니다. 이는 서버 롤백을 뜻하지 않습니다.

## 정본과 권한 경계

- actor, receipt 객체, version, 정책, disabled, 확인 연결의 readiness/callback 또는 권한 scope가 바뀌면 이전 private 입력과 검토안을 즉시 폐기합니다. 사용자의 확인으로 이전 정본을 유지할 수 없습니다.
- dirty는 체크값 변경 시 동기적으로 알립니다. busy는 실제 요청의 소유 token과 abort에 묶입니다. 부모 callback은 현재 scope에만 적용되어 늦은 이전 cleanup이 새 상태를 바꾸지 못합니다.
- 확인 대화상자 뒤에도 receipt fingerprint, 현재 scope, busy/IME, DOM 연결 및 inert 상태를 다시 확인합니다.
- 기존 readonly 기본값, native 권한 검증, 재인증, mutation UUID, 요청 payload 및 쓰기 gate는 유지됩니다. 네트워크 요청이나 저장 권한을 추가하지 않습니다.
- 시험의 composition 이벤트는 실제 OS IME 시험을 대체하지 않습니다.

## 증거

실제 제품 컴포넌트와 credential workflow를 사용한 최초 5개 시험이 모두 실패했습니다. 로그: `artifacts/next-cms-cp425-target-red.log`. 수정 후 대상 전환 취소/수락, 선택 해제, 검토 보존, authority 변경, inert, StrictMode, 실제 pending 요청 및 취소 후 늦은 결과를 검증합니다. 모든 Vitest 실행은 `--maxWorkers=1`입니다.

기존 `permission-matrix-local-review.test.tsx`의 대상 변경 시 폐기 시험 한 건은 명시적 확인 수락으로 전환한 뒤 기존 폐기 assertion을 유지했습니다.

추가 실제 RED: 조합 중 확인 연결 readiness가 바뀌면 이전 composition lock이 남아 계정 선택이 영구 비활성화됐습니다. readiness와 callback도 scope에 묶어 이전 잠금과 변경안을 폐기합니다. `artifacts/next-cms-cp425-readiness-red.log`.
