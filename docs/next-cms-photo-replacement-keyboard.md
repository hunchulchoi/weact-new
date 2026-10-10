# CP217 사진 교체 패널의 키보드 닫기

## 실제 결함과 제품 수정

`SelectedPhotoReplacement`에서 **사진 교체 닫기**를 누르면 포커스가 있던 버튼이 DOM에서 제거되지만 여는 버튼으로 포커스를 돌려 주지 않았습니다. 패널 내부에서 Escape도 처리하지 않아 키보드 사용자가 열려 있는 교체 패널과 진행 중인 사진 목록을 닫기 어려웠습니다.

명시적 닫기와 Escape가 패널·오류를 닫고, 현재 DOM에 연결된 사용 가능한 **선택한 사진 교체** 버튼으로 포커스를 돌려 주도록 수정했습니다. 읽던 `DocumentMedia`가 unmount되면서 기존 AbortController가 취소되며, 늦은 결과는 기존 방식으로 무시됩니다. 닫기는 `onReplace`를 호출하지 않으므로 선택된 사진 identity·ALT·caption·대표 사진·본문을 변경하지 않습니다.

## 상태 경계

- Escape는 해당 교체 패널 안에서만 처리합니다. 정상적으로 처리한 Escape는 preventDefault/stopPropagation하여 상위 인터페이스까지 동시에 닫히지 않게 합니다.
- `isComposing`, IME 호환 `keyCode = 229`, 이미 defaultPrevented된 이벤트와 `[inert]` 경계의 Escape는 소비하지 않습니다. 다른 키도 처리하지 않습니다.
- 포커스 대상이 제거되었거나 disabled/inert이면 복원을 시도하지 않습니다.
- 권한/IME/busy 때문에 기존 `enabled`가 철회되는 effect는 그대로 유지하며 새로 포커스를 강제로 가져오지 않습니다. 새 authority나 mutation 권한을 부여하지 않습니다.
- 기존 BlogEditor의 owner/version/선택 node별 key와 실제 `onReplace` helper 검증은 변경하지 않았습니다. 이 변경이 그 경계를 대신한다고 주장하지 않습니다.
- 실제 사진 교체 성공 후의 편집기 selection/focus 동작은 이번 수정 대상이 아닙니다. 명시적 취소와 Escape로 닫는 흐름만 수정했습니다.

## TDD 및 범위

신규 8개 behavioral 테스트에서 실제 기존 동작이 5개 실패·3개 성공하는 RED를 기록한 후 모두 GREEN으로 전환했습니다. Escape/Enter 닫기와 포커스, 요청 abort와 무시된 늦은 응답, 새로 열 때 이전 오류 없음, 기존 item 원형 전달, IME/inert/defaultPrevented 경계, 부모 Escape 중복 처리 방지, 권한 철회 시 사용자 포커스 보존을 검증했습니다.

기존 selected-photo replacement UI와 실제 교체 helper를 포함한 3개 suite·35개 테스트가 통과했고, 전체 `tsc --noEmit --incremental false`도 통과했습니다. 다른 lane 테스트의 타입 진단은 소유자가 수정한 후 재검사했으며 해당 파일을 이 작업에서 수정하지 않았습니다.

`SelectedPhotoReplacement.tsx`, 신규 `selected-photo-replacement-keyboard.test.tsx`와 이 문서만 소유합니다. BlogEditor, PendingMediaUploads, DocumentMedia, source/native/gates, 업로드·저장·삭제 경로와 기존 테스트는 수정하지 않았습니다. 기존 `apps/cms/AGENTS.md`와 설치된 Next use-client 지침을 적용했습니다.

로그: `artifacts/next-cms-cp217-photo-replacement-keyboard-{red,green,related,typescript}.log`.

검증은 Node 24.21.0·Vitest·jsdom과 synthetic fetch/KeyboardEvent입니다. 실제 IME 장치·브라우저·500px 시각 검증을 완료했다고 주장하지 않습니다. 고객 자료/DB/S3/서버 쓰기·stage 실행·Git/Plane 변경은 없습니다.
