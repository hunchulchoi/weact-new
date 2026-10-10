# CP261 팝업 저장 충돌 비교와 입력 유지

## 사용 흐름

MVP #67 팝업 편집의 기존 409 처리는 입력 보관과 저장 차단까지만 제공했다. 목록을 재조회하고 다시 열려면 사용자가 입력을 수동 복사해야 했다.

**최신 팝업과 비교**는 기존 고정 `/api/cms/popups` GET만 사용한다. 현재 반환된 목록에 같은 UUID의 팝업이 있어야 하며, 최신 edit 권한과 더 큰 저장 가능 버전이 필요하다. 새 endpoint/임의 URL이나 목록 밖 대상을 추정하지 않는다. 없는 대상, 같은/이전 버전, successor가 없는 MAX_SAFE_INTEGER 버전은 입력을 유지하며 거절한다.

비교 화면은 제목·안내 문구·노출 시작·종료·버튼 이름·버튼 링크의 최신 저장 값과 내 raw 입력을 보여준다. 문구의 줄바꿈·공백을 보존하고 링크도 텍스트로 표시한다. 최신 수정 시각은 따로 표시하며 수정자를 만들어 표시하지 않는다. 예약/노출 중/종료 상태는 반환된 서버 asOf 기준이다.

**내 입력을 유지하여 다시 편집**과 명시적 확인 후 최신 레코드를 편집 기준으로 채택한다. raw draft 6개 값은 그대로 유지하며 이 시점에 저장하지 않는다. 다음 실제 저장에서 사용자가 상태를 선택하면 최신 버전과 새 mutationId로 기존 저장 API를 호출한다. 비교 닫기/확인 거절은 이전 버전과 입력을 유지한다. 닫기는 비교 버튼, 채택은 제목 입력으로 포커스를 돌린다.

## 실패와 권한

- 기존 canonical validator로 최신 기간 쌍·enabled 기간 필수·종료 이후·최대366일·버튼 이름/URL 쌍·plain 문구를 검증한다. 잘못된 응답을 기준으로 채택하지 않는다. 내 미완성 입력은 자동 수정하지 않고 기존 저장 입력 검증에 맡긴다.
- 503·네트워크 장애·시간 초과처럼 저장 여부가 불확실한 응답에는 비교 복구를 열지 않는다. 기존 **같은 요청 다시 시도**는 정확한 원래 payload/mutationId를 유지한다. 새 UUID는 명시적 409 복구 이후 사용자가 새 저장을 할 때 생성한다.
- GET은 기존45초 요청 제한/응답2MiB/MIME·UTF-8/JSON 검증을 재사용한다. 비교 실패는 입력을 유지하고 GET 재시도를 허용한다.
- owner/source/actor/generation을 조회 전후 확인하고 늦은 응답을 무시한다. actor/source 변경과 unmount는 이전 요청을 abort한다. 비교 중 중복 요청·입력 변경·저장·목록 이동·로그아웃을 막는다.
- IME/inert/busy와 현재 편집 권한을 조회·채택 전에 검사하고, 확인 대화상자가 반환된 뒤 동일 owner/source/generation·입력·권한을 다시 검사한다.
- 401/403 및 최신 edit 권한 철회는 private 편집·비교 데이터를 제거한다. 새 기준의 stop/create 권한은 최신 page 그대로 사용하며 만들어 부여하지 않는다.
- 비교 결과는 그 GET 당시 상태이며 지속 grant/저장 lease가 아니다. 이후 실제 저장의 기존 native 권한/CAS가 다시 현재 상태를 검사한다. 자동 병합·자동 덮어쓰기 저장이나 쓰기 gate 활성화는 없다.

## TDD 증거와 범위

기존 제품에서 신규20건 중19건은 비교 기능 부재로 RED, 기존503 동일요청 재시도1건은 PASS였다. 구현 후 기간/버튼/문구·현재 서버 asOf·미완성 입력 회귀를 추가해 신규31건 PASS다. 팝업 목록·기간 보기·시간·이탈 보호와 일정 충돌/편집/이탈 보호를 포함한10개 suite270건 PASS, 전체 TypeScript `--noEmit --incremental false` exit0, diff check0이다.

로그: `artifacts/next-cms-cp261-popup-conflict-{red,green,related,typescript}.log`.

소유 파일은 `PopupWorkspace.tsx`, `popup-workspace.css`, 신규 `popup-conflict-recovery.test.tsx`, 이 문서4개다. Schedule/Animal/Blog/API/native/cms.ts를 수정하지 않았다. Git/Plane/stage/DB/S3/고객 자료/외부 쓰기를 수행하지 않았다. 운영 팝업 정본·실제 공개 사이트 노출 완료로 확장하지 않는다.

검증은 Node24.21.0·Vitest/jsdom의 합성 이벤트/응답이며 실제 고객 저장, OS IME, 브라우저 native 확인창 검증의 증거가 아니다.
