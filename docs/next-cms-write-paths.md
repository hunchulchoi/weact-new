# Next CMS 저장 경로 — CP56–80

기준: `feat/next-cms`, 2026-10-10. 관련 Plane: WK158999-53 / 54 / 57 / 58 / 62.

## 적용 범위

현재 실제 자료는 읽기 전용이다. `CmsMutation`의 저장은 stage에서 별도로 만든 본인 fixture에 한정한다.

CP80의 [현재 세션 로그아웃](next-cms-logout.md)은 native 인증 작업으로 별도 처리한다.
콘텐츠 disabled gate를 유지하면서 현재 토큰만 폐기하며, 계정의 콘텐츠 권한이나
고객 자료·미디어를 변경하지 않는다.

- `WEACT_NEXT_CMS_BRIDGE_ENABLED=1`, `WEACT_NEXT_CMS_WRITE_SCOPE=fixture`
- 환경 `staging`, 데이터 범위 `weact-new`, 테이블 접두사 `weactnew_`
- UUID 형식의 `_weact_next_cms_fixture_run` 마커
- 현재 로그인 사용자가 작성한 `draft`, CP65 별도 lifecycle grant가 있는 `publish`, CP68 별도 edit grant가 있는 `private/future`
- 개인 리소스 권한의 `view`와 `edit`가 모두 true
- 관리자·운영자는 개인 권한 외에도 기존 `edit_post` 권한을 확인

실제 자료의 원문, UUID, 카테고리, 작성자, 원본 URL을 바꾸는 쓰기는 열지 않았다. 신규 활동글 초안은 CP64 서버 grant를 가진 fixture에서 검증한다. fixture 게시·초안 전환은 CP65, managed 이력의 내용 복원은 CP66, 휴지통·초안 되돌리기는 CP67 범위다. 비공개·예약은 CP68 fixture에서 검증한다. 실제 자료 쓰기·영구 삭제와 전체 서비스의 단일 쓰기 경로 전환은 후속 범위다. 현재 제한은 별도 승인을 요청하는 절차가 아니라 아직 검증되지 않은 기능을 여는 것을 막는 구현 게이트다.

## CP64 신규 초안 할당

`POST /api/cms/create`는 제목·활동 resource·분류·생성 UUID만 받는다. 온라인 세션과
만료되지 않은 서버 fixture grant 및 view/create/edit 권한을 검증하고 사용자 행을 잠근다.
READ COMMITTED에서 잠금 뒤와 COMMIT 직전 세션·권한·grant를 다시 읽는다.

native WP 생성 API로 draft·작성자·새 공개 UUID·분류·빈 문단·초기 version1을 저장한다.
초기 원문 snapshot version2와 native 생성 리비전의 대표사진0, domain draft 프로젝션,
origin 메타 및 생성 receipt를 같은 트랜잭션에서 기록하고 정본·프로젝션·리비전을 재검증한다.
실패하면 신규 글과 메타·이력·프로젝션·receipt 모두 롤백하고 신규 객체/옵션 캐시를 비운다.
WP 자동 재연결/SQL 재실행을 차단하는 동일 mysqli 연결 가드도 적용한다.

receipt는 autoload=false 옵션 `weact_nextcms_create_{actor}_{생성UUID without dashes}`에
origin의 version/actor/run/resource/mutationId/requestHash와 id/publicId를 기록한다.
이는 사용자 행 잠금과 옵션 이름 유일성으로 동시 재시도를 직렬화하는 내구성 기록이며
20개 제한으로 과거 생성 UUID를 잊지 않는다. 같은 요청은 현재 기존 초안을 읽어 반환한다.
다른 요청이나 origin/소유자 불일치는 409이며 새 글을 만들지 않는다.

새 글 제목 화면은 생성 실패 시 입력과 같은 요청 UUID를 보존한다. 중복 제출을 막고
다른 메뉴로 이동한 뒤 도착한 응답은 새 화면을 바꾸지 않는다. 생성 성공 후에는 실제
owner ID를 가지고 기존 편집·업로드를 사용한다. 생성 자체에는 S3 쓰기나 미디어가 없다.

## CP65 공개 상태 전환

공개·초안 전환은 save 트랜잭션을 재사용하되 서버 lifecycle grant와 명시적인 발행 권한을
추가한다. 공개 상태의 일반 save는 상태·공개 날짜를 유지하며 implicit draft intent로 내리지 않는다.
새 publish는 draft에서만 허용하고 서버 GMT 현재 시각과 사이트 시간대를 한 번 선택한다.
unpublish는 공개 날짜를 유지하는 명시적 초안 전환이다. 미래 날짜의 published owner도 거절한다.

