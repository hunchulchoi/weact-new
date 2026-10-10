# CP257 — Next 개체 상태 편집

## 실제 연결과 경계

`AnimalWorkspace`는 현재 상세의 별도 `canChangeState: {adoption, application}` 권한이 있을 때만 `AnimalStateEditor`를 표시한다. 필드가 없으면 두 권한은 false다. 이름의 `canEdit`는 승격하거나 변경하지 않는다. 현재 native CP256 첫 범위는 별도 fixture 권한의 개·초안·보호 중 개체이며 보호/공개 상태는 쓰기 대상이 아니다. 이 체크포인트는 고객/스테이지 쓰기 gate를 활성화하지 않는다.

고정 POST `/api/cms/animals/{lowerUUID}/state`는 `{version, axis, value, reason, mutationId}` 다섯 필드만 받는다. 요청은 8192바이트, 현재 native 세션 Cookie/nonce는 서버에서만 사용한다. 입력/사유 정본은 CP251, 실제 원자 저장과 상태 이력/CAS/receipt 정본은 `Animal::transition` 및 native writer의 `Repository::save`다. 입양 완료 시 신청 마감은 확인창에 안내하지만 UI가 낙관적으로 상태/이력을 생성하지 않는다. native 응답의 UUID·버전+1·연쇄효과와 이름/종/성별/보호·공개 상태/메모 보존을 확인하고 인증과 상세를 다시 읽는다. 변경 전 버전 또는 +1의 재전송은 native receipt가 판정하며 다른 버전은 409다.

## 사용자 동작

- 변경할 상태/새 상태/사유 → 확인 → 실제 저장. 취소/Escape는 요청 없이 입력과 포커스를 유지한다.
- 현재 효과가 같은 no-op 및 native 버전 상한 초과는 저장을 막는다. 실제 native 422도 입력을 보존한다.
- 네트워크/503/시간초과의 불확실한 결과는 동결 payload와 같은 UUID로 수동 재시도한다. 입력을 바꾸면 새 UUID를 사용한다. 자동 재시도는 없다.
- 409는 입력을 보존하고 상세 재조회 안내를 표시한다. 현재 401/403은 목록·상세 캐시를 지운다. 이전 owner/scope의 늦은 응답은 적용하지 않는다.
- 요청 중 external inert/aria-disabled/blocked로 전환된 성공은 적용하지 않는다. 원래 입력/UUID를 보존하여 활성화 후 같은 receipt를 다시 확인한다.
- 이름/상태 편집 사이에 다른 미저장 입력이 있으면 상대 저장을 막아 버전 변경으로 입력을 잃지 않게 한다. 저장/조합 중 목록 이동·로그아웃도 막는다. 실제 OS IME는 이번 오프라인 증명 범위가 아니다.
- 성공 상세가 새 버전으로 바뀌면 이전 사진/상태 이력 owner key는 폐기한다. 목록으로 돌아갈 때 원래 필터·offset에서 새 인가 목록을 읽는다.

## 전송과 증명 범위

Native state adapter는 전체 20초, BFF는 전체 30초(요청 본문 5초), 브라우저는 전체 45초로 제한한다. 응답 JSON은 fatal UTF-8, 중복 decoded key 및 비정규 버전 숫자를 거부하며 decoded body 4MiB로 제한한다. 압축 gzip/br/deflate의 Content-Length는 wire cap으로 검사하고 identity만 실제 decoded 길이와 정확히 비교한다. 이전 이름 POST adapter에도 같은 wire/decoded 길이 구분을 좁게 적용했다. chunk를 복사하며 취소/reader 해제의 예외와 끝나지 않는 cleanup을 기다리지 않는다.

모든 응답은 private/no-store/Vary Cookie/nosniff이다. 새 native URL selector, 역할/권한 생성, schema, 고객 fixture, DB/S3 활성화는 없다. 오프라인 테스트는 실제 UI·BFF·기존 native source composition을 합성 응답으로 검증하며 실제 stage 쓰기/현재 고객 데이터 증명을 주장하지 않는다.

실제 RED 증거: `next-cms-cp257-state-red.log`, `state-authority-red.log`, `state-workspace-red.log`, `state-late-inactive-red.log` (모두 `artifacts/` 접두 경로). GREEN 및 tsc 기록은 같은 CP257 접두 파일에 보관한다.
