# CP353 — 일정 편집 입력 오류 안내

## 실제 사용자 기능

일정관리 #68의 등록·편집 화면은 잘못된 입력을 모두 같은 요약으로만 알렸다.
특히 종료 시각이 시작보다 빠르거나 날짜 한쪽이 비어 있을 때 어떤 입력란을
고쳐야 하는지 연결된 설명과 포커스가 없었다.

이제 저장/미리보기/중단 확인에서 같은 기존 검증을 사용하며 최초 잘못된 필드에
고정 한국어 설명을 표시한다. 해당 필드는 `aria-invalid`와 유일한 ID의
`aria-describedby`로 연결하고 화면 갱신 뒤 포커스를 이동한다. 입력값을 자르거나
날짜를 자동 보정하지 않는다. 다른 값과 줄바꿈, NBSP, 현재 owner/version은 유지한다.

- 제목/설명 필수 및 기존 Unicode scalar/UTF-8 byte/control 한도
- 선택 장소/링크의 기존 독립 한도와 ASCII HTTPS/사이트 상대 경로 검증
- 한쪽 날짜 누락은 빈 날짜 입력란, 종료<=시작은 종료 입력란 안내
- 사용 상태의 날짜가 모두 비어 있으면 시작 입력란 안내
- 날짜 없는 초안은 계속 저장 가능. 일정에 팝업 366일 제한을 추가하지 않음

입력 변경 시 이전 필드 오류를 지우고 다음 명시적인 검증에서 다시 확인한다.
Backend 400/422는 서버가 어느 필드를 거절했는지 알 수 없으므로 필드 오류를
만들어내지 않는다. 503/network는 기존 동결된 payload+UUID 재전송, 409는 기존
최신 일정 비교, 401/403은 기존 전체 private 자료 정리 계약을 유지한다.

잘못된 중단 입력이면 중단 확인창을 닫고 해당 입력란으로 이동한다. 아직 저장하거나
중단하지 않는다. 정상 중단의 명시 확인과 정상 미리보기 닫기 포커스는 기존과 같다.

## 화면 경계

필드 설명은 현재 editing object/initialPage/actor/요청 generation에 묶인다.
Scope 전환 시 이전 설명은 즉시 렌더 대상에서 빠지고 초기화된다. IME composition,
저장/로그아웃 pending, inert/aria-disabled 조상에서는 새 검증·포커스를 적용하지 않는다.
이전 화면에서 잡은 submit 콜백도 현재 owner와 다르면 오류/요청을 만들지 않는다.
이전 preview callback은 새 actor/source 화면에 과거 문구를 열지 않는다.

오류 텍스트는 label 밖에 배치하여 기존 입력란 이름과 keyboard 접근을 바꾸지 않는다.
날짜/선택 필드 wrapper는 기존 두 열 및 ≤500px 한 열 배치와 min-width:0을 유지한다.
기존 공식 green #146d63, 기존 오류 색만 사용한다.

## 범위와 증거

수정 파일은 `ScheduleWorkspace.tsx`, `schedule-workspace.css`, 신규
`schedule-field-feedback.test.tsx`, 이 문서다. 계약/source/native/API/gate/자료를
수정하지 않았고 외부 요청은 synthetic mocked fetch 테스트에서만 실행했다.

- 최초 실제 UI RED: 16개 중 13 FAIL /3 PASS
- Callback owner 경계 추가 실제 RED: 18개 중 1 FAIL /17 PASS
- 이후 필드별 오류, 최초 focus, 입력 보존, 날짜 pair/기간, preview/stop,
  IME/inert, owner 교체/captured callback, 동일 UUID 재시도를 검사했다.
- 관련 기존 schedule/time/calendar/충돌/이탈/발견 경로와 TypeScript를 실행했다.
- 최종 신규 18/18 PASS, 관련 9 suites/214 PASS, whole TypeScript exit0.
  Vitest는 최종 `--maxWorkers=1`로 실행했다. 호스트 부하 때 중단한 이전 회귀
  실행(exit130)은 별도 `related-interrupted.log`로 보존했으며 timeout을 늘리지 않았다.

증거는 `artifacts/next-cms-cp353-schedule-feedback-{red,stale-red,green,related,typescript}.log`.
단위 UI 검사는 실제 React 화면에서 synthetic composition event를 사용한다.
실제 OS IME, 원격 브라우저 화면과 native 저장 성공 증명을 대신하지 않는다.
공개 일정 위치/반복 일정/전체 운영 corpus 구현 완료라는 주장은 하지 않는다.

설치된 Next의 forms 및 Server/Client Components guide를 읽고 기존 ClientComponent
내에서 구현했다. 새 Server Action이나 서버 신뢰 경계를 클라이언트로 옮기지 않았다.