잠금 전, 행 잠금 뒤, COMMIT 직전에 action별 권한과 같은 서버 grant를 재검증한다.
상태/제목/본문/대표사진/날짜/버전/receipt와 domain 공개 상태·날짜·작성자 프로젝션을 확인한다.
SQL DATETIME(6)의 정확한 0 소수초 표기 `.000000`과 native 초 단위 표기는 같은 시각으로
비교한다. 다른 날짜나 0이 아닌 소수초는 거절한다.
UUID·slug·작성자·암호·분류·원본 URL/날짜·creation origin 및 기존 원문 snapshot을
locked owner와 비교해 native hook이 허용한 입력 외 필드를 바꾸면 롤백한다.
리비전 `_weact_next_cms_revision_lifecycle`의 `{version:1,status,date,dateGmt}`는 부모의
당시 상태·local/GMT 날짜다. native revision row의 inherit 상태와 구분한다. 첫 controlled
save 전 `_weact_next_cms_original_lifecycle`에 같은 형식으로 한 번 기록하고 덮어쓰지 않는다.
초안 생성의 최초 리비전도 상태/날짜를 기록한다. 내용 복원은 아래 CP66 계약을 따른다.

same UUID replay는 결과가 publish여도 동작하지만 이후 버전이 달라진 과거 publish receipt로
재발행할 수 없다. native APIs/hook 흐름을 유지하고 외부 Nori/Relevanssi 후처리는 COMMIT 뒤에
예약한다. 비공개 상태와 digest 불일치인 검색 후보는 기존 search 공개 자격 검사로 제외한다.
현재 pinned WP core의 `_publish_post_hook`은 `publish_post`에만 연결되어 있어 이 CPT의
전환은 pingback hook을 실행하지 않는다. `transition_post_status` core cache 정리는 유지한다.

## 요청 및 세션

### CP66 수정 이력 복원

복원은 `CmsMutation`의 같은 트랜잭션을 사용한다. 별도 최대1시간 복원 grant와 온라인
view/edit·owner/run을 확인하며 공개 글은 `editPublished`도 필요하다. 현재 글을 먼저,
선택한 리비전을 다음으로 잠그고 현재 글/리비전의 fingerprint를 검사한다. 클라이언트는
서버가 읽을 revision ID/hash만 지정한다. 요청 hash는 서버가 본문을 선택하기 전에
정확한6개 입력으로 생성하여 같은 UUID의 save/restore 및 다른 source 재사용을 거절한다.

선택한 리비전은 inherit, 같은 부모/작성자, 비자동저장, 단일 featured/lifecycle 메타와
지원하는 native 본문만 허용한다. fingerprint에는 본문·제목·요약·native row identity/날짜와
리비전 메타를 포함한다. 원문의 제목/본문과 당시 대표사진을 적용하고 현재 공개 상태/
local·GMT 날짜/요약·source identity를 보존한다. 새 전/후 리비전을 만들고 restore receipt에
`restoreSource:{id,version}`을 남기며 과거 리비전이나 원문 snapshot은 수정하지 않는다.

사진·갤러리·표는 지원하는 native 정본 바이트를 그대로 복원한다. attachment ID를 정렬해
잠그고 manifest·UUID/version/SHA·fence, inherit 상태·부모·작성자 및 동일 run/resource의
정확한 saved pending 메타를 검증한다. saved 사진은 과거 pending 만료 날짜가 지나도
복원할 수 있지만 pending 상태의 사진을 복원으로 승격하지 않는다. 대표사진-only 참조도
같은 검사에 포함한다. S3 PUT/DELETE나 업로드 receipt 갱신은 없다.

COMMIT 직전 복원 grant·온라인 정책/토큰·원문 identity/snapshot·선택한 리비전 hash·
모든 사진 proof를 다시 검증한다. 실패 시 원자 롤백 후 신규 리비전, 선택한 리비전,
owner 및 검사한 사진 캐시를 비운다. native hooks/프로젝션과 COMMIT 뒤 검색 예약은
기존 저장 경로와 같다. fixture의 검색 후처리 실패는 아래 CP69 계약으로 재처리한다.

미리보기 본문은 별도 복원 권한을 확인한 뒤 반환하며 마지막 private scan 뒤 온라인
권한과 현재 글 버전을 다시 확인한다. Next는 inert preview로 정제하여 이미지/URL을
제거한다. 원천 snapshot·계정·S3 키나 과거 사진 bytes를 미리보기에 반환하지 않는다.

브라우저 → `POST /api/cms/save` → 온라인 WP 세션 확인 → 고정된 `POST /weact/v1/next-cms/save`.

- 브라우저 Origin은 별도로 검증한 `WEACT_CMS_PUBLIC_ORIGIN`과 비교한다. 프록시의 내부 URL이나 요청 Host를 권한 근거로 삼지 않는다.
- Next 서버만 WP 쿠키와 REST nonce를 사용한다. React 응답에 이 값들을 넣지 않는다.
- 허용 키는 `id`, `resource`, `version`, `title`, `html`, `category`, `intent`, `mutationId`, 선택적 `featuredMedia`다. actor·상태·소스 URL 등을 전달할 수 없다.
- HTML UTF-8 2MiB, 제목 300문자/1200바이트, JSON 요청 3MiB 한도다. 응답은 JSON escape를 고려한 13MiB 한도로 읽는다.
- Next 저장 모드는 승인된 stage/loopback 소스와 loopback 공개 Origin의 `fixture` 조합에서만 열린다. 기본값은 꺼짐이다.

