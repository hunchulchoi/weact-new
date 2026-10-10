# CP181 고정 페이지 구조화 본문 제한 시간

MVP #60/#62. 고정 페이지 source의 두 native 조회·스트림 읽기·엄격한 JSON 변환에 같은 5초 예산을 적용한다. 타이머가 아직 실행되지 않았더라도 예산을 지난 성공 응답을 반환하지 않도록 `performance.now()`의 단조 증가 시간으로 만료를 확인한다. 시스템 시각 변경으로 예산을 늘리거나 줄이지 않는다.

조회 응답을 받은 직후, 각 스트림 읽기 후, JSON 변환 후, 두 번째 조회 전과 최종 반환 전에 확인한다. 만료 응답은 기존 안전한 503으로 처리하고 현재 body/reader를 정리한다. 기존 전체 원본 응답 비교·404 공개 철회·409 변경·익명 조회·no-store 정책은 유지한다.

첫 조회 또는 두 번째 조회가 만료 후 성공할 때 기존 구현이 이를 받아들이는 실제 RED 두 건을 기록한 뒤 수정했다. 관련 source/value/loader/view 165개 테스트가 통과했다.

- `artifacts/next-cms-cp181-rich-page-deadline-red.log`
- `artifacts/next-cms-cp181-rich-page-deadline-green.log`

JavaScript의 동기 연산을 5초에 강제 중단하는 기능은 아니다. 동기 변환이 예산을 넘긴 경우 완료 후 성공을 거절한다. 원격 배포 검증과 다른 source의 제한 시간은 이 변경의 증거에 포함하지 않는다.
