# CP377 링크카드 공개 사진 회귀 복구

## 원인

기존 링크카드 썸네일 테스트는 공개 `CmsMedia::serve()`를 호출하면서 DB double을 제공하지 않았습니다. 최신 공개 경로는 기존 post cache 대신 bounded owner/attachment/metadata SQL snapshot을 읽습니다. 공유 fixture도 `WP_Post(object)` 생성, `get_post_metadata` 필터, `get_post_thumbnail_id(WP_Post)` 입력을 지원하지 않아 정상 공개 참조가 404로 거절되었습니다.

수정 전 고정 PHP 이미지에서 원래 `public card derivative GET reads canonical saved reference` 실패를 재현했습니다. 제품 경로의 fallback이나 공개 권한 정책은 수정하지 않았습니다.

## 테스트 모형 변경

- 링크카드 fixture에 현재 메모리의 owner/attachment/metadata를 반환하는 SELECT-only snapshot double을 추가했습니다. owner CASE byte cap, metadata aggregate cap 및 LIMIT 계약을 모형과 query assertions에 반영합니다.
- 공유 `next-cms-media.php` double은 기존 정수 생성자를 유지하며 native row object 생성도 허용합니다. 메타데이터 필터 반환을 전달하고 썸네일 조회의 native object/id 입력을 정규화합니다.
- 기존 media 30개·link thumbnail 32개 assertions는 삭제·완화·skip 없이 유지했습니다.
- 추가 snapshot 37개 assertions는 별도 count로 보고합니다. 정상 12 bounded reads, scoped filter cleanup, storage 이전 owner/reference/manifest drift, storage 이후 전체 owner drift, SQL 실패, owner/metadata 상한, stale route identity, 실패 후 정상 복구를 확인합니다.
- 기존 공개 publication/reference 철회 및 private session/owner/fence/library 회귀도 그대로 실행합니다.

## 증거 범위

이 fixture는 합성 메모리 DB와 storage bytes를 사용합니다. 실제 고객 원문·Storage·SQL 연결이나 운영 사진 읽기는 수행하지 않았습니다. query producer bound 문자열과 해당 모형을 검증하며 실제 MariaDB 실행계획·원자성 증거는 아닙니다. 제품 `CmsMedia`와 공유 권한 API는 변경하지 않았습니다.

`artifacts/next-cms-cp377-link-thumbnail-red.log`에 기존 실패를 보존했고, GREEN 및 관련 native public bounded 회귀 로그를 별도로 남깁니다. Python 2 tests, 공유 media 30, 추가 bounded 모형 167, 실제 고정 WordPress metadata/thumbnail 함수 경로 165 assertions가 통과했습니다. Stage/DB/Git/Plane mutation 및 write gate 활성화는 없습니다.
