# Plane #22 · 합성 시험 이관 실행 계약

## 현재 범위

CP23은 입력 검사와 관리자 전용 read-only dry-run을 구현한다. `ready`는 입력과
현재 충돌 조회를 통과했다는 뜻이다. apply/retry/validate/rollback은 아직 구현하지
않았으며 dry-run은 항상 `can_apply: false`를 보고한다. #22는 In Progress다.

기존 [관찰 계약](../contracts/collection.schema.json)과
[합성 관찰 표본](../fixtures/samples/migration-sample.json)은 실행 입력이 아니다.
새 [trial 계약](../contracts/migration-trial.schema.json)과
[명시적 합성 25행](../fixtures/migration/trial-v1.json)을 사용한다.
외부 source URL을 다운로드하지 않는다. 설정된 stage DB 조회는 허용하며,
향후 파일 단계에서는 설정된 stage S3만 사용한다. 로컬 DB/MinIO는 사용하지 않는다.

## 입력 및 dry-run

- 최대 1MiB JSON, 1–1000행, synthetic origin와 version 1.0을 명시한다.
- source identity는 `synthetic_fixture` + source_key, target identity는 소문자 UUID와
  slug다. 중복은 먼저 나온 행도 함께 거절한다. 원본 JSON byte SHA256을 기록한다.
- animal은 name/species/sex/4상태축/Hall boolean 등을 명시한다. 누락은
  needs_review, 잘못된 enum/날짜/타입/미지원 필드는 rejected다.
- 상태 enum과 날짜/몸무게 제약은 실제 [Animal](../wp-content/plugins/weact-core/src/Animal.php)
  및 [schema](../db/schema.sql)에 맞춘다. preparing 탭은 독립 adoption enum이 아니며
  adoption=available + application<>open 조합이다.
- 게시판으로 보호/입양/심사/Hall/권리를 추론하지 않는다. fetched_at으로 나이
  관찰일을 만들지 않는다. 생일 precision을 자료의 날짜 형태만으로 추정하지 않는다.
- content/page와 nonempty media는 후속 구현 대상으로 needs_review를 반환한다.
  media 없는 animal은 텍스트 입력 검사만 ready이며 사진 검수 완료를 뜻하지 않는다.
- dry-run은 admin 역할로 제한한다. 입력은 지정된 fixtures/migration 디렉터리 아래
  실제 로컬 JSON만 읽는다. stream wrapper/디렉터리 탈출을 거절한다.
- DB는 import_batches의 동일 manifest, source_records의 source identity,
  animals/contents의 UUID 및 animal slug 충돌, species의 active 등록을 SELECT로 확인한다.
  기존 target/source는 덮어쓰지 않고 needs_review다. 이 조회는 예약이나 lock이
  아니므로 이후 apply 직전에도 제약과 소유권을 다시 검사해야 한다.
- DB INSERT/UPDATE/DELETE, S3 API, 새 batch 생성은 dry-run에서 수행하지 않는다.

## 실제 저장 구조와 추가 설계

현재 import_batches에는 manifest UNIQUE와 planned/running/validated/failed/
rolled_back 상태만 있다. source_records.raw_fields는 관찰 자료다. redirects에는
batch FK가 없다. 이번 단계는 DDL과 raw_fields를 변경하지 않는다.

apply 이전 별도 import_items 원장과 batch 실행 메타데이터 migration이 필요하다.
다음은 **계획 필드**이며 현재 존재하는 컬럼이 아니다.

| 원장 | 필요한 기록 |
| --- | --- |
| batch | run UUID, manifest SHA, 이전 run UUID, actor, scope, 승인한 plan SHA, backup ID/SHA/위치, 실행 상태와 통계 |
| item | batch FK, source identity, input SHA, 결정한 target UUID/slug, 단계 상태, 시도 횟수, sanitized 오류, 작업 lease |
| snapshot | entity ID/UUID/version/전체 projection SHA, 소유 child IDs/UUID/관계, state event IDs/actor, before/after 값 |
| media | 소유 actor, asset UUID/version, original/variant key와 SHA, upload/job/recovery IDs 및 현재 참조 |
| redirect | 해당 ID/signature, created 또는 preexisting 구분, 정확한 before/after snapshot |