## 트랜잭션 순서

1. 관련 테이블의 InnoDB 엔진 확인.
2. mysqli 예외 모드와 연결 핸들 검사를 설정해 WP의 자동 재연결·SQL 재실행을 차단.
3. `START TRANSACTION` 후 정본 글 행을 `SELECT … FOR UPDATE`로 잠금.
4. 글·메타와 사용자의 객체 캐시를 비우고 현재 사용자를 재설정. 세션 토큰, 계정 활성 상태와 개인 권한을 다시 검사.
5. 현재 정본 버전과 입력 버전 비교. 불일치하면 409, 본문 갱신 없음.
6. 저장 UUID의 기존 기록 확인. 같은 사용자·요청·현재 결과 버전이면 이전 성공 응답을 반환. 다른 입력으로 UUID를 재사용하면 409.
7. 최초 원문의 제목·본문·요약을 `_weact_next_cms_original_snapshot`에 한 번만 보존. CP62 신규 snapshot은 version2이며 native 대표사진 ID도 보존한다. 기존 snapshot은 변경하지 않는다.
8. 수정 전 네이티브 리비전, 허용된 정본 상태/날짜와 선택적 native 대표사진 갱신, 엄격한 도메인 프로젝션 동기화, 수정 후 리비전을 저장. bridge가 관리하는 각 리비전에는 `_weact_next_cms_revision_featured`도 기록한다.
9. 증가하는 버전 카운터, 최근 20건의 요청 영수증, 검색 후처리 마커를 같은 트랜잭션에 기록.
10. COMMIT 후 버전별 검색 작업을 예약하고 마커를 유지한다. 실제 색인/비공개 제거를 검증한 worker만 일치하는 마커를 제거한다. 후처리 실패가 이미 커밋된 정본의 실패로 표시되지 않게 한다.

SQL·리비전·프로젝션·메타·COMMIT 실패는 롤백한다. 부모 글, 생성된 리비전과 메타 객체 캐시 및 옵션 캐시를 제거한다. DB 연결이 끊긴 경우에는 예외를 받아 동일 SQL이 새 autocommit 연결에서 실행되는 것을 막는다.

## 저장 훅과 원문 보존

`wp_update_post(..., true, false)`는 `wp_after_insert_post`를 생략하지만 `save_post` 등 모든 훅을 생략하지는 않는다.

- 기본 `save_post`의 `Cms::syncPost`(30)를 이 요청 동안 해제하고 트랜잭션 안에서 한 번 명시적으로 호출한다. finally에서 복구한다.
- `Cms::syncPost(..., strict:true)`는 실패를 예외로 전달하고 전역 동기화 오류 옵션을 지우지 않는다.
- controlled writer는 커밋 후 `CmsEffects::enqueue`만 호출한다. 버전 없이 보관한 과거 비공개 snapshot의 `CmsSearch::enqueue`가 새 공개 색인을 지우지 않도록 직접 호출을 제거했다. Nori 원격 호출은 정본 트랜잭션에서 실행하지 않는다.
- `CmsMedia::stripSavedNonces`(20)는 계속 적용된다. 저장 결과가 받아들인 제목·본문 바이트와 다르면 롤백한다.
- 수동 리비전 생성 동안 WP의 공백 정규화에 따른 변경 생략을 해제한다. 공백만 바뀐 본문도 정확한 리비전을 만든다.
- CP64에서는 검증한 평문 제목의 bare ampersand를 KSES가 엔티티로 바꾸는 경우, 해당 owner와 자식 리비전의 `wp_insert_post_data` 안에서 알려진 KSES 결과만 원래 평문으로 되돌린다. 임의 훅의 다른 변형은 되돌리지 않고 정본 바이트 검사에서 거절한다. 본문 필터는 그대로 적용하며 finally에서 제목 필터를 제거한다.
- 지원하지 않는 Gutenberg 주석, 레거시 표, 속성 등은 지워서 저장하지 않는다. 기본 텍스트 서식과 CP61 정형 사진·CP62 정형 갤러리·CP63 정형 표·CP70 정형 링크 카드를 편집한다.

현재 native 업데이트 차단은 마커가 있는 테스트 글에 한정된다. 다른 서버의 기존 WP 관리자 전체를 잠근다는 의미가 아니다. 전체 단일 쓰기 경로 전환은 G4에서 별도 검증해야 한다.

## 이력 및 실패 화면

