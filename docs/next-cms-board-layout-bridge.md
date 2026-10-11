# CP345 — 탭별 게시판 표시 설정 native bridge

## 실제 설정과 닫힌 연결

`BoardLayoutBridge`는 기존 `CmsBoard`의 `weact_board_layouts` 옵션을 읽고,
승인된 synthetic fixture에서 한 탭의 표시 방식만 저장하는 CMS 모듈이다.
기존 게시글·분류·사진·공개 정책·테마 설정·역할을 변경하지 않는다.
이 체크포인트에서는 클래스 파일만 제공하며 main loader, bootstrap 등록 호출,
fixture 생성, grant/ledger provisioning, stage 또는 고객 옵션 변경은 하지 않았다.

공개 API는 `register()`, `snapshot()`, `save(array)`, `session()`,
`permission(request)`, `parse(string)`, `enabled()`, `optionName(run)`이다.

- Bootstrap: GET `admin-post.php?action=weact_board_layout_session`
- 조회: GET `/wp-json/weact/v1/next-cms/board-layouts`
- 저장: POST `/wp-json/weact/v1/next-cms/board-layouts/save`
- 저장 입력: exact `{resource,layout,version,mutationId}`, JSON UTF-8 ≤8192 bytes.
  Decoded duplicate keys, extra keys, non-string fields, invalid UUID4/version은 거절한다.
- 조회/저장 응답은 동일한 exact 페이지다.

```text
{actor:{id,label},version:'sha256:'+64hex,writesEnabled:boolean,
 tabs:[{resource,label,layout,canEdit}]}
```

탭 순서는 `stories.rescue`, `stories.animal_updates`, `stories.press`,
`stories.notice`, `stories.report`이고 label은 현재 `CmsCategory::TABS`다.
Layout은 gallery/board/feed 세 값뿐이다. Label은 최대 250 Unicode scalar,
1000 UTF-8 bytes이며 actor ID는 positive JS-safe integer다.
DTO에 nonce, cookie, raw policy, fixture grant, ledger를 넣지 않는다.

## 읽기 권한과 정본

`ClientManagementResourceAccess::authorize()`의 실제 signed session/current
metadata authority를 사용한다. 다섯 story 메뉴 중 하나라도 view가 허용되면
공개 화면에도 사용되는 다섯 layout을 조회할 수 있다. 다른 탭의 view/edit가
거절되면 그 탭의 canEdit은 false다. 각 탭의 canEdit은 현재 view+edit,
닫힌 쓰기 환경, 정확한 fixture 소유 grant가 모두 맞을 때만 true다.
단순 역할 이름이나 canManage를 새 권한으로 추론하지 않는다.
일반 tab별 FORBIDDEN403만 false로 취급하며 AUTH_REQUIRED401이나 malformed
metadata/SOURCE_UNAVAILABLE503은 전체 페이지 실패다.

옵션은 cache를 거치지 않는 bounded native SQL로 같은 요청 안에서 두 번 읽는다.
콜레이션상 같은 이름의 다른 원문 옵션, 중복 행, SQL 오류, 큰 value는 503이다.
현재 actor/policy/cookie를 다시 비교해 요청 중 권한이 바뀌면 403/401,
옵션 원문이 바뀌면 409로 실패한다. Version은 actor/원문 option row/effective
layout의 digest다. 현재 canEdit과 버전은 영구 권한 영수증이 아니다.

정상 5-key 배열은 기존 `CmsBoard::sanitize`를 사용한다. 기존 6-key
all+5tabs 및 4-key all/story/notice/report도 `CmsBoard::layouts`와 같은
projection이다. 4-key의 press는 기존 DEFAULTS.press를 사용한다.
누락/잘못된 저장 배열은 기존 읽기 defaults를 정직하게 표시한다. 이런 값을
저장으로 덮지는 않으며 저장에는 실제 존재하는 정상 4/5/6-key 옵션이 필요하다.
누락/비정상 layout 옵션 또는 아직 없는 fixture ledger는 쓰기 flags가 false다.
사전 ledger가 malformed하면 정상 저장 대상으로 표시하지 않고 전체 503이다.
Legacy 저장 성공 시 raw 구조는 ordered 5-key 배열로 바뀌며 all/story 키는
남기지 않는다. 요청 탭 외 네 effective layout은 바뀌지 않는다.

## 승인된 fixture 쓰기 전제

기존 환경이 모두 맞아야 한다: bridge enabled, WRITE_SCOPE=fixture,
DATA_SCOPE=weact-new, WordPress staging, 정확한 weactnew users/usermeta/options
세 테이블. 다음 자료는 **사전 존재**해야 하며 모듈이 만들지 않는다.

