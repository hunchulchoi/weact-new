# CP256: fixture 전용 입양·신청 상태 CAS

이 구현은 실제 고객 개체의 관리 쓰기를 활성화하지 않는다. 기존 이름 변경
권한·ledger를 확장하지 않고, 별도 소유 fixture에만 상태 저장을 연결한다.
원격 stage 검증과 HTTP 브라우저 검증은 아직 수행하지 않았다.

## Native API

`POST /wp-json/weact/v1/next-cms/animals/{lowerUUID}/state`.
POST, 빈 query, JSON content type만 받는다. Root 소유 `DomainAnimalStateInput`
parse/validate를 사용하며 입력은 정확히 version, axis, value, reason, mutationId
다섯 필드다. reason의 LF/TAB/CR 허용·주변 ASCII whitespace 정규화, Unicode 및
원문 길이 상한은 해당 입력 계약을 따른다. Actor/권한은 JSON에서 받지 않는다.
기존 DomainAnimalBridge의 현재 signed-cookie 세션과 native REST nonce 권한을
재사용한다. 응답은 기존 상세 DTO와 optional canChangeState 두 boolean이며,
이름 canEdit를 승격하지 않는다. 성공 및 native 오류에는 기존 private/no-store,
Vary Cookie, nosniff 경로가 적용된다.

의미 축 adoption/application만 fixture grant로 허용한다. protection/publication
입력은 문법이 유효해도 403이다. adopted로 변경하면 기존 Animal.transition의
규칙대로 application도 closed가 된다. 이벤트가 없는 새로운 요청은
INVALID_TRANSITION 422이며, 이미 adopted인 개체에 application=open을 요청하는
경우도 동일하다. 같은 성공 receipt 재시도는 이 no-op 판정 **전에** 확인한다.

## 전용 소유권

쓰기 gate는 기존 bridge=1, write scope=fixture, staging, weact-new,
weactnew_ prefix를 요구한다. 고객 동물과 혼합하지 않는다.

- owner option: `weact_next_animal_state_<publicUUIDcompact>`
- user marker: `_weact_next_animal_state_fixture_run` 정확히 `[runUUIDv4]`
- user grant: `_weact_next_animal_state_grant` 정확히 한 개,
  `{id,run,expiresAt,axes:['adoption','application']}`
- login: `nextcms_animal_state_<runUUIDcompact>`
- slug: `nextcms-state-<runUUIDcompact>`
- native dog/draft/in_care/deleted_at null, Policy.canRead 유지

Ledger의 canonical 기본 JSON 순서는
`{id,run,actor,expiresAt,invariantHash,receipts:[]}`이다. Actor 양수 정수,
run UUIDv4, 유효 만료시각 및 정확한 사용자 marker/grant가 필요하다.
이름 writer의 `weact_next_animal_<publicUUIDcompact>`가 동시에 존재하면
양쪽 writer를 통해 우회할 수 없다. 반대로 state option이 없는 이름 fixture는
원래 이름 writer로 정상 저장할 수 있다.

Repository locked read에는 두 독립 guard가 모두 적용된다. state option이
존재하면 gate가 꺼졌거나 grant가 만료·변형되어도 일반 `/manage` 저장은 거절된다.
읽기/get(false), 공개 조회 및 기존 일반 개체의 저장 권한을 추가하지 않는다.

## 원자성·보존

Repository.save와 Animal.transition의 기존 locked CAS 및 transaction을 쓴다.
Ledger/actor/run/invariant의 초기 및 locked 값을 비교하고, 현재 세션·역할·caps·
cookie·사용자 grant를 저장 전/후, receipt 기록 전/후와 반환 직전에 다시 확인한다.
실제 wpdb 연결은 mysqli handle/thread를 고정하고 strict report로 reconnect/replay를
거절한다. 기존 transaction은 거절하고 rollback하지 않는다. 참여 테이블 모두
InnoDB를 요구한다. SQL 실패/connection loss/transaction loss는 안전한 503이다.

