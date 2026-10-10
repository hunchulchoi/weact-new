# CP129 일정관리 월별 달력

MVP #68. 검증된 기존 SchedulePage의 조회된 최대100개 일정을 한국시간 월별로 표시한다. 목록·달력 전환, 이전/다음/이번달/직접월 선택, 날짜별 agenda와 일정 미정 목록, 기존 현재 권한 미리보기·편집 callback을 연결한다. 조회된 N개 기준임을 명시하고 추가API/전체건수/가짜행사를 만들지 않는다.

한국시간00시 하루 범위와 start<dayEnd/end>dayStart overlap를 사용한다. 기존 일정 계약은 종료미포함(docs/next-cms-schedule-plan.md)이다. 오래 이어지는 일정도31일*100개만 검사한다. 원래 sourceorder를 유지하고 초안/사용중/중단 상태와 예정/진행/종료 기간을 구분한다. 날짜 미정과 잘못된 receipt는 명시적으로 처리한다.

7열 날짜 grid와 Arrow/Home/End roving keyboard,500px반응형, 상태/권한/새페이지 변경시 reset·403 wipe·미리보기focus 복귀를 검증했다. 기존 schedule 브랜드token만 공식#146d63으로 맞췄다. native/API/data/writegate/권한은 변경하지 않는다.

Actual missingfeature RED→신규53/관련147 PASS. 다른 에디터 WIP 타입오류는 해당 stage코드 검증과 분리해 Root exact snapshot에서 검사한다. 실제 viewport와 stage 고객운영 수용 완료는 별도 증거가 필요하다.

Root index088d961d132571aff64f6ee8490be007fa42ef9e 격리: 일정 관련127 tests PASS, 전체 TypeScript PASS, production Docker build PASS.