`GET /api/cms/revisions?resource=…&id=wp:…`은 해당 글을 볼 수 있는 온라인 사용자에게 최근 20개 네이티브 리비전의 ID·부모·제목·시간만 제공한다. 원문 snapshot과 계정 정보는 노출하지 않는다. CP66 별도 권한으로 선택한 managed 리비전의 정제된 미리보기·내용 복원을 제공한다.

충돌·권한 회수·세션 만료 시 제목, 본문, 버전과 변경 상태를 유지한다. 서버의 SQL이나 원시 오류를 화면에 표시하지 않는다. 동일 입력 재시도에는 동일 저장 UUID를 사용한다. 실제 자료는 편집 버튼을 제공하지 않는다. CP57에서 수정 이력 목록을 연결했다. 미저장 화면 이동은
취소할 수 있고, 늦게 완료된 이전 글의 저장이 새 편집 화면을 교체하지 않는다. 현재 화면의 저장이
성공하면 저장 전에 시작한 이력 요청도 무효화한다.

## 검증 한계

순수 테스트와 stage의 소유 테스트 문서로 동시 저장·재시도·네이티브 오류 주입을 검증한다. 검증 후 테스트 계정·글·리비전·프로젝션을 삭제하고 보존 census를 비교한다. census는 식별자·상태·매체와 DDL의 부분 검증이며 모든 원문을 포함한 백업은 아니다. 정형 사진·갤러리·대표사진·표 및 draft/publish 전환과 managed 내용 복원은 fixture에서 검증한다. 검색 재처리는 CP69 fixture에 한정하며 영구 삭제·고아파일 정리·고객 쓰기와 G4/G5 컷오버는 후속 범위다.


## CP67 휴지통·초안 되돌리기

`POST /api/cms/trash`와 `/api/cms/untrash`는 정확한 `id/resource/version/mutationId`만 받는다.
활동 다섯 resource의 본인 fixture에 별도 최대1시간 서버 grant
`_weact_next_cms_fixture_trash_grant`가 필요하다. 정확한
`{version:1,run,resources,actions:['trash','untrash'],expiresAt}` 형식이며 action별로 검증한다.
개인 view/edit/delete 및 native 운영자의 edit_post/delete_post도 확인한다. 게시 권한은
삭제 권한을 대신하지 않으며, 되돌리기는 게시 상태였던 글도 항상 draft로 복구한다.

| 이전 상태 | 요청 | 이후 상태 | 날짜·내용 |
|---|---|---|---|
| draft 또는 publish | trash | trash | local/GMT 날짜, 제목·본문·요약·대표사진 그대로 |
| trash | untrash | draft | 같은 날짜·내용 유지, 공개되지 않음 |
| 그 외 또는 같은 전환 반복 | 새 UUID 요청 | 422 | 쓰기 없음 |

기존 owner 행 잠금·동일 mysqli 연결·READ COMMITTED 트랜잭션을 재사용한다. native
`wp_update_post`로 상태만 전환하고 도메인 archived/draft, 전·후 리비전, 버전, receipt를
함께 기록한다. `_weact_next_cms_trash_state`에 이전 상태와 날짜를 보관하며 version 해시에
포함한다. 되돌릴 때 정확한 단일 메타/날짜를 검증하고 같은 트랜잭션에서 제거한다.
새 영수증의 요청 해시에는 route action을 포함해 같은 UUID를 다른 전환에 사용할 수 없다.
현재 결과 버전의 동일 요청 replay만 쓰기 없이 성공하며 반대 전환 뒤 과거 receipt는409다.

현재 pinned WP는 trash 업데이트 전에 slug를 `__trashed`로 바꾸므로, 잠긴 owner에 한정한
`wp_insert_post_data` 필터로 기존 UUID slug를 유지한다. core가 추가한 desired slug는
정확한 값·단일 메타를 확인한 뒤 제거하며 다른 글의 slug 재배정도 이 owner 요청에서
차단한다. 기존 native trash/desired slug 메타가 있는 글은 처리하지 않는다.
`_wp_trash_meta_time`과 댓글 휴지통 메타를 만들지 않고 자동 영구 삭제 대상에 넣지 않는다.
native trash/untrash와 controlled trash의 영구 삭제를 차단한다. 마커 있는 글의 native
insert/update 차단은 쓰기 설정이 disabled여도 유지된다. 영구 삭제 API는 제공하지 않는다.

잠금 전/뒤/COMMIT 직전 같은 grant와 온라인 정책·토큰을 확인한다. 제목·본문·사진 관계·
날짜·UUID·source·원문 snapshot 및 프로젝션을 재검증하고 실패 시 리비전/상태/메타/receipt
전체를 롤백하며 캐시를 제거한다. S3 업로드·승격·삭제는 없다. 검색 작업은 COMMIT 뒤 예약하며
기존 공개 자격 검사가 즉시 trash/draft 검색 결과·공개 목록·본문·사진을 차단한다.

