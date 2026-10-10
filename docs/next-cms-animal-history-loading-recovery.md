# CP229 개체 상태 이력의 로딩 실패 회복

## 실제 결함과 제품 변경

기존 `AnimalStateHistory`는 `fetch`와 `response.json()`을 무기한 기다렸습니다. 응답 헤더 또는 본문이 멈추면 로딩 안내와 비활성 이력 버튼이 계속 남아 사용자가 다시 조회할 수 없었습니다.

사용자의 명시적 조회 한 번에 헤더·전체 본문 읽기·검증까지 포함하는 15초 제한을 적용했습니다. fetch가 abort를 무시해도 별도 Promise 경계가 대기를 종료하며, 실패 안내와 **다시 불러오기** 버튼을 복원합니다. 브라우저 요청을 abort하고, 읽는 중인 stream의 cancel과 lock 해제는 비차단 cleanup으로 처리합니다. cancel promise 자체가 끝나지 않아도 재시도 회복을 막지 않습니다.

본문은 최대 512KiB까지 읽고 UTF-8을 엄격하게 해석한 뒤 기존 exact owner/version/이력 DTO 검증을 적용합니다. 응답 MIME은 JSON이어야 합니다. 50건 × 500 Unicode scalar 이유가 WordPress JSON에서 surrogate escape로 전송되는 약 306KB 경계도 잘라내지 않고 보존합니다. 오류의 원문·부분 JSON·내부 정보를 화면에 표시하지 않습니다.

## 유지한 권한과 현재 대상 경계

기존 animal UUID/version/generation 검증과 고정 GET·동일 출처 cookie·no-store·redirect 거절 정책을 유지했습니다. owner/version 변경과 unmount는 기존 요청을 취소하고 timeout도 제거합니다. 시간 초과 후 늦게 도착한 이전 응답을 새 조회 결과나 현재 권한 오류로 적용하지 않습니다.

현재 요청의 401/403은 기존대로 부모 workspace에 통지하여 private 자료를 지우고 재시도를 숨깁니다. 409도 같은 version으로 재시도하지 않고 상세를 다시 열도록 안내합니다. 이력 조회는 읽기 전용이며 UI 제한은 native 권한 검사를 대체하지 않습니다.

## TDD와 범위

신규 15개 테스트에서 실제 기존 화면의 RED 8개 실패·7개 통과를 기록했습니다. 제품 수정 후 15개가 통과했습니다. ignored-abort fetch·stalled body·끝나지 않는 cancel·헤더/본문의 누적 시간·늦은 200/401/403·독립 재시도·owner 변경·unmount·과대 본문·잘못된 UTF-8/MIME·최대 escaped Unicode corpus·현재 권한 오류를 검증했습니다.

기존 개체 상태 이력·개체 workspace와 함께 3개 suite, 54개 테스트가 통과했습니다. 전체 TypeScript `--noEmit --incremental false`도 exit 0입니다. 설치된 Next client component 지침과 AGENTS를 적용했습니다.

소유 파일은 기존 `apps/cms/src/components/AnimalStateHistory.tsx`, 신규 `apps/cms/tests/animal-history-loading-recovery.test.tsx`, 이 문서입니다. 다른 workspace·Popup/Schedule·NativeSearch·native/source/계약/gates와 기존 테스트는 변경하지 않았습니다. Git·Plane·stage·customer·DB/S3/index 쓰기는 없습니다.

로그는 `artifacts/next-cms-cp229-history-loading-{red,green,related,typescript}.log`입니다. Node 24.21.0·Vitest·jsdom synthetic fetch/stream 검증으로 실제 서버 장애나 브라우저 네트워크를 직접 재현했다는 주장은 아닙니다. 15초 제한은 클라이언트의 대기를 끝내며, 서버가 이미 시작한 작업의 중단을 보장하지 않습니다.
