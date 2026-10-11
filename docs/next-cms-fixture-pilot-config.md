# 공개 HTTPS CMS fixture 작성 파일럿 사전 점검 (CP370)

## 현재 결정

`WEACT_CMS_PUBLIC_ORIGIN=https://weact-new.devfor.link`에서 쓰기를 거절하는 기존 `loadConfig()` 조건을 유지한다. `WEACT_CMS_FIXTURE_PILOT_ENABLED` 허용 코드는 이번 점검에서 추가하지 않았다. 설정·원격 환경·Stage 계정·일반/네이티브 쓰기 게이트는 변경하지 않았다.

제안된 설정 조건(명시적인 pilot flag 1, 고정 내부 Stage source, fixture write scope)은 접속 경로와 서버 설정을 제한할 수 있지만 어떤 actor/object가 fixture인지는 확인하지 못한다. 기존 `writesEnabled`가 여러 CMS mutation 경로에 공유되므로 콘텐츠 작성 하나만의 허용이라고 볼 수 없다.

## 실제 코드 경계

### 초안 편집과 업로드

`CmsMutation::editable()`은 Stage/fixture 환경, draft 또는 별도 lifecycle/visibility 권한, 빈 post password, `post_author === current actor`, 유효한 post `_weact_next_cms_fixture_run` 값을 확인한다. 일반 고객의 fixture marker 없는 글은 거절한다. `CmsUpload`도 이 편집 조건을 재사용한다.

그러나 이 함수는 actor의 전용 fixture marker/login/만료 grant를 확인하지 않는다. post marker도 `get_post_meta(..., true)`를 사용하므로 중복 marker 중 첫 유효 값을 신뢰한다. 따라서 이미 fixture marker가 있는 owner의 author가 일반 actor이거나 marker가 모호한 상태를 함수 자체가 거절한다는 보장은 없다. 이것은 표시 없는 일반 고객 글을 직접 수정할 수 있다는 주장과 다르다. 이 marker는 신뢰된 서버 provisioning이 설정하는 정보이며 이번 합성 재현은 그러한 provisioning/metadata 오류를 가정한 경계 검사다.

근거: `wp-content/plugins/weact-core/src/CmsMutation.php`의 `enabled()`/`editable()`; `CmsUpload::gate()`/`create()`.

### 콘텐츠 생성

`CmsCreate::grant()`은 현재 CMS 생성·편집 권한과 `_weact_next_cms_fixture_create_grant`의 run/resource/유효기간을 확인한다. grant 없는 계정의 생성은 거절한다. 그러나 grant 조회는 `get_user_meta(..., true)`이며 actor의 별도 fixture identity를 조회하지 않는다. 중복 grant의 첫 유효 값을 허용한다. 올바른 fixture grant를 가진 계정이 합성 actor인지 함수 내부에서 확인하는 계약이 아직 없다.

추가 호환 경계: 기존 `CmsDemoScope`는 고정 post ID/UUID allowlist로 조회를 제한한다. 생성 grant만 추가하더라도 새 ID는 그 allowlist에 없다. `CmsCreate::create()`는 COMMIT 이후 `CmsBridge::detail()`을 반환하므로 scoped actor의 새 draft가 생성된 뒤 상세 조회가 NOT_FOUND가 되는 흐름을 확인해야 한다. 이 점은 생성 권한을 부여하거나 scope를 자동 확장해서 해결할 수 있는 문제가 아니다. 새로운 항목 등록과 read scope의 정본을 별도 승인된 provisioning 설계로 연결해야 한다.

근거: `CmsCreate.php`의 `grant()`와 COMMIT 뒤 detail 반환; `CmsDemoScope::allowsPost()`; `CmsBridge::readable()`.

### 다른 공유 쓰기 경로

`ClientPermissionMutation`은 actor/target 전용 marker·grant·고정 login·ledger·현재 재인증을 엄격히 결합하므로 일반 customer 정책을 fixture 대상으로 자동 승격하지 않는다. 계정 변경, 개체 이름/상태, popup/schedule 경로도 각각 별도의 네이티브 fixture authority를 필요로 한다. pilot flag 하나는 이러한 권한을 부여하지 않는다.

`BoardLayoutBridge`의 actor fixture guard는 엄격하지만 저장 대상 자체는 공용 option `weact_board_layouts`이다. 전용 `weact_next_board_<run>` ledger는 원장일 뿐 표시 설정을 분리한 복사본이 아니다. 정상 허용된 board fixture 저장도 해당 공용 표시 설정을 수정한다. 콘텐츠 작성 파일럿에서 고객 공용 설정 변경이 없다는 계약에는 이 경로를 별도 차단하거나 격리해야 한다.

또한 lifecycle fixture publish는 별도 grant를 요구하지만 실제 게시 상태/contents projection을 바꾼다. fixture marker가 있다는 이유만으로 현재 공개 게시판·검색에서 격리된 코퍼스가 된다고 볼 수 없다. 첫 작성 파일럿은 새 draft 편집과 권한·자료 조회 격리를 먼저 검증하고, public publication 시험은 분리해 승인해야 한다.

## 합성 재현 증거

`artifacts/next-cms-cp370-fixture-guard-audit.php`는 기존 제품 클래스의 실제 `editable()`/`canCreate()`를 pinned WordPress PHP image, Docker network none, 저장소 read-only mount에서 호출했다. 실제 WP 계정/DB/스토리/S3는 생성하거나 읽지 않았다. 현재 네이티브 일반 CMS 권한 허용은 테스트 double로 모델링했다. 이 증거는 실제 cookie/REST/원격 atomic 저장 검증이 아니다.

summary-only `artifacts/next-cms-cp370-fixture-guard-audit.json` 결과:

- unmarked post 및 create grant 없는 계정: 거절
- actor fixture identity 조회 없이 유효한 post marker 또는 create grant: 허용
- 중복 post marker/create grant에서 첫 유효 값: 허용
- board 저장 대상: 공용 option
- DB query/native write: 0

원문 콘텐츠·사용자 식별정보·비밀번호·쿠키·nonce·환경값은 출력하지 않았다.

## 최소 후속 방향

1. 콘텐츠 owner와 actor를 같은 run의 엄격한 단일 fixture identity·유효기간·허용 작업에 결합하고, actor/post/grant duplicate metadata를 fail closed 처리한다. post marker만으로 actor 테스트 신분을 만들지 않는다.
2. 현재 상세 CAS/업로드/restore/lifecycle 경로도 동일한 actor/object fence를 재사용한다. 기존 customer 미설정 default deny와 명시 거부를 유지한다.
3. 생성은 scoped actor가 새 owner를 현재 정본 read scope에서 확인할 수 있는 제한된 provisioning 계약을 먼저 만들고 합성 실패/replay를 검증한다. scope를 무조건 제거하거나 다른 고객 자료를 허용하지 않는다.
4. 공용 board 표시 설정 등 격리되지 않은 공유 mutation은 작성 파일럿의 허용 범위에 포함하지 않는다. 기존 broad writesEnabled만으로 전체 경로를 열지 않는다.
5. 이 경계를 충족한 뒤 exact public host+exact 내부 source+명시 strict pilot flag+fixture scope 계약을 TDD로 추가한다. 실제 HTTP 및 고객 corpus/hash 보존을 Root가 별도로 검증한 후 환경을 활성화한다.

이 체크포인트는 공개 접속 준비에 필요한 실제 코드 경계를 확인한 결과이며, 공개 작성 테스트 또는 WordPress 전체 계정 격리를 완료했다고 주장하지 않는다.
