# CP330 계정 생성·삭제 native REST adapter

## 고정 경로와 등록 경계

`ClientAccountMutationBridge`는 `POST /wp-json/weact/v1/next-cms/client-management/accounts`만 처리한다. query는 허용하지 않으며 pretty `/wp-json/` 경로를 사용한다. `rest_route` query fallback은 지원하지 않는다.

이번 변경은 별도 class와 테스트·문서 4개 파일이다. 기존 main plugin loader, read bridge, 입력 검증기 및 writer를 수정하지 않았다. Root가 후속으로 load/register와 실제 writer를 연결해야 한다. `register()`는 기존 `WEACT_NEXT_CMS_BRIDGE_ENABLED=1`일 때만 작동하고, future writer class가 없거나 `ClientAccountMutation::enabled()`가 false이면 인증 후 `WRITE_DISABLED`/503으로 거부한다. 본문을 읽거나 writer를 호출하지 않는다. read snapshot의 `canEdit:false`, Stage 계정과 쓰기 gate는 그대로다.

일반 7개 method를 명시적으로 등록하여 POST 이외 GET/HEAD/PUT/PATCH/DELETE/OPTIONS가 native dispatch에서 405로 처리되게 한다. body/writer 호출 없이 거부하고 exact route의 최종 405 응답에 `Allow: POST`를 적용한다. pinned WordPress REST server의 HEAD 분기가 body 출력을 생략하는 기존 동작을 사용한다. 별도 HEAD 출력 filter는 추가하지 않는다.

## 인증과 입력

외부 query/body 검사 전에 기존 `ClientManagementBridge::permission`을 내부 고정 `accounts` mode로 호출한다. 실제 signed cookie/session, read, disabled, REST nonce 및 명시적 developer capability 또는 exact client role의 계정 위임 읽기 권한을 재사용한다. administrator 등급만으로 developer로 간주하지 않는다. 사용자 query가 인증 mode를 바꿀 수 없다.

callback에서도 인증과 fixture gate를 다시 검사한다. 인증된 actor/cookie를 고정한 뒤 exact route, empty query/raw QUERY_STRING, `application/json`(선택 UTF-8 charset), Content-Encoding 없음, raw body 1..32768바이트를 확인한다. `Content-Encoding: identity`도 받지 않는다. WordPress가 본문 전체를 메모리에 받는 단계 자체를 stream 제한하는 변경은 아니다.

실제 `ClientAccountChangeInput::parse`에 원문을 전달하여 UTF-8/BOM/decoded duplicate key/canonical integer 및 exact create/delete 입력을 검증한다. parser와 비밀번호 정책을 복제하지 않는다. 입력에는 원문 재인증 비밀번호와 생성 비밀번호가 있을 수 있으나 응답이나 로그에 투영하지 않는다.

parse 후 현재 accounts snapshot의 `delegation[operation] === true`를 검사한다. create 허용이 delete 허용을 대신하지 않는다. actor/cookie도 snapshot과 같아야 한다. before snapshot version과 입력 version의 불일치 또는 이미 없는 delete target만으로 조기에 거부하지 않는다. 동일 UUID retry의 replay/CAS 판단은 writer가 담당한다.

## 삭제(비활성화)와 성공 projection

`operation:'delete'`는 계정 비활성화다. 실제 WP user, 작성글과 사진을 물리 삭제하지 않는다. 검증한 입력을 `ClientAccountMutation::apply`에 한 번 전달한다. target self/disabled/last manager 보호, 비밀번호 재인증, scoped fixture ownership, lock·receipt·transaction과 COMMIT 불확실성은 writer의 책임이다. CP327 재인증의 temporary proof를 저장 후 권한으로 재사용하지 않는다. self/last manager 보호 대상은 adapter도 writer 호출 전 거부한다. 이미 disabled인 대상만으로는 adapter가 조기 거부하지 않아 동일 UUID replay를 writer가 판단할 수 있다. 새 same-state 요청은 writer가 현재 권한 거부 또는 NO_CHANGE/422로 판단한다. before disabled 대상의 non-replayed 성공 응답도 adapter가 거부하며, 기존 receipt replay만 성공 응답으로 허용한다.

성공 후 native permission/nonce/gate와 accounts snapshot을 새로 읽고 현재 actor/cookie·작업별 위임을 재검사한다. 결과 exact6은 `{actorId,operation,targetId,version,mutationId,replayed}`다.

- actorId는 현재 요청 actor와 같은 positive safe integer다.
- targetId는 positive safe integer이며 actor와 같을 수 없다. delete에서는 입력 targetId와 같아야 한다. create target은 UUID가 아닌 실제 native numeric user ID다.
- create 후 대상은 현재 exact client 목록에 존재하고 활성 상태이며 표시 이름이 입력과 같아야 한다. delete 후에도 대상은 존재해야 하고 disabled=true다. before 대상이 존재했다면 표시 이름과 독립 위임 권한도 그대로여야 한다. absent delete-after를 성공으로 받아들이지 않는다.
- operation과 mutationId는 원래 입력과 정확히 같아야 한다.
- version은 현재 after accounts snapshot의 SHA receipt와 같고 입력 before version과 달라야 한다.
- replayed는 boolean이고 검증한 JSON 크기는 64KiB 이하다.

알려진 code/status 조합만 안전한 code로 반환한다. 오류의 원래 message/data/SQL/password/cookie는 투영하지 않는다. callback 성공·실패 및 exact route의 early native auth/nonce 응답에 `private, no-store`, `Vary: Cookie`, `nosniff`를 적용한다. commit 이후 늦은 권한 거부나 malformed result도 adapter가 보상·자동 retry·새 mutationId 생성으로 처리하지 않는다.

## TDD 증거와 현재 한계

- 실제 disabled create/absent delete-after 성공 누락 RED: `artifacts/next-cms-cp330-account-disable-after-red.log`.
- 이미 disabled인 대상의 non-replayed 성공 응답 RED: `artifacts/next-cms-cp330-disabled-new-result-red.log`.
- 실제 missing-module RED: `artifacts/next-cms-cp330-account-bridge-red.log`.
- pinned PHP: 344개 adapter assertions GREEN, 별도 future writer 부재 3개 assertions GREEN.
- 전용 2개 및 기존 입력·재인증·읽기·권한 adapter 회귀를 포함한 Python 7 tests PASS: `artifacts/next-cms-cp330-account-bridge-related.log`.

테스트는 실제 CmsLogout, ClientManagementBridge, raw account input parser를 사용하며 future writer만 메모리 stub로 대체한다. stub가 실제 accounts snapshot을 다시 계산하여 after version binding, 작업별 위임 철회, late actor/cookie/nonce/gate 거부와 호출 1회를 검증한다. DB 원자성·계정 영구 생성·비활성화·실제 HTTP는 이 harness가 증명하지 않는다. writer가 없는 상태의 gate도 별도 프로세스로 확인했다.

이 adapter 파일은 runtime loader에 연결하지 않았으며 실제 Stage/customer 계정·grant·marker·DB·S3 변경, Git 및 Plane 쓰기는 0이다.
