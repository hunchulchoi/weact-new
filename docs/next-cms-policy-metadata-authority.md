# CP310 개인 정책 metadata의 모호한 허용 차단

## 실제 변경

`CmsBridge`가 개인 정책과 disabled 상태를 읽을 때 `get_user_meta(...,true)`의 첫 행을 authority로 신뢰하지 않는다. 두 키를 각각 `false`로 읽고 실제 native 형태인 **0 또는 1행 list**만 허용한다. 중복·non-list·scalar false/null·SQL `last_error`·native 읽기 예외는 안전하게 닫는다. raw SQL, 오류 원문, 정책 값을 응답/로그에 넣지 않는다.

정책이 설정돼 있으면 version 정수1/resources array 및 resource의 알려진 view/create/edit/delete/publish 값은 boolean이어야 한다. accounts가 있으면 array이고 create/delete는 boolean이다. 추가 정책은 수정·정규화하지 않으며 권한으로 승격시키지 않는다. 안전한 현재 원문 tree는 최대16 top-level keys/100 resources/serialized64KiB/depth16/10000 nodes/array당1000 entries, UTF8 array/scalar이다. 객체·reference aliases·잘못된 UTF8·nonfinite 숫자는 거절한다. 이 제한은 SQL transport가 이미 native cache에 읽은 전체 user metadata를 사전에 제한하는 보증은 아니다.

## 적용되는 권한 경로

- `session()` 및 popup/schedule `managementSession()`은 verified personal authority를 사용한다. 정상 disabled `'1'`은401, metadata 모호성은503이다.
- `policyAllows()`는 verified policy/disabled만 사용한다. 실패는 boolean false로 닫고 읽기 예외가 bootstrap으로 나가지 않는다.
- 게시글 공개/숨김의 publication/visibility predicates는 operator fallback 분기에서도 verified policy를 다시 확인한다. late duplicate/SQL failure가 설정되지 않은 정책으로 해석되지 않는다.
- 내부 `readAuthority()`도 verified policy/disabled를 사용해 기존 workspace/items/revision/canonical detail의 fresh authority comparison에 반영한다. 이 값은 browser DTO가 아니다.

설정 없는 policy(null/빈 문자열)는 weact_client에게 default deny를 유지한다. 기존 unconfigured operator의 edit_weact_contents fallback 및 publication용 publish_weact_contents cap을 그대로 사용한다. 개인 정책이 존재하면 native operator cap보다 그 범위의 view 명시 허용과 operation 허용을 우선하며, view 명시 거부는 edit/publish 허용보다 우선한다. popup/schedule은 기존 관리 resource 계약만 사용한다. 동물 authority·일반 grant·worker gate·실계정 metadata는 바꾸지 않는다.

이 검증은 여러 조회와 마지막 authority recheck 이후 발생할 수 있는 철회를 영구히 막거나 DB 전체를 atomic snapshot으로 만들지 않는다. 실제 writer의 소유권·세션·CAS·트랜잭션 최종 fence는 계속 필요하다.

## TDD와 정확한 파일 범위

`artifacts/next-cms-cp310-policy-metadata-red.log`에서 기존 첫 행 allow가 duplicate policy를 수락하는 실제 RED를 재현했다. `...-focused-green.log`는 pinned PHP 128 assertions PASS. `...-related-green.log`는 기존 bridge/list/revisions/canonical/demo, popup/schedule, public rich/plain 및 mutation/create/visibility/trash/photo-save offline protocol을 포함한 29 tests 중24 PASS, 실제Stage opt-in5 SKIP이다.

기존5개 PHP fixture의 get_user_meta double만 native 계약에 맞춰 scalar=true/list=false로 최소 수정했고 기존 assertions는 유지했다. 변경 소유는 CmsBridge.php, 기존5fixture, 신규focused PHP/Python, 이 문서의9paths이다. 테스트는 read-only mount/network none 또는 기존 local PHP fixture이며 새 native route·role/cap 추가·DB/S3/Stage·Gate·Git·Plane 쓰기0이다. 실제 원격 계정/DB에서 duplicate cleanup을 수행하거나 원문 policy를 고쳤다고 주장하지 않는다.