invariantHash는 정본 행에서 아래 여섯 필드만 제외해 ksort+serialize SHA256:
adoption_status, application_status, adoption_changed_at,
application_changed_at, version, updated_at. 이름·보호·공개·사진 권리·순서·출처·
링크·비상태 사실은 그대로여야 한다. 관계 테이블은 각각 최대200행(+1 초과 감지)
잠금 조회하고 사진 asset/variant도 전체 관계 해시에 포함한다. 보존 판정은
서버 내부 전체 원본 관계이며, API에 asset key/actor_ref를 추가하지 않는다.

상태 이력은 기존 prefix의 각 행을 그대로 보존하고, 예상 변경마다 정확히 한
새 이벤트만 추가해야 한다. 축/이전값/다음값/정규화 사유/actor_ref/animal_id와
새 ID 순서를 확인한다. 변경된 축의 changed_at, 해당 이벤트 occurred_at,
owner updated_at은 동일 UTC6 시각이어야 한다. 변경되지 않은 축의 changed_at은
그대로다. 입양 완료 cascade의 두 이벤트 시각도 같다.

사전 계획 검사의 시계와 Repository.save가 이미 캡처한 시계는 다르다.
따라서 사전 계획 timestamp와 저장 시각의 동일성을 주장하지 않는다.
사전 계획은 상태/이벤트 의미를 검증하고, 저장된 행과 실제 이벤트 사이의
동일 timestamp를 최종 검사한다.

Receipt는 최대100개/ledger64KiB이며 각 항목은
`{actor,requestHash,afterVersion,snapshotHash,relationsHash}`.
requestHash는 canonical action/id/actor/input 전체를 포함한다. replay는 현재
version/정본 행/이력 포함 관계 전체가 당시 receipt와 같을 때만 쓰기0으로
확인한다. 다른 payload, 이후 version, 외부 관계/이력 변경은 409이며 자동 rebase
하지 않는다. 새 데이터/이력/receipt는 같은 transaction에서 저장된다.

Repository의 START가 false/throw하면서 실제 transaction을 연 경우도 writer가
자기 진입을 추적해 마지막 정리를 시도한다. Repository 성공 반환은 실제
transaction 닫힘을 확인해야 한다. 이미 COMMIT된 뒤의 세션·권한 실패나 모호한
COMMIT 응답은 원본을 다시 쓰거나 이력을 삭제해 보상하지 않는다. rollback을
확인할 수 없으면 503이며, 연결 오류 상황의 정리 성공을 거짓으로 주장하지 않는다.

## 상세 권한 표시

상태 grant가 현재 유효할 때만 optional
`canChangeState:{adoption:true,application:true}`를 상세에 표시한다. absent는
두 false로 해석한다. 기존 canEdit는 이름 권한 그대로다. 상태 descriptor를
만든 뒤 owner 전체를 재조회하고 grant descriptor와 native 세션을 다시 확인한다.
도중 권한 변화는 401/403, owner 변화는 409로 원문 응답을 폐기한다.
공개 목록/개체관리 목록에 새 편집 권한을 만들지 않는다.

## 검증 범위

새 native writer fixture 및 실제 DomainAnimalBridge 상세 integration fixture는
pinned PHP8.2, networknone에서 합성 wpdb/WP ports로 실행한다. missing writer,
이름-only guard 침범, 열린 BEGIN 정리 및 변조 이벤트 시각, 늦은 상세 grant
철회의 RED를 보존하고 제품 수정 후 GREEN으로 검증했다. 새 API 등록/엄격 입력,
권한·gate 거절, 입양 cascade, 원본/사진·링크 보존, no-op422, CAS409, replay0DML,
100 receipt 제한, rollback·lost commit·postcommit 권한 거절과 기존 name writer
공존을 다룬다. 실제 MariaDB/현재 cookie/HTTP/동시 요청은 이 오프라인 증거와
구분하여 Root의 후속 serialized qualification이 필요하다. 고객/Storage/DDL 쓰기0.