휴지통 detail은 본문 빈 문자열·대표사진 null·편집 및 발행 false다. native/BFF 미디어
조회·library는404, 선택한 이력 본문 미리보기/복원은403이며 기존 제목/시간 목록은 읽기만
가능하다. 되돌린 후 본인 saved 사진은 비공개 경로에서 다시 조회할 수 있다.
UI는 한국어 확인/취소/처리중 표시, save/restore/upload/IME 중 전환 잠금, 실패 시 dirty
입력과 동일 요청 UUID 보존, 성공 시 편집기 재생성과 로컬 사진 대기열 초기화를 제공한다.


## CP68 비공개·예약 및 서버 발행

상태 전용 API는 본문·제목·요약·대표사진·원본 source·UUID·slug를 그대로 유지한다.
private/draft/cancel은 기존 날짜도 보존한다. schedule만 서버가 UTC 예약 날짜와 WP local 날짜를
설정하며 최종 발행은 그 날짜와 마지막으로 저장한 본문을 유지한다. editor의 미저장 입력은
전환으로 저장되지 않으며 확인 화면이 이를 알린다. 실패/취소는 dirty 입력을 보존하고 성공은
서버 문서로 remount한다. 저장/복원/휴지통/사진 처리/IME 중 전환을 잠근다.

별도 `_weact_next_cms_fixture_visibility_grant`는 정확한 5필드
`{version:1,run,resources,actions,expiresAt}`이고 최대1시간이다. action은
private/draft/schedule/cancelSchedule/editPrivate/editScheduled/runSchedule.
private/draft에는 editPrivate, schedule에는 editScheduled+runSchedule, cancel에는
editScheduled, worker에는 editScheduled+schedule이 필요하다. 읽기/수정과 상태 전환 권한을
구분하며 전환은 view/edit/publish를 모두 확인한다. 기존 lifecycle/restore/trash grant를
대신하지 않는다. 잠금 전/뒤/COMMIT 직전에 같은 grant·현재 정책·계정을 재검사한다.

예약 plan `_weact_next_cms_schedule`은 정확한 단일 8필드
`{version:1,id,actor,run,resource,job:서버UUID4,scheduledAt,grantHash}`다.
버전 해시에 포함하며 상태/프로젝션/리비전/버전/receipt와 같은 트랜잭션에서 추가/삭제한다.
normal future save는 그대로 보존한다. worker는 원래 grant의 exact SHA256와 현재 계정의
read/view/edit/publish 및 action 권한을 검사한다. 쿠키/세션 토큰을 저장하지 않으며 로그아웃만으로
승인된 예약은 취소되지 않는다. 계정 비활성화, 정책/별도 grant 회수·만료는 발행을 차단한다.
worker 범위는 지정한 owner/resource에만 적용되고 REST permission은 이 범위를 거절한다.

소유 future writer 안에서 core `_future_post_hook`을 잠시 제거/복구해 무조건 발행하는
`publish_future_post` 이벤트를 만들지 않는다. core 이벤트 handler도 마커 글은 무시하고
다른 글은 기존 callback으로 위임한다. `weact_next_cms_publish_fixture`는 exact id/job만
COMMIT 뒤 등록한다. 취소/발행은 plan 제거와 COMMIT 후 exact event 정리로 처리한다.
custom worker는 owner CAS writer로 진입하며 동시 두 worker 중 한 번만 커밋한다.
이미 published/취소/다른 job/아직 이른 job은 no-op; 같은 pre-lock snapshot의 worker receipt
경합은409다. browser의 성공 receipt replay는 기존대로 최신 문서를 반환한다.

이벤트 등록 false/error와 readback 불일치를 검사한다. COMMIT 이후 실패는 canonical 성공을
유지하고 durable plan에서 복구한다. init에서 count 1행+최대100 future plan을 읽으며 30초 슬롯으로
조회 페이지를 순환해 뒤쪽 ID도 검사한다. 누락된 exact job만 새 live authority 검사를 거쳐
등록한다. cron이 single event를 소비한 뒤 worker가 실패한 경우 finally에서도 복구한다.
이미 due인 작업은30초 후 재시도한다. 취소/회수/만료/성공 발행은 복구로 공개되지 않는다.
회복은 WP 요청/cron이 계속 실행되는 것에 의존하며 전역 cron을 실행하거나 설정을 바꾸지 않는다.

사진/객체 삭제·승격은 없고 검색 enqueue는 COMMIT 뒤다. public qualification은 private/future의
공개 본문·목록·검색·사진을 즉시 거절한다. restore/trash는 이 상태에서 닫히며 먼저 초안으로
전환해야 한다. 실제 고객 쓰기·영구 삭제·OS IME 최종 검수·G4/G5/main 전환은 후속 범위다.


## CP69 커밋된 검색 후처리 복구

