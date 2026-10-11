# CP375 현재 CMS fixture scope 저장 경계

## 실제 수정한 문제

기존 `CmsBridge::postFor()`는 `CmsDemoScope::allowsPost()`를 통해 다른 run, 만료된 scope, 중복 scope, scope 밖 글을 이미 차단했습니다. 이 초기 읽기 거절을 새 저장 기능으로 간주하지 않습니다.

수정 전에는 저장 hook 중 계정 scope가 삭제되면 `absent`가 기존 제한 없는 동작으로 해석되어 최종 검사가 통과할 수 있었습니다. 글의 fixture marker도 `single=true` 첫 행만 신뢰하여 중복 행이 편집 가능 표시를 열었습니다. 두 경우 모두 실제 제품 클래스와 합성 native doubles로 실패를 재현했습니다.

## 저장 권한 계약

- `CmsMutation::editable()`은 fixture marker가 정확한 단일 list 행인지 확인합니다. 기존 write gate, owner, 상태별 권한은 그대로 필요합니다.
- 기존 `CmsDemoScope::authority()`를 fresh user metadata cache eviction 후 읽습니다. scope는 쓰기 권한을 부여하지 않습니다.
- scoped 계정은 기존 `allowsPost()` membership과 현재 글의 board/public UUID 단일 행을 만족해야 합니다.
- 저장 시작의 원문 authority를 locked 검사, 최종 검사, COMMIT 직전 검사와 정확히 비교합니다. scope 삭제·교체·만료·중복·TTL 변경 또는 현재 actor 변경을 허용하지 않습니다.
- scope가 처음부터 없으면 기존 fixture 저장 계약을 유지합니다. 저장 중 새 scope가 생겨도 이전 권한으로 완료하지 않습니다.
- metadata/body 검증 hook 이후에도 다시 확인하여 철회된 authority에서 COMMIT하지 않습니다. 거절은 기존 transaction rollback 및 cache cleanup 경로를 재사용합니다.

## 검증과 한계

합성 테스트는 실제 `CmsDemoScope`, `CmsCategory`, `CmsMutationInput`, `CmsMutation`을 사용합니다. session/central permission/projection/DB는 doubles이며 native `postFor`의 기존 scope 읽기 거절을 반영합니다. fresh cache, 다른 run, expiry, duplicate scope/글 identity, owner lock 시 철회, update hook 철회, 최종 metadata read hook 철회, exact receipt replay, absent scope 저장을 검증합니다.

고정 PHP 이미지·network none·read-only source에서 전용 47 assertions 및 mutation 48 / lifecycle 73 / visibility 113 / trash 93 / create 67 / upload 82 / link prose 36 assertions가 통과했습니다. Python 전용 wrapper도 1 test 통과했습니다. 기존 upload double의 `get_post_meta(..., false)`가 scalar를 반환하던 한 줄을 실제 WordPress의 list 반환으로 교정했고, 기존 업로드 assertions는 유지했습니다. RED 로그는 `artifacts/next-cms-cp375-mutation-{scope,late-scope,final-read}-red.log`에 보존했습니다.

이 검사는 확인 시점의 현재 authority를 읽습니다. 별도 connection에 대한 전역 권한 CAS나 실제 MariaDB atomic qualification을 주장하지 않습니다. 기존 native session/중앙 정책 검사는 계속 필요합니다. 고객 자료 쓰기 허가, public pilot 활성화, 전역 BoardLayout 설정 쓰기, actor marker migration 또는 CmsCreate scope 기록 변경은 포함하지 않습니다. 실제 Stage/DB/Storage 쓰기는 수행하지 않았습니다.