## apply / 중단 복구 계획

1. 실행 전 scope가 확인된 DB 백업과 대상 manifest/참조 snapshot을 저장하고 SHA 및
   복원 절차를 확인한다. backup 미검증 시 쓰기를 시작하지 않는다. S3 원본은 보존한다.
2. side effect **이전** per-item intent를 durable commit한다. target UUID/actor/
   idempotency key를 결정하고 source identity를 UNIQUE 예약한다.
3. Repository::save와 Media::ingest는 자체 트랜잭션을 소유한다. 상위 청크
   트랜잭션으로 이들을 감싸 DB와 S3의 완전한 원자성을 주장하지 않는다.
4. domain commit 뒤 ledger commit 전에 죽으면 예약한 UUID + input/actor/snapshot을
   조회해 반영 여부를 reconcile한다. 소유권이 모호하면 재생성하지 않고 needs_review다.
   Media에는 같은 intent ID로 회복 가능한 저장 계약을 먼저 추가해야 한다.
5. 완료한 item은 건너뛰되 실패/예약/진행 중인 **모든 상태**를 조회한다. 배열 offset은
   복구 기준이 아니다. 이전 run 연결과 재시도 횟수/오류를 보고한다.
6. 사진 처리와 association·상태 전이를 검증한 뒤 각 단계 snapshot을 기록한다.
   25행의 필드/축/첨부/링크 기대값과 실제 값 차이를 별도 보고한다.

현재 animal 초기 draft 생성에는 생성 actor/intent provenance 컬럼이 없고 state event도
생기지 않는다. 따라서 예약 UUID와 필드 일치만으로 importer 소유를 단정할 수 없다.
향후 Repository가 소유한 생성 트랜잭션 안에서 import intent 연결과 생성 snapshot을
함께 commit하는 계약을 먼저 추가한다. draft 생성 → 사진/권리 처리 → gallery 연결 →
감사된 상태 전이 순서로 실행하며 처음부터 published/adopted/deceased를 insert하지 않는다.

## 이전 run rollback 계획

- batch와 item lease 및 해당 domain/child 행 lock 아래에서 UUID/actor/version/
  projection/child refs/events/jobs/recovery를 원장 snapshot과 비교한다. 단순 version=1
  또는 batch 완료 시각 이후 event 검사만으로 소유권을 판단하지 않는다.
- 사후 운영자 변경이나 다른 참조가 있으면 entity와 연결을 보존한다. ledger에
  preserved/needs_review와 원래 target UUID를 남긴다. source link를 무조건 해제하지 않는다.
- 새로 만든 redirect만 정확한 ID와 after snapshot이 일치할 때 되돌린다. 기존 redirect는
  운영 변경이 없는 경우만 before snapshot으로 복원한다. URL 서명 하나는 삭제 권한이 아니다.
- 자체 소유가 입증된 DB 자료만 되돌린다. originals 물리 DELETE는 호출하지 않는다.
  Collector는 read-only inventory다. 현 GC는 명시 실행한 eligible orphan derivative만
  7일 유예 후 삭제하며 staging/unknown/originals 자동 회수는 구현하지 않았다.
- rollback_running/partial/failed 상태 또는 별도 item 상태 migration이 필요하다.
  일부 보존·실패가 남으면 현재 batch를 rolled_back으로 표시하지 않는다.

## 이후 TDD 검수

- 동일 입력 2회 적용: 중복 생성 0, 기존 run과 실패행 보고.
- intent 전/후, domain commit 후, S3 upload 후, ledger commit 전 중단 주입 및 복구.
- 백업 실패 시 쓰기 0, 입력 SHA 변경 시 재개 거절, lease 경합.
- 다른 run/운영 편집/child 추가/진행 job/redirect 변경 보존.
- 롤백 일부 실패 재시도와 원본 bytes 유지, domain/file 참조 전수 비교.

이 항목을 구현·검증하기 전 #22를 Done으로 표시하지 않는다.
