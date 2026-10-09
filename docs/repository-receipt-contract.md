# Repository DB receipt 계약 · CP24

이관 per-item ledger 구현의 선행 계약이다. 생산용 ledger 테이블과
backup/apply/retry/rollback CLI는 이 단계에서 추가하지 않는다.

## 호출 경계

`Repository::save(input, role, actor, expectedVersion, reason, beforeCommit)`의
마지막 인자는 선택적인 trusted PHP callable이다. 기존 5개 인자 호출은 호환한다.
HTTP/JSON 입력을 callable로 변환하거나 실행하지 않는다.

receipt callback은 저장한 개체를 다시 읽은 배열을 받는다. domain insert/update,
상태 이력 및 receipt SQL은 Repository가 소유한 같은 DB 트랜잭션에서 실행된다.
callback 성공 후 COMMIT하고 save가 반환되면 완료된 것으로 판단한다.
callback 예외는 원래 예외를 전달하고 ROLLBACK을 시도한다.

콜백 작성 규칙:

- 같은 `$wpdb` connection과 **InnoDB transactional receipt 테이블**의 DML만 사용하고
  실패 반환을 검사해 예외를 던진다. MyISAM 등 비트랜잭션 테이블은 사용할 수 없다.
- receipt 기록만 수행한다. 이미 읽은 domain projection을 UPDATE/DELETE하지 않는다.
- START/COMMIT/ROLLBACK, DDL, 별도 트랜잭션을 시작하는 도메인 서비스를 호출하지 않는다.
- S3/HTTP/파일/외부 메시지 쓰기는 DB rollback 대상이 아니므로 여기서 수행하지 않는다.
- callback은 현재 transaction 안에서 실행되므로 save 반환 전에 외부 완료를 통보하지 않는다.
- 운영 권한과 per-item lease/소유권/backup 검증은 실제 runner가 별도로 강제해야 한다.

이는 trusted callback이 위 계약을 지킨 범위의 DB commit 검증이다.
임의 callback, process crash 후 commit 응답 유실, DB+S3의 완전한 원자성은 보장하지 않는다.

## 검수 범위

- offline fake DB: create/update receipt 순서, callback 실행 전 저장 projection,
  callback 오류의 domain/events/receipt rollback, callback 없는 기존 호출.
- actual stage: 무작위 receipt fixture 테이블과 새 UUID만 사용한다.
  성공한 생성/수정은 receipt와 함께 commit한다. receipt write 후 오류를 주입한
  생성/상태 수정은 entity/events/receipt 모두 rollback한다.
- 마지막 저장 projection을 읽지 못하면 callback 및 COMMIT 전에 거절한다.
- fixture teardown은 자신이 생성한 정확한 테이블을 제거하고 UUID/name/slug,
  참조0·다른 actor 이벤트0이 확인되는 자신의 개체만 정리한다.

생산용 import intent FK/provenance/backup/lease 및 복구 작업은
[이관 설계](migration-trial-design.md)의 후속 범위다.
