# CP372 — scoped CMS 새 글의 상세 재열기

## 실제 누락과 구현

기존 `CmsDemoScope`는 run-owned 글의 고정 ID→public UUID 목록으로 조회를 제한한다.
`CmsCreate`가 실제 초안을 만들더라도 목록에 추가되지 않아 동일 actor의 생성 직후
상세 조회가 404가 될 수 있었다. 새 `recordCreated(WP_Post $post, string $resource,
string $run): bool`은 생성 트랜잭션 안에서 새 초안의 조회 membership만 연결한다.
이 scope는 native 읽기/쓰기 권한을 공급하지 않는다. 기존 생성 권한·fixture grant·
현재 signed session·원문/projection/receipt 검증은 호출자 `CmsCreate`가 담당한다.

- scope가 없으면 기존 unscoped 동작을 유지해 true를 반환하고 user metadata를 쓰지 않는다.
- scope가 있으면 현재 actor/run/유효기간/exact resource와 기존 allowlist를 검증한다.
- 새 글의 ID/public UUID/작성자/type/draft/password/parent, 명시 board tab,
  fixture marker와 생성 origin을 확인한다.
- 생성 origin은 exact `version/actor/run/resource/mutationId/requestHash`이며
  version 1, actor/run/resource 일치, UUID4 mutation, sha256 request hash가 필요하다.
  Hash 형식 검사는 요청 재인증을 대신하지 않는다.
- 원래 allowlist를 그대로 보존하고 요청한 resource의 ID→UUID만 추가한다.
- 전체 목록은 20개 이하, ID는 canonical positive safe integer, UUID는 lowercase다.
  동일 ID/UUID replay는 metadata DML 0. 다른 resource의 동일 ID나 중복 UUID,
  동일 ID의 다른 UUID는 거절한다. 기존 scope 자체의 중복 ID/UUID도 무효다.

`authority()`는 native `get_user_meta(..., false)` 전체 row를 읽는다. 기존처럼
첫 row 하나만 사용하지 않는다. 중복/존재하지만 비어 있는 scope는
`{present:true,raw:false}`이며 읽기 제한에서도 무효로 처리된다. 정상 scope의
raw 값 및 없는 scope의 기존 `{present:false,raw:''}`는 유지한다.

## CAS와 fresh 경계

호출자는 이미 active transaction을 소유해야 한다. Scoped 경로는 기존 production
`ClientAccountCreation`과 같은 `SELECT @@session.in_transaction`으로 정확히 1을
확인한다. Helper에는 BEGIN/COMMIT/ROLLBACK/보상 작업이 없다.

업데이트는 WordPress `update_user_meta(actor, META, next, previous)`를 사용한다.
업데이트 직전 현재 scope와 새 글 metadata proof를 다시 읽고 기존 값과 대조한다.
캐시를 비운 native multiple-row read가 정확히 한 row이고 예상 확장값과 같아야 한다.
업데이트 이후 actor, scope, fresh native post, public UUID/fixture/tab/origin을
재검증하고 metadata hooks 뒤의 scope도 확인한다. SQL 오류·예외·false/이상한
업데이트 결과·readback 차이·중간 권한/owner 변경은 false로 반환한다.

**false 이후 caller rollback이 필요하다.** Helper가 이미 변경한 scope를 별도로
복원하거나 성공으로 추정하지 않는다. Rollback 후 user_meta 캐시도 caller가 비운다.
현재 트랜잭션/연결/actor locking과 COMMIT 직전 최종 session·detail·원문·revision·
projection 검사 및 rollback은 Root의 별도 `CmsCreate` 통합 범위다. 이 helper만으로
외부 WordPress hooks의 원자성이나 실제 signed HTTP 수용을 증명하지 않는다.

원래 title/body/UUID/기존 고객글 metadata·사진·출판 상태는 수정하지 않는다.
새 원격 경로/저장소/schema/grant/customer activation을 추가하지 않는다.

## TDD와 한계

신규 API가 없는 actual RED를 먼저 기록했다. Pinned PHP offline 모델에서 기존 글이
숨겨진 상태→등록→같은 actor 상세 scope 허용, 이전 목록 보존, CAS 이전값,
동일 replay DML 0, 총19→20/20→21 경계, metadata 중복/충돌/expired/actor mismatch,
중간 scope/owner/metadata 변경, 실패/오류/예외 CAS와 읽기 경계를 검사한다.

기존 `next-cms-demo-scope.php` **111 assertions**는 그대로 재검증한다.
신규 helper 테스트는 **107 assertions**이며 synthetic WP/native metadata 함수
모델을 사용한다. 실제 Stage, MariaDB/계정/DB/S3 쓰기 및 HTTP acceptance는 0이다.
`actualAcceptance=false` 범위이며 고객 운영 데이터로 검증했다는 주장은 없다.

최종 helper/기존 scope 및 DemoPilotProtocol/PreviewPhotosProtocol 관련 **21 Python tests PASS**,
production/harness pinned PHP lint **2 PASS**, Python py_compile PASS다. Next 파일 변경은 없다.

변경 범위는 `CmsDemoScope.php`, 신규 `tests/php/next-cms-demo-created.php`, 신규
`tests/test_next_cms_demo_created.py`, 이 문서 4개다. `CmsCreate`는 Root 소유다.
증거: `artifacts/next-cms-cp372-demo-created-{red,green,assertions,related,lint}.log`.
