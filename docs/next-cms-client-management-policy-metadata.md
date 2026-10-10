# 계정·권한 조회 원문 검증 — CP331

Plane #48. ClientManagementBridge는 현재 actor와 전체 관리 계정의 정책 메타데이터를 bounded plain tree로 확인한 뒤에만 serialize한다. 객체, 참조, 재귀/과도한 깊이·항목 수, 잘못된 UTF8, nonfinite 값은 전체 요청 503으로 처리한다. Native WordPress 메타데이터 읽기 전에 자체 역직렬화를 우회하는 보장은 주장하지 않는다.

12개 알려진 자원의 CRUD 및 publish flag는 실제 boolean이어야 하며 accounts create/delete 역시 boolean이다. 안내 페이지 N/A 저장값은 덮어쓰지 않는다. 알 수 없는 정상 array/scalar 값은 조회 후에도 그대로 보존한다. 깊이16/노드10000/배열1000/정책64KiB/자원100/상위키16 한계는 기존 native policy/입력 처리와 맞춘다.

직접 __serialize 부작용이 발생한 actual RED `artifacts/next-cms-cp331-metadata-red.log`를 보존하고 fix 후 actor/target/unknown 보존/전체 실패 및 기존 Input/reauth/writer/REST 통합은 `artifacts/next-cms-cp331-metadata-green-final.log`로 검증한다. 실제 계정·fixture·Stage 쓰기는 없다.

Actor roles/allcaps도 serializer와 authority stamp에 도달하기 전에 같은 bounded plain tree로 검증한다. 객체·참조가 남아있는 현재 권한 proof를 승인하지 않는다. 실제 actor malformed caps/role RED는 `artifacts/next-cms-cp331-actor-shape-red.log`이며 기존 metadata fields의 부재(unset)는 정본을 강제로 보완하지 않고 보존한다.