정본 트랜잭션의 `_weact_next_cms_effect_pending` 값은 그 커밋의 정확한
`sha256:…` 버전이다. 생성/저장/복원/상태 전환은 커밋 후
`weact_next_cms_reconcile_effect`의 `[postId,version]` 작업을 1초 뒤 예약한다.
예약 성공은 완료가 아니므로 마커를 지우지 않는다. 예약 false/error/확인 실패도
이미 커밋된 성공 receipt를 바꾸지 않으며 마커가 다음 요청에서 복구 근거가 된다.

`CmsEffects`는 같은 stage fixture gate와 단일 run/공개UUID/명시적 활동분류 메타,
허용된 native 상태, 현재 bridge 버전과 같은 단일 마커를 검사한다. 별도 HTTP 관리
경로/브라우저 입력은 없다. public source를 색인하는 내부 작업이며 사용자의
쿠키나 edit 권한을 worker 인증으로 복사하지 않는다. 실제 고객 글은 대상이 아니다.

worker는 기존 Nori/Relevanssi 서비스만 사용한다. 공개 색인과 비공개 제거는
같은 native index 잠금을 사용한다. 원격 분석은 공개 색인 DELETE 전에 끝내고,
잠금 획득 후 다른 worker가 이미 같은 digest를 완료했다면 다시 DELETE하지 않는다.
비공개 제거는 원격 분석 없이 잠금 안에서 fresh 상태/digest 및 메타 readback을 확인한다.
변경·잠금 충돌·SQL 오류·누락 native 함수는 완료로 인정하지 않는다.

공개 완료는 최신 공개 자격·현재 digest·pending 부재로, 비공개 완료는 digest/pending
부재와 해당 native ID의 Relevanssi doc/item 행0으로 확인한다. 현재 마커/버전을 다시
확인한 뒤 post_id와 **BINARY meta_key/meta_value**가 모두 일치하는 조정 메타만
조건부 DELETE한다. WordPress delete_post_meta(value)는 먼저 선택한 meta_id를 나중에
삭제하므로 새 값으로 바뀐 행을 지울 수 있어 이 ACK에는 사용하지 않는다. 이 좁은
SQL CAS와 native lock CAS는 조정 메타/옵션 전용이며 정본 글·본문·리비전 직접 SQL
쓰기가 아니다. 메타/옵션 캐시를 비우며 새 버전 마커나 다른 worker 토큰을 지우지 않는다.

실패/소비된 이벤트는 여전히 같은 현재 마커일 때만 30초 뒤 다시 예약한다.
init 복구는 count1행과 최대100 ID를 읽고 30초 슬롯별 페이지를 순환해 뒤쪽 ID도
검사한다. 영구 cursor/전역 옵션 변경은 없다. disabled/wrong fixture/stale version은
본문·색인·완료 마커를 바꾸지 않는다. 복구는 WordPress 요청과 cron 실행에 의존하며
운영 반영시간이나 무중단을 보장하지 않는다. 오래된 작업 이벤트는 실행 시 no-op이고
완료 시 해당 id/version 이벤트만 정리한다.

정본 상태와 현재 digest가 맞지 않는 검색 후보는 공개 query의 기존 fresh fence로
제외한다. 따라서 비공개 상태에서 과거 index 행이 정리를 기다리더라도 공개 결과에
사용하지 않는다. 이 단계는 WP adapter의 검색 신뢰성 보강이며 #61의 WordPress 의존
없는 새 source/색인 전환, 고아 S3 파일 정리나 고객 권한 컷오버 완료는 아니다.


## CP70 정적 링크 카드

[링크 카드 계약](next-cms-link-cards.md)에 따라 URL·제목·유도된 출처만 담은 루트 카드를
고정 편집 메뉴에서 넣는다. 정확히 표시된 native `core/html` 카드만 편집 가능한 wire로
변환하고 기존 임의 HTML은 보호한다. 저장·읽기 모델·선택한 managed 이력 복원은 위의
인증·객체 권한·버전 CAS·원자적 저장 계약을 따른다. 일반 링크 전환은 안전한 절대 HTTP(S)
주소의 `href`만 저장하며, 재편집 때 임의 `target`/`rel` 속성을 추가하지 않는다.

정본 저장은 `edit_date=true`로 명시한 local/GMT 날짜를 유지한다. 작성일 GMT가 없는 기존
초안의 날짜 보존도 별도 owned stage fixture로 검증한다. 날짜가 유효하지 않은 기존 이력을
복원 가능하게 꾸미지 않는다. 메타데이터·썸네일·oEmbed·자동 붙여넣기는 후속 #47 범위다.


## CP71 단독 URL 붙여넣기

CP70 wire/native 저장 계약을 바꾸지 않는다. 빈 루트 문단에 plain text HTTPS URL만 붙이면
URL을 제목으로 한 정적 카드를 만든다. 카드 뒤의 문단·커서·입력 서식과 Undo/redo를 보존한다.
HTML/파일/혼합 텍스트/선택/중첩/미승인 URL/제목300자 초과/100카드는 기본 붙여넣기로
처리한다. 자동 href paste rule은 끄고 원래 HTML·수동 링크·카드 전환은 유지한다.

