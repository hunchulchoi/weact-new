# CP220 팝업의 미저장 입력 이탈 보호

## 실제 문제와 수정

기존 `PopupWorkspace`는 **목록으로** 버튼에서만 미저장 입력을 확인했습니다. 새로고침·탭 닫기·일반 문서 이동에서는 작성 중인 제목·문구·기간·버튼 입력을 그대로 잃을 수 있었습니다.

편집 가능한 현재 draft와 그 팝업의 저장된 owner를 비교해 차이가 있을 때만 `beforeunload`를 등록합니다. 목록·변경 없는 편집·아직 빈 새 팝업에는 등록하지 않습니다. 원래 값으로 되돌리거나 검증된 저장이 성공하면 해제합니다. 저장 실패/409로 보관 중인 입력과 유효하지 않은 미완성 입력도 보호합니다. 기존 **목록으로**의 raw draft 비교·동의 흐름은 유지했습니다.

브라우저 이탈 확인은 저장을 수행하지 않습니다. 문구와 표시 여부는 브라우저 정책에 따르며, 일부 모바일 앱 종료나 activation 없는 환경에서는 확인을 보장할 수 없습니다. 새 Client Router 전용 내부 이동 intercept를 추가한 것은 아닙니다. 현재 화면의 일반 `<a>` 문서 이동과 reload/close용 기본 이탈 요청입니다.

## 로그아웃과 요청 중재

이탈 listener 때문에 성공한 로그아웃의 이동이 다시 막히면 private draft가 화면에 남을 수 있습니다. 기존 `EntryLogout`의 지원 hook을 팝업 화면에서 연결해 다음 경계를 유지합니다.

- dirty 입력이 있으면 로그아웃 POST **전에** 사용자에게 이탈 확인을 받습니다. 거절하면 요청을 보내지 않고 입력을 유지합니다.
- 승인된 로그아웃 진행 중에는 `beforeunload`의 중복 확인을 억제합니다. 입력 fieldset과 목록 복귀를 비활성화하고, save/refresh/open/change/preview의 즉시 ref guard로 새 작업을 실행하지 않습니다.
- 팝업 저장/조회 또는 IME가 진행 중이면 로그아웃을 실행하지 않습니다. React render 전 연속 handler도 기존 `pending`/composition ref로 차단합니다.
- 로그아웃 실패 시 입력은 유지되고, 이탈 확인과 편집 가능 상태를 복원합니다. 완료 시 기존 fixed admin navigation을 유지합니다. `EntryLogout`와 transport/server 자체는 수정하지 않았습니다.

현재 initialPage/source가 바뀌거나 401/403으로 기존 private draft가 지워지면 listener도 해제됩니다. 이전 save의 abort·generation/source fence와 mutationId/CAS/retry 방식은 변경하지 않았습니다. UI 이탈 확인이나 그 해제는 서버 권한을 부여하지 않습니다.

## TDD와 소유 범위

1. browser-exit 보호가 없는 실제 기존 화면에서 RED 13개·기존 성공 2개를 기록했습니다.
2. 첫 listener 연결 뒤 기존 logout과 상호작용을 별도 RED 3개로 재현했습니다. 서버 요청 전 확인, 중복 확인 억제, 진행 중 요청 중재를 구현한 후 신규 19개가 통과했습니다.
3. synthetic `beforeunload` 이벤트, 실제 기존 `EntryLogout` 요청 helper와 mock fetch, validated save success/failure/401/403, current owner 교체와 늦은 결과, 모든 draft 필드·exact reversal·명시적 discard·unmount cleanup을 검증합니다. 브라우저 native dialog를 직접 실행하거나 실기 IME를 검증했다는 증거는 아닙니다.

소유 파일: 기존 `PopupWorkspace.tsx`, 신규 `popup-unsaved-exit.test.tsx`와 이 문서입니다. AGENTS와 설치된 Next client component 지침을 적용했습니다. ScheduleWorkspace/calendar/overview, 기존 테스트, source/native/계약/gates, DB/S3와 서버 저장 경로는 수정하지 않았습니다. 이번 보호는 미저장 **입력** 범위이며, 필드 변화 없는 상태-only 저장의 이탈 정책을 새로 정의한 것은 아닙니다.

로그: `artifacts/next-cms-cp220-popup-unsaved-exit-{red,logout-red,green,related,typescript}.log`.

최종 관련 회귀는 신규 이탈 보호·기존 팝업 workspace/exposure/overview·logout client의 5개 suite, 109개 테스트가 통과했습니다. 전체 TypeScript `--noEmit --incremental false`도 exit 0입니다.

검증은 Node 24.21.0·Vitest·jsdom의 synthetic 환경입니다. fixture/customer/server 쓰기, stage 실행, Git/Plane 변경은 없습니다.
