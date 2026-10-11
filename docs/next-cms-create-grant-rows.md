# CP373 CMS 생성 grant 단일 행 검증

`CmsCreate::grant()`는 `_weact_next_cms_fixture_create_grant`를 `get_user_meta(actor, key, false)`로 읽습니다. 정확히 한 행인 PHP list만 허용한 뒤 기존 version/run/resources/expiry 검증을 적용합니다. 동일한 유효 값이 두 행에 있어도 첫 행을 권한 정본으로 선택하지 않습니다. 미설정, 중복, 비정상 반환 구조는 생성 가능 표시와 실제 생성 모두 거절합니다.

기존 단일 fixture grant, 중앙 생성 권한, 만료, write scope, resource 제한 및 요청 UUID 재시도 계약은 유지합니다. 기존 transaction 내부의 grant 재검증에도 같은 규칙이 적용되어 생성 도중 중복으로 바뀌면 생성물·revision·projection·receipt를 롤백합니다.

## 검증

- 고정 WordPress PHP 이미지에서 network none / 저장소 read-only로 실행했습니다.
- 실제 수정 전 중복 첫 행 허용 회귀가 실패했습니다: `artifacts/next-cms-cp373-create-grant-red.log`.
- 수정 후 생성 67 assertions 및 기존 생성 입력·mutation·demo scope 회귀가 통과했습니다.
- 불명확한 grant 초기 거절은 할당 및 transaction 쿼리 없이 처리됩니다. 생성 중 중복은 전체 할당 롤백을 검증합니다.

## 범위

이 변경은 grant 행의 모호성을 차단합니다. actor fixture marker 전체 검증, 생성 후 demo scope 확장, 공개 HTTPS pilot 허용, 전역 쓰기 gate 활성화를 구현하거나 검증하지 않습니다. 실제 Stage/고객 DB/Storage 변경 및 HTTP qualification은 수행하지 않았습니다. SQL doubles의 rollback 증거를 실제 MariaDB 원자성 증거로 간주하지 않습니다.