저장 중 및 한글 조합 중에는 동기적 ref, 권한은 현재 문서의 ref, 다른 변경 작업 중에는
바깥 inert로 카드 변환을 차단한다. 편집기의 일반 입력을 일괄 잠그지 않으므로 저장 중
붙인 텍스트·dirty 입력은 실패 후에도 유지한다. 외부 메타 조회 및 새 서버/DB 계약은 없다.

## CP72 인증된 링크 메타 조회 기반

`POST /api/cms/link-metadata`는 쿠키·Origin·기존 쓰기 gate 및 조회 전/후 현재 사용자/
객체 edit 권한/정본 version을 검사한다. 캐시도 권한을 대신하지 않는다.
[메타 조회 계약](next-cms-link-metadata.md)의 IPv4 DNS pinning·실접속 TLS 검사·redirect 검증,
body/시간 한도·head 텍스트 파서·프로세스별 quota/cache를 사용한다.

조회만 수행하며 정본/리비전/읽기 모델/S3나 카드 wire/native 계약을 변경하지 않는다.
에디터 자동 적용·썸네일은 후속이고, 기존 disabled gate에서 API도 503으로 닫혀 있다.

## CP73 메타 조회 client·에디터 제목 적용

현재 WordPress owner/version/editability와 화면 generation을 검사하는 callback을 연결했다.
단독 URL 붙여넣기 자동 조회와 form/선택 카드의 명시적 조회·재시도·spinner를 제공한다.
client는 same-origin fixed POST, exact input/result, 중복 JSON 키/UTF-8/body/시간 한도를 검사한다.

새로 붙인 카드의 기본 URL 제목만 provenance를 확인해 자동으로 채우고, 직접 입력한 제목이나
출처 불명의 기존 제목은 유지한다. **가져온 제목 적용**은 사용자가 정확한 원래 카드를 선택한
경우에만 가능하다. PM mapping/node identity·동기적인 권한/버전/busy/IME/inert·unmount 보호와
Undo/redo 입력 동기화를 적용했다. title만 기존 wire/native에 저장하며 원래 URL은 유지한다.
description/fetchedAt/썸네일을 저장하는 계약과 공개 런타임 gate는 변경하지 않았다.


## CP74 링크 카드 설명·조회시각 보존

- 기존 v1을 유지하고 메타가 있는 카드만 v2 wire/native로 저장한다. 설명은 nullable plain text
  500 UTF-16자, 조회시각은 실제 달력 검증된 canonical UTC millisecond 문자열이다.
- 에디터·TS native 변환·PHP writer·KSES·selected revision restore·managed projection이 동일
  정보를 보존한다. v2 재조회는 명시적 적용으로 설명/시각을 함께 변경한다. 제목 제안은 별도다.
- 독립 파서의 Unicode 비문자 저장/재열기 RED와 입력칸 blur 제안 취소 RED를 보완했다.
  전체 Node 83파일/2,014 tests·타입·production build·오프라인 PHP 30묶음 통과.
- 실제 stage 소유 fixture 3시나리오/5 tests, 총 9 canonical 쓰기 통과. v2 혼합 저장·수정·
  선택 이력 복원·일반 링크 변환 4회 포함. malformed 422/fingerprint 불변, cleanup 잔여 0,
  census 전후 generated_at 제외 일치. S3/외부 조회 0. 고객 자료 쓰기는 수행하지 않았다.
- loopback production browser 8 tests의 v2 메타 보존은 synthetic HTML clipboard/메모리
  prototype 증거다. 실제 고객 인증 조회나 OS IME 검수는 아니며 Next/WP 쓰기 gate는 disabled다.
- 상세 계약은 [링크 카드](next-cms-link-cards.md), SSRF/조회 계약은 [메타 조회](next-cms-link-metadata.md).
  #47/M10은 In Progress. CP74 당시 후속인 썸네일은 CP75에 추가했고,
  선택 재생은 CP76에서 추가했다. oEmbed·공개 Next/G4/G5/main은 남아 있다.

## CP75 링크 카드 managed 썸네일

기존 v1/v2는 유지한다. v3는 `core/html` marker에 exact thumbnail identity를 넣고
owner-bound detail960 figure와 기존 URL·제목·출처·설명·조회시각을 함께 저장한다.
외부 이미지 주소는 서버 내부 후보로만 사용하고, 검증된 bytes를 기존 `CmsUpload`로
pending attachment/private 원본/4WebP변형에 저장한다. 이 업로드는 정본 글의 본문·버전·
리비전·projection을 변경하지 않는다. 정본 save에서 attachment lock/`photoForSave` 검증과
pending 승격을 기존 트랜잭션 안에서 수행하며 managed restore는 `photoForRestore`를 사용한다.
저장된 참조·library·공개/비공개 GET에도 v3 썸네일을 포함한다. 삭제 UI는 참조만 제거하며
S3 객체 보관 정책을 변경하지 않는다.

