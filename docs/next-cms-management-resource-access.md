# CP342 팝업·일정 CMS 메뉴 권한 연결

## 실제 변경

팝업·일정은 이미 `CmsBridge::managementPermission()`으로 메뉴 정책을 확인했다. CP342는 그 기능을 새로 생겼다고 주장하지 않는다. 기존 경계에서 정책 재조회 SQL/스키마 실패가 boolean `false`로 변환되어 403으로 축소되고, fixture 메타데이터를 읽는 동안 정책이 중복 행으로 변경되어도 마지막 단일 값만 authority에 들어가는 문제를 수정했다.

`ClientManagementResourceAccess::authorize(resource, operation)`은 두 번의 현재 signed-cookie/session·사용자·메타데이터 확인 결과가 같은 경우에만 내부 `{session, authority}`를 반환한다. `permission()`은 `true | WP_Error`를 반환한다. resource는 `popups | schedules`, operation은 `view | create | edit | delete`만 받는다. 내부 authority는 브라우저 응답용 DTO나 이후 요청의 영구 grant가 아니다.

## 정책 의미

- `weact_client` 단독 역할은 저장된 version 1 정책의 해당 메뉴 `view:true`와 요청 동작 `true`가 모두 필요하다. 누락·unset·false는 403이다. `read`/`weact_manage`/역할 이름만으로 개인 CRUD를 허용하지 않는다. 혼합 client 역할도 거절한다.
- 개인 정책이 있는 다른 native 사용자도 같은 명시적 메뉴 정책을 적용한다. 정책이 없는 non-client의 기존 `edit_weact_contents` cap fallback만 유지한다. 관리자 역할 이름 자체를 새 grant로 사용하지 않는다.
- `read` cap, native cookie, 비활성화 상태, 현재 demo resource scope를 확인한다. disabled/auth 상실은 401, 정상 거절은 403, 잘못된 저장값/SQL/스냅샷 실패는 비밀 정보 없는 503이다.
- policy/disabled는 각각 0 또는 1행만 허용한다. plain tree를 serialize **이전**에 검사한다. object, reference/recursive, 깊이 16 초과, 10,000 nodes 초과, 각 배열 1,000항목 초과, invalid UTF-8, 비유한 float, serialize 크기 64KiB 초과는 거절한다. 다른 resource의 known CRUD/publish 및 accounts create/delete도 boolean이어야 한다. 정상 unknown scalar/array 메타데이터는 수정하지 않는다.

## 실제 연결 위치

`PopupBridge`와 `ScheduleBridge`의 session/listing/context가 새 helper를 사용한다. fixture marker/grant 조회 오류를 각각 즉시 확인하고, fixture/ledger 조회 뒤 메뉴 권한을 다시 확인한다. 목록의 정상 동작 거절만 false로 표시하며 SQL/스키마/인증 실패를 permission flag false로 숨기지 않는다. 기존 private/no-store, Cookie Vary, nonce, read/write gate, fixture scope와 DTO는 유지한다.

기존 mutation writer가 생성/수정을 `id === null` 여부로 분류하여 부르는 context가 이 연결을 그대로 사용한다. initial, locked, replay, write/readback, pre-COMMIT, post-COMMIT 모두 현재 메뉴 권한을 재검사한다. 수정/중단은 `edit`, 신규 stopped 항목은 기존대로 `create`를 사용한다. delete helper는 이후 용도이며 새 삭제 동작을 제공하지 않는다. 기존 트랜잭션/receipt/CAS writer는 변경하지 않았다. COMMIT 뒤 거절은 이미 커밋된 결과를 보상 삭제하지 않는다.

두 bridge의 pure `require_once`는 helper 정의만 읽는다. 자체 등록이나 write gate 활성화는 없다. 중앙 plugin loader 변경은 Root의 별도 통합 범위다.

## 검증과 한계

네트워크 없는 pinned WordPress PHP 컨테이너에서 실제 helper/bridge/writer를 synthetic WP/DB doubles와 실행한다. missing module, 늦은 중복 정책, fixture metadata SQL failure의 genuine RED를 보존했다. 개인 허용/거절, cap fallback, malformed metadata와 `__serialize` 실행 0, cookie/역할/disabled 변경, 동작 flag 오류 전파, locked/replay/late rollback/aftercommit 거절을 검증한다. 기존 팝업·일정 native 입력·원자성 검사와 Next fixed-source adapter 회귀도 실행한다.

이는 실제 고객 계정·DB·S3·Stage HTTP 검증이나 외부 callback의 원자성을 증명하지 않는다. WP 메타데이터 API가 이미 디코딩한 값의 검증이며 저장값 SQL 크기 제한 플랫폼을 새로 만들지 않는다. 요청 사이 cache, 범용 WP 인증 provider, 새 계정/자료/API, schema/index, 고객 write activation은 없다.

## CP343: 소식 게시판 표시 설정용 최소 확장

공통 helper의 허용 메뉴에 `CmsCategory::TABS`의 **키**로 만든 `stories.rescue`, `stories.animal_updates`, `stories.press`, `stories.notice`, `stories.report`를 추가했다. 팝업·일정 2개와 합쳐 7개이며, 한글 label을 resource ID로 사용하지 않는다. 기존 표시 순서와 정본 5분류를 유지한다. `all`, 별칭 `story`/`donations`, `stories.intro`, about/volunteer/donate 페이지, adopt, unknown/대소문자 변형은 정책 flag가 있어도 허용하지 않는다. `CmsCategory.php` pure 정의만 require하며 기존 route/DB 기능을 실행하거나 등록하지 않는다.

게시판 표시 설정은 이 helper의 `authorize('stories.<tab>', 'view' | 'edit')`를 사용할 수 있다. resource 허용 범위만 넓혔고 현재 cookie, 두 snapshot equality, raw policy/disabled/역할/cap bound, 명시적 개인 view+동작, 기존 정책 없는 non-client `edit_weact_contents` fallback, demo scope, 오류 구분은 동일하다. CRUD가 추가 메뉴에 유효하더라도 신규 콘텐츠 쓰기나 게시판 설정 endpoint를 이 모듈이 제공하지 않는다. PopupBridge/ScheduleBridge 및 기존 Python runner는 CP343에서 수정하지 않았다. 실제 표시 설정 adapter 연결은 다른 소유 범위다.

실제 소식 메뉴 허용이 기존 helper에서 403으로 거절되는 RED부터 추가했고, 5분류 각 CRUD 허용/거절·누락/다른 tab/view/operation/global cap/role fallback·late policy/SQL/cookie/role/disabled/duplicate/malformed other resource·허용 밖 메뉴 거절을 검사한다. 이 확장은 WP 범용 인증 플랫폼이나 고객 write 활성화가 아니다.
