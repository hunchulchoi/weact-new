# CP264 개체 상태 변경 충돌 복구

## 실제 사용자 흐름

상태 저장이 명시적인 409로 거절되면 선택한 상태 축·값과 원래 사유 입력을
유지한다. `최신 상태 비교`는 기존 고정 GET `/api/cms/animals/{id}`에서 현재
상세를 읽고, 원래/최신 입양·신청 상태와 사용자가 선택한 변경의 적용 결과를
표시한다. `최신 상태 기준으로 재편집`에서 사용자가 확인한 뒤에만 최신 버전을
편집 기준으로 채택한다. 비교·채택 자체는 POST를 보내지 않는다.

사유의 앞뒤 공백·줄바꿈은 재편집 동안 그대로 유지하고 실제 저장 때만 기존
`normalizeAnimalStateReason` 규칙을 적용한다. 입양 완료에 따른 신청 마감은
최신 상세 기준으로 `animalStateEffects`에서 다시 계산한다. 선택이 최신 상태에서
실제 변경을 만들지 않으면 저장 버튼이 비활성화된다. 사유·선택을 유지한 채
다른 상태를 선택할 수 있다.

## 최신 상세와 입력 보존

- GET 응답은 동일 UUID, exact 상세 필드·메모, 상태와 공개 위치의 정합성,
  안전한 정수 버전·날짜·문자열과 독립적인 `canChangeState` 권한을 확인한다.
- 선택한 축의 현재 권한이 있어야 하고 최신 버전은 원래 버전보다 높으며
  native 쓰기 상한 이하이어야 한다. 다른 축이나 이름 권한에서 허가를 추정하지 않는다.
- 부모는 현재 owner·generation·원래 상세 전체 JSON receipt가 일치하는지,
  이름 편집/저장·조합·로그아웃·외부 inert·상태 요청 중 여부를 다시 확인한다.
- 상태 편집기 key는 화면 scope/개체 UUID로 유지한다. 명시 채택한 정확한
  최신 상세의 identity가 다음 props와 일치하는 **한 번**에만 축·값·사유를
  보존한다. 다른 owner/actor/상세 교체는 기존처럼 입력·비교·요청을 초기화한다.
- 부모 상세의 버전 갱신으로 기존 사진·이력의 owner/version key도 갱신되어
  오래된 결과가 폐기된다. 재편집 채택을 저장 성공으로 표시하지 않는다.

GET은 기존 상태 저장의 45초 전체 요청 경계와 4MiB decoded JSON 상한,
UTF-8 fatal decoding, decoded 중복 키·버전 숫자 lexeme 거절, no-store/
same-origin/redirect:error와 nonblocking reader 정리를 재사용한다.
투명 압축된 응답은 압축 wire Content-Length와 decoded 길이의 동일성을 요구하지
않으며 decoded 상한을 유지한다. 최신 읽기 또는 확인 뒤의 늦은 응답은
full identity·generation·IME·inert·blocked 경계가 일치할 때만 적용한다.
401/403은 부모의 캐시된 사적 상세·목록을 지운다.

## 저장과 재시도

503/전체 요청 timeout은 완료 여부를 추정하지 않고 기존 frozen payload와
mutationId로만 재시도한다. 이 경우 최신 비교 경로를 열지 않는다.
명시적인 409 뒤 재편집 기준을 채택하면 이전 attempt를 폐기하고 다음 실제
사용자 저장에서 새 버전과 새 mutationId를 생성한다. 새 baseline은 권한 lease나
저장 보증이 아니며 실제 native CAS·권한·receipt 검사는 기존 API가 수행한다.
localStorage/sessionStorage, native 재처리 API, 새 상태 축·gate·권한을 추가하지 않는다.

## TDD 증거와 한계

신규 통합 테스트의 변경 전 18개 중 17개가 복구 UI/연결 부재로 실패하고 기존
503 재시도 1개가 통과했다. 최종 테스트와 회귀 결과는
`artifacts/next-cms-cp264-animal-state-conflict-{red,green,related,typescript}.log`에
보관한다. 최종 신규 29개, 기존 정상 상태 저장·이름 편집·목록 이동/초점·사진/이력
13개 suite 225개가 통과했고 전체 `tsc --noEmit --incremental false` exit 0이다.
테스트는 합성 jsdom fetch/컴포넌트 동작 검증이다. 실제 고객 저장,
운영 서버, native OS IME·확인창·사진/S3 전송 검증으로 주장하지 않는다.