BFF는 정확한 쿠키/Origin/owner edit/version을 수집 전·업로드 전·응답 전에 다시 확인한다.
SSRF transport·sharp/byte/pixel/time/cache 한도와 exact wire/native는
[썸네일 계약](next-cms-link-thumbnails.md)을 따른다. v1/v2 및 보호된 레거시 범위는 유지한다.

Root Node92파일/2,175 tests·PHP32묶음·타입/build·loopback prototype 브라우저9 PASS.
전체 Node에는 실제 example.com DNS/TLS opt-in1 PASS가 포함된다. Stage 소유4 tests/18.304초
PASS: CLI native REST upload1/attachment1/신규5 S3객체,4 canonical writes, pending 승격/
revision 왕복/detail photoCount1/일반 링크 왕복/projection/고정점/invalid422 rollback/날짜/inventory를
확인했다. qualifier의 외부 요청/S3쓰기는0이고 최종 소유 inventory 읽기는 허용했다.
cleanup6종 잔여0, census PASS다. custom16 tables 포함 scoped read-only snapshot이
generated_at만 제외하고 정확히 일치하고 changedSections=[]다. 전체 백업은 아니다.
증거: `artifacts/next-cms-cp75-census-comparison.json`. 기존 CP74 Stage 회귀5 tests/29.353초/
9 canonical writes도 PASS/cleanup0이다. HTTP BFF end-to-end
Stage 업로드를 검증한 것은 아니며 live WP/Next 쓰기는 disabled다. #47은 In Progress로
CP75 당시 후속이던 선택 영상 재생은 CP76에서 추가했다. oEmbed·고객 인수 검수·실제 자료 쓰기/cutover는 남아 있다.

## CP76 저장과 분리된 선택 재생

유튜브 canonical 카드의 **동영상 보기**를 누른 뒤에만 고정 nocookie iframe을 만든다.
편집기 NodeView와 기존 공개 테마 DOM을 확장하며 v1/v2/v3 wire/native 저장, KSES,
revision·projection·사진 참조를 변경하지 않는다. 저장·복사·재열기에는 플레이어를 넣지 않는다.
권한 상실·저장·조합·inert 상태에서 편집기 플레이어를 닫고 공개 테마도 카드 변경·제거를 검사한다.

최종 Next 2,204개와 별도 실제 DNS/TLS opt-in 1개, 공개 Node 34개, 타입·production build,
loopback 편집기 브라우저 10개와 공개 테마/asset-version/합성 브라우저 16개가 통과했다.
CP76 DB/S3 쓰기 0, live WP/Next scope disabled다. 실제 YouTube 재생·고객 인증 BFF·공개 Next
cutover 검증은 아니다. 자세한 정책과 증거는 [선택 재생 계약](next-cms-link-player.md)에 있다.

## CP77 두 계정의 실제 HTTP 저장·업로드 검증

기존 stage DB/MinIO를 사용하는 임시 WP/nginx/Next에서 두 새 계정의 BFF 업로드2,
canonical 저장4, 사진 승격/재열기·수정이력 metadata·교차 owner 쓰기 차단과 edit/disabled/token
철회를 확인했다. 실제 375/1440 × 두 계정 브라우저 검수도 통과했다. 최종4 tests/116.367초,
신규 S3객체10, 계정별 정리6종 잔여0이며 scoped census가 baseline과 일치했다.
미리 만든 WP logged-in 세션의 검증이며 비밀번호 로그인 폼 증거는 아니다.

metadata-only 수정 이력의 조회 후 인증 누락을 고쳐 세션/view 철회 후 제목을 반환하지 않는다.
실제 서비스 gate는 disabled를 유지하고 임시 실행환경을 정리했다. 전체 전환과 실제 자료 쓰기는
완료하지 않았다. 실행·소유권·재검사와 남은 범위는 [CP77 HTTP 계약](next-cms-authenticated-http.md)에 있다.

## CP78 목록·관리자 메뉴의 읽기 권한 재검사

목록 정렬 후와 메뉴 작업 권한 계산 후에도 온라인 세션·개인 정책을 재검사한다.
두 계정의 실제 업로드·저장 회귀5 tests PASS와 fixture 잔여0, scoped census 일치를 확인했다.
쓰기 gate는 disabled를 유지한다. [CP78 조회 철회 계약](next-cms-read-revocation.md)을 따른다.

## CP79 managed 이력의 실제 HTTP 복원

새 owner/control 계정으로 gallery·table·대표사진 이력 복원과 권한 철회, 동시 재시도를 검증했다.
생성 뒤 정본 변경11(복원4 포함), 계정·파일 잔여0과 scoped census 일치를 확인했다.
[CP79 HTTP 복원 계약](next-cms-revision-http.md)에 실제 BFF/fixture 경합/합성 입력의 범위를 기록했다.