- Actor login: `nextcms_board_actor_<compact lowercase UUID4 run>`
- `_weact_next_board_fixture_run`: 단일 run 문자열
- `_weact_next_board_fixture_grant`: 단일 ordered
  `{version:1,run,actor,option:'weact_board_layouts',expiresAt}` 배열
- expiresAt은 integer Unix seconds이며 현재 이후 최대 24시간
- Ledger option: `weact_next_board_<compact run>`

Ledger는 PHP `json_encode`와 byte-identical canonical JSON, ≤512 KiB다.
초기 receipts는 빈 배열이고 최대 100건이며 shape/order는 다음과 같다.

```text
{version:1,run,actor,option:'weact_board_layouts',expiresAt,receipts}
receipts[mutationId] =
 {requestHash,beforeVersion,afterVersion,afterRawHash,authorityHash}
```

RequestHash는 actor와 exact4 canonical input의 SHA256 digest다. Raw option과
private authority는 RAM에서 검증하며 ledger에는 digest만 저장한다.
Cookie/nonce/password나 policy 원문을 ledger에 저장하지 않는다.

## 소유 트랜잭션과 재전송

1. 현재 view/edit와 승인 fixture/grant/ledger를 확인한다.
2. 외부 transaction 또는 autocommit-off를 거절한다. 세 테이블 InnoDB와
   usermeta user_id BTREE를 확인하고 소유 REPEATABLE READ transaction을 시작한다.
3. Actor row, 전체 user_id metadata range와 insertion gaps, 옵션 및 ledger를 잠근다.
   Actor metadata ≤1000 rows, 각 raw value ≤64 KiB, 전체 ≤8 MiB이며 값 조회 전에
   byte sum을 확인한다. 알려진 보안 키 외 unknown metadata도 원문 보존을 검사한다.
4. 현재 version/권한을 다시 확인하고 요청한 한 탭만 변경한다. Option_id, binary
   option_name, binary option_value를 함께 조건으로 사용하는 raw CAS를 수행한다.
   두 번째 CAS로 같은 transaction에 receipt를 저장한다.
5. 예상 full page, 현재 actor metadata, 옵션, ledger, 권한을 재검증하고 COMMIT 한 번.
   커밋 이후에도 재검증한 현재 페이지만 반환한다.

Real wpdb에서는 mysqli object/handle/thread를 고정하고 strict driver mode를 사용한다.
Query guard는 SELECT, wrapper의 transaction control 및 현재 CAS의 exact SQL만
허용한다. Hook의 임의 DML/COMMIT/DDL/autocommit 변경은 거절한다. 재연결이나
자동 재시도는 없다. 실패 시 원래 pinned connection의 소유 transaction만 rollback한다.
Cleanup 완료까지 reentry guard를 유지하고 옵션/user caches를 비운다.

새 요청의 effective layout이 같으면 NO_CHANGE422, stale version은 CONFLICT409다.
같은 UUID는 no-change 판단 전에 receipt를 찾는다. 현재 signed authority와 승인
fixture, exact request hash/beforeVersion, 현재 afterVersion/raw option/authority digest가
모두 같을 때만 DML 없이 같은 현재 페이지를 반환한다. 다른 설정 변경이나 권한 변화는
재전송의 새 권한으로 인정하지 않는다.

커밋 응답이 불확실하거나 커밋 후 권한이 철회되면 성공으로 표시하지 않는다.
이미 종료된 transaction에 보상 UPDATE를 하지 않으며 원래 UUID 재전송의 native
receipt 판정이 필요하다. 파일 CAS/권한 조회가 모든 외부 native writer를 정지시키는
전역 CAS라는 보장은 없다. 실제 MySQL concurrency/connection failure 및 원격 stage
원자성은 이 synthetic pure 검사로 증명하지 않았다.

## HTTP와 증거

REST는 GET/POST의 고정 경로와 query 없음, signed cookie+현재 nonce를 요구한다.
모든 다른 method는 405/Allow이며 HEAD response data는 null이다.
Private no-store, Vary: Cookie, nosniff, noindex headers를 성공/실패에 적용한다.
실패는 고정 code만 노출하고 raw SQL/option/grant를 응답·로그에 출력하지 않는다.

실제 missing-module RED는 `artifacts/next-cms-cp345-board-layout-red.log`다.
Pinned PHP 실행 및 Python runner는 실제 `CmsBoard`와 resource authority helper를
함께 사용하고 disposable memory database로 owned transaction/CAS/rollback을 검사한다.
기존 게시판/권한 helper 회귀와 lint도 실행한다. Fixture/customer/network 쓰기는 없다.
최종 pinned native 본문 검사는 270 assertions이고 bootstrap HEAD 검사는 별도다.
관련 Python 6개 검사와 PHP source/test lint 2개가 통과했다.

```sh
python3 -m unittest tests.test_board_layout_bridge tests.test_cms_board tests.test_client_management_resource_access
```
