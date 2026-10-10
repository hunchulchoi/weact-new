# CP201 직접 BlogEditor 저장 응답의 권한·소유자 경계

## 실제 결함과 수정

Workspace의 기존 generation fence와 별도로, exported BlogEditor는 `await onSave`가 끝나면 현재 owner/권한을 다시 확인하지 않고 `setDocument(saved)`를 호출했다. 같은 컴포넌트에서 owner나 권한이 바뀐 뒤 늦은 성공 응답이 이전 문서 상태·공개 링크·저장 안내를 되살리거나, 늦은 실패가 새 owner에 오류를 표시할 수 있었다.

저장 요청은 고유 operation token과 authority generation에 연결된다. resource/id/source, 명시한 authority scope, view/edit/compatibility가 바뀌면 이전 요청을 무효화한다. owner 전환은 이전 busy를 해제해 새 owner의 작업을 가능하게 하지만, 이전 요청의 catch/finally는 새 owner의 오류나 busy를 바꾸지 않는다. unmount 후에도 응답을 적용하지 않는다.

`onSave` 완료 뒤에는 요청이 현재 token인지, 현재 source와 문서의 편집·열람 권한/호환성/owner가 여전히 맞는지, callback이 남아 있는지, 외부 inert 상태가 아닌지 다시 확인한다. 응답 자체의 resource/id/source도 요청과 같아야 한다. 오래된 응답은 현재 문서/dirty/notice를 갱신하지 않는다. generic guard를 공유하는 기존 URL preview와 upload도 완료 후 같은 token을 확인하며 API 계약을 바꾸지 않는다.

## 정상 저장과 version 정책

같은 owner에서 정상적으로 저장한 결과는 적용하고, 저장을 기다리는 동안 이어 쓴 제목·본문과 실제 undo/redo를 유지한다. 본문을 setContent로 치환하지 않는다. parent의 matching version acknowledgment도 허용한다. 현재 source version이 요청 시작 때와 다르면서 응답 version과도 다르거나, 현재 문서 version이 요청/응답 어느 쪽과도 다르면 더 오래된 결과를 적용하지 않는다. 다음 저장은 적용한 최신 version을 사용한다.

이 UI는 서버에 보낸 저장 요청을 되돌리거나 취소하는 기능이 아니다. 기존 `onSave`에는 AbortSignal 인자가 없으므로 늦은 응답을 폐기해도 원격 저장은 이미 완료됐을 수 있다. 실제 재조회·CAS/receipt·서버 인가는 기존 Workspace/BFF/native 계약이 담당한다. 새 권한, schema, API 또는 정본 저장 규칙을 만들지 않는다.

## 검증

실제 기존 BlogEditor로 owner/resource/source/view/edit/compatibility/scope 전환, late error·busy, 최신 version과 wrong-owner 응답을 재현한 baseline 13 FAIL/2 PASS를 기록했다. 정상 same-owner local typing/history와 unmount 제어도 함께 확인했다.

추가로 transient revoke→regrant, callback 제거, external inert, 새 owner의 저장 중 old completion·중복 차단을 확인한다. 실제 engine와 기존 저장·history·링크/metadata/사진/갤러리/표·리비전·휴지통·공개 상태 회귀를 실행한다. OS IME·원격 실제 저장 검수 또는 고객 데이터 변경은 이 체크포인트 범위가 아니다.

최종 신규 18개와 관련 회귀 204개, 총 20개 suite의 222개 테스트가 통과했다. TypeScript `--noEmit`도 exit 0으로 완료했다.

증거: `artifacts/next-cms-cp201-save-authority-{red,green,typescript}.log`.
