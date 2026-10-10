# CP226 일정의 미저장 입력 이탈 보호

## 문제와 구현

기존 `ScheduleWorkspace`는 **목록으로** 버튼에서만 미저장 입력을 확인했습니다. 새로고침·탭 닫기·일반 문서 이동이나 로그아웃에서는 작성 중인 입력을 잃을 수 있었습니다.

현재 편집 권한이 있는 일정의 raw draft 6개 필드(제목·설명·시작·종료·장소·링크)를 저장된 owner의 `toDraft` 값과 비교합니다. 차이가 있을 때만 `beforeunload` listener를 등록합니다. 유효하지 않은 미완성 입력과 충돌/실패 후 보관한 입력도 보호하며, 목록·변경 없는 편집·아직 빈 새 일정에는 등록하지 않습니다. 정확한 원래 값으로 되돌리거나 검증된 저장이 성공하면 해제합니다. 날짜는 기존 한국시간 변환을 유지하고, 입력 비교를 위해 새로 정규화하지 않습니다.

현재 owner/source가 바뀌거나 권한이 철회되어 편집 데이터가 지워지면 listener도 해제됩니다. 기존 저장 generation·abort·current source·응답 ID/version/fields 검증과 mutationId/CAS/retry 계약은 그대로입니다. UI 보호는 서버 권한이나 저장을 수행하지 않습니다.

## 로그아웃과 작업 중재

기존 `EntryLogout`가 제공하는 hook을 일정 화면에 연결했습니다. dirty 입력이면 로그아웃 요청 전에 사용자에게 이탈 확인을 받습니다. 거절하면 요청 없이 입력을 유지합니다.

확인한 로그아웃이 진행 중일 때만 중복 브라우저 이탈 확인을 억제합니다. fieldset과 목록 복귀를 비활성화하며 refresh/open/change/save/preview에도 즉시 ref guard를 적용합니다. 일정 저장·목록 조회·IME 조합 중에는 로그아웃을 차단합니다. 로그아웃 실패 시 원래 입력과 이탈 보호를 복원하고, 성공 시 기존 고정 관리화면 이동을 사용합니다. `EntryLogout`나 서버/transport를 수정하지 않았습니다.

## TDD 증거

- 실제 기존 제품에서 신규 25개 중 23개 실패·2개 통과의 RED를 기록했습니다.
- 제품 구현 후 신규 25개가 통과했습니다. 각 raw 필드, exact reversal, 미완성 입력, 새 일정, 명시적 목록 복귀, 저장 성공/실패/401/403/409, owner 변경과 늦은 응답, 권한 철회, IME, 로그아웃 성공/실패와 요청 중재, StrictMode/unmount cleanup을 검증합니다.
- 관련 일정 workspace·달력·달력 통합·logout client와 함께 5개 suite, 140개 회귀 테스트가 통과했습니다. 전체 TypeScript `--noEmit --incremental false`도 exit 0입니다.

로그: `artifacts/next-cms-cp226-schedule-unsaved-exit-{red,green,related,typescript}.log`.

## 범위와 한계

소유 파일은 `apps/cms/src/components/ScheduleWorkspace.tsx`, 신규 `apps/cms/tests/schedule-unsaved-exit.test.tsx`, 이 문서 3개입니다. AGENTS와 설치된 Next client component 지침을 읽고 적용했습니다. CP220 팝업 파일과 기존 테스트, calendar/source/native/계약/gates는 변경하지 않았습니다. Git·Plane·stage·DB·S3·customer/index 쓰기는 없습니다.

검증은 Node 24.21.0·Vitest·jsdom의 synthetic 이벤트입니다. 브라우저 native 확인 대화상자나 실기 IME를 직접 검증했다는 증거는 아닙니다. 실제 확인 문구와 표시 여부는 브라우저 정책에 따르며 일부 모바일 종료/사용자 activation 없는 환경에서는 보장하지 않습니다. 새 Client Router 내부 이동 intercept는 추가하지 않았습니다. 보호 대상은 미저장 입력이며, 입력 변화 없는 상태 전환 저장의 이탈 정책은 새로 정의하지 않았습니다.
