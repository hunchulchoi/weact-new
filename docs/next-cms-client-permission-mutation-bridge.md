# CP323 권한 변경 native REST adapter

## 경로와 등록 경계

별도 `ClientPermissionMutationBridge`가 등록하는 경로는 `POST /wp-json/weact/v1/next-cms/client-management/permissions`이며 query를 받지 않는다. main plugin loader, 기존 ClientManagementBridge, 입력 검증기, writer 및 RestApi는 수정하지 않았다. Root가 후속으로 class load/register를 연결해야 하며, 파일 추가만으로 endpoint나 Stage 쓰기를 활성화하지 않는다. `register()`도 기존 bridge flag가 1일 때만 등록한다.

기존 read snapshot의 `canEdit:false`를 유지한다. 실제 저장 가능 여부는 native writer의 staging/fixture/data scope gate와 소유 계정·대상·grant·ledger 검사로 결정되며 이 adapter가 marker나 계정을 만들지 않는다.

## 인증과 입력

WordPress dispatcher가 POST-only handler의 다른 method를 404로 놓치지 않도록 일반 7개 method를 명시적으로 매칭하고, permission/callback이 POST 이외를 모두 405로 거부한다. body/writer를 호출하지 않는다. pinned WordPress REST server의 `rest_pre_serve_request` 다음 HEAD 분기는 body를 출력하지 않고 반환하므로 이 adapter가 별도 binary/HEAD 출력 filter를 만들지 않는다. 기존 core/global auth filter가 먼저 거부하는 경우도 private headers를 적용한다. exact route의 최종 native 405 응답에는 `Allow: POST`도 명시한다. POST는 외부 query/body를 읽기 전에 기존 `ClientManagementBridge::permission`을 내부 고정 permissions mode로 호출한다. 따라서 실제 native signed cookie/session, read, 명시적 `weact_manage_client_policies` boolean capability, mixed client role 거부, disabled 및 REST nonce 정책을 재사용한다. 사용자 query의 mode로 authority를 선택하지 않는다.

인증 다음에 writer gate를 확인한다. 닫힌 gate는 안전한 `WRITE_DISABLED`/503이고 본문을 읽거나 writer를 호출하지 않는다. 실제 fixture 소유권과 비밀번호 재인증은 writer의 책임이다.

callback에서도 permission을 다시 검사한다. 그 후 고정 route와 empty query/raw QUERY_STRING, application/json(선택 UTF-8 charset), raw body 1..32768바이트를 검사하고 `ClientPermissionChangeInput::parse`에 전달한다. 원문 UTF-8/BOM/decoded duplicate key/canonical integer/exact input/password 검증을 기존 parser에 위임한다. 별도 JSON decoder나 입력 schema를 복제하지 않는다. pretty `/wp-json/` 경로만 지원하며 `rest_route` query fallback은 이 no-query endpoint에서 허용하지 않는다. WordPress가 request body를 메모리에 받아들이는 단계 자체를 바꾸는 stream 제한은 아니다.

## 호출과 응답

canonical 입력을 `ClientPermissionMutation::apply`에 한 번 전달한다. adapter가 자동 retry·새 mutationId·원격 write 보상을 만들지 않는다. 성공 후 현재 native developer permission/nonce/gate와 actor/cookie를 다시 검사한다. 이미 commit된 요청의 늦은 거부나 잘못된 결과를 이 layer에서 보상하지 않는다.

성공 exact6은 `{actorId,targetId,version,mutationId,changes,replayed}`다. actor/target은 실제 요청 identity에 일치하는 safe integer이며 서로 같을 수 없고, version은 현재 after snapshot SHA receipt이며 before version과 달라야 한다. mutationId는 parse한 UUID와 같아야 하며 replayed는 boolean이다.

changes는 nonempty ordered list, 입력 catalog 순서·CRUD 순서·마지막 accounts create/delete 순서이다. 각각 exact4 `{resource,operation,before,after}`이고 before는 allow/deny/unset, after는 allow/deny다. 중복·잘못된 순서·page create/delete·잘못된 account operation·추가 scope·논리 no-op·proposal과 다른 after를 503으로 거부한다. 상한은 catalog 크기×4+2(12개에서 50); 검증된 결과 JSON도 64KiB로 제한한다. 신뢰한 writer 응답을 검증하는 경계이며 snapshot version은 현재 실행 권한 grant가 아니다.

오류는 알려진 code/status 조합만 fixed code와 새 안전한 메시지로 바꾼다. native 오류의 message/data/SQL/password/cookie는 반환하지 않는다. callback 성공·실패 및 early WordPress auth/nonce response 모두 exact route의 `private, no-store`, `Vary: Cookie`, `nosniff`를 적용한다.

## TDD 증거와 한계

- 실제 missing adapter 및 등록 method coverage RED: `artifacts/next-cms-cp323-mutation-bridge-red.log`, `next-cms-cp323-mutation-method-red.log`.
- pinned PHP에서 285 assertions GREEN: `next-cms-cp323-mutation-bridge-green.log`.
- 전용 adapter와 기존 writer/input/reauth/read-management의 6 Python tests PASS: `next-cms-cp323-mutation-bridge-related.log`.

추가 Root 검토의 self-target 성공 응답과 native 405 Allow 누락도 각각 실제 RED(`next-cms-cp323-self-target-red.log`, `next-cms-cp323-method-allow-red.log`)를 확보한 후 수정했다.

adapter harness는 실제 CmsLogout, ClientManagementBridge 및 raw Input parser를 읽고 writer만 메모리 stub로 대체한다. 따라서 실제 native authentication 규칙과 parsed call identity·bounded result·late denial을 검증하며 DB 원자성·영구 저장을 이 harness가 증명하지 않는다. 실제 writer의 synthetic transaction 회귀는 별도로 실행했다. Input의 catalog는 테스트가 읽어 따라가므로 같은 parser의 12-menu 통합 변경에 맞춰 적용 가능하다. 실제 HTTP/Stage/customer policy 저장, 계정/marker 생성, S3, DB, Git 및 Plane 변경은 0이다.
