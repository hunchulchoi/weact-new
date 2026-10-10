# CP291 개발자 권한 매트릭스 읽기

## 실제 연결과 범위

`ClientPermissionsSource(origin, fetcher).load(cookieHeader, signal?)`는 개발자 전용 native 관리 bootstrap과 읽기 API에 연결한다. 중앙 권한의 실제 원천은 `_weact_client_permissions`이며 기존 콘텐츠 catalog 9개만 표시한다: about/volunteer/donate/stories.intro 및 구조 소식·구조 동물 소식·언론 보도·공지·활동 보고. legacy untracked Client* catalog/정책을 활성화하지 않는다. home/개체/사진/후원 기록 등 전체 메뉴 권한 구현 완료를 주장하지 않는다.

서버 고정 요청은 아래 두 경로이며 모두 GET/no-store/redirect:error이다.

- `/wp-admin/admin-post.php?action=weact_cms_client_management_session&mode=permissions`
- `/wp-json/weact/v1/next-cms/client-management?mode=permissions`

native permissions mode는 명시적인 `weact_manage_client_policies === true`와 non-client actor 등 native 세션 조건을 확인한다. Next는 administrator/manage_options/role 이름으로 개발자 권한을 추정하거나 부여하지 않는다. 로그인 cookie 한 개 및 nonce는 서버 요청에만 전달하고 반환 DTO에서 제외한다. 운영 계정 생성/삭제/역할·권한 변경과 write gate 활성화는 없다.

## 공개 가능한 read DTO

`ClientPermissionsPage` exact 5 fields는 actor `{id,label}`, SHA256 형식 version, `canEdit:false`, resources, clients이다. resources는 실제 native 순서의 9개이며 `{id,label,type,operations}`. clients는 native client-only cohort의 ID 오름차순 최대 1000개이며 `{id,label,disabled,resources,accounts}`. 클라이언트 resources는 `{id,operations}`만, accounts는 독립 create/delete boolean만 포함한다. 이메일/login/roles/capabilities/raw policy/token/임의 URL을 추가하면 거절한다.

CP303: permissions mode의 native actor는 non-client developer이고 대상 cohort는 exact weact_client이므로 actor ID가 clients 안에 포함된 응답은 모순된 receipt로 거절한다. 대상이 disabled인지와 무관하게 전체 응답을 닫으며, 이 검증으로 actor의 역할이나 권한을 새로 추정·부여하지 않는다. accounts mode의 별도 계약은 바꾸지 않는다.

operations는 저장 설정의 `allow`/`deny`/`unset`/`na`를 구별한다. catalog 기본은 unset, 고정 안내 페이지의 create/delete는 N/A이다. client view deny와 edit allow가 함께 있으면 저장 원문 그대로 보여준다. 이것은 실행 가능한 edit 권한이 아니며 기존 native 정책은 view 거부를 우선한다. 계정 위임 boolean도 메뉴·개발자 권한으로 승격시키지 않는다.

version은 native 전체 snapshot의 read digest이며 새로운 저장 CAS/영구 permission epoch를 만들지 않는다. 빈 cohort는 합법적인 실제 결과이고, 최대치를 넘으면 조용히 자르지 않고 실패한다. label은 실제 WP display_name 범위를 유지하는 최대 250 Unicode scalar/1000 UTF8 bytes, ASCII control/DEL 및 malformed Unicode 거절이다. 빈 원문 label은 보존하며 UI 접근성 이름은 계정 ID로 보완할 수 있다.

## 최신 권한과 transport

한 번의 load에서 mode bootstrap → GET snapshot → GET snapshot → 마지막 mode bootstrap을 수행한다. 전체 decoded raw snapshot은 객체 키 순서만 정규화하고 배열 순서를 보존하여 비교한다. 변경은 409로 거절하고, actor ID/label 및 현재 세션 검증 실패·원천 schema/transport 모호성은 안전한 오류로 닫는다. 401/403은 earlier matrix를 반환하지 않는다. 임의 role·클라이언트 주장 permission을 신뢰하지 않는다.

공유 `ClientManagementHttp.read(mode, header, trustedDecoder, signal?)`는 permissions/accounts 두 고정 mode만 허용한다. Root의 별도 accounts decoder는 같은 native bootstrap·transport를 이용할 수 있다. decoder는 서버가 제공하는 고정 함수이며 공용 요청에서 함수/SQL/URL을 고르지 않는다.

4개 응답에 공통 5초 deadline과 독립 caller race를 적용한다. 잘못된 UTF8/BOM/decoded 중복 JSON 키, canonical integer가 아닌 숫자, 4MiB 초과, declared/actual 길이 불일치, MIME/status/redirected 모호성을 거절한다. 4MiB는 운영 상한이다. ignored fetch/reader/cancel도 caller를 붙잡지 못하며 timeout/취소 시 현재 reader/body를 한 번 정리한다. 늦은 응답은 reader를 얻지 않고 취소하며 cleanup throw/reject/영구 대기는 결과를 덮지 않는다.

두 source 읽기와 native 자체 fence 이후 철회가 발생할 수 있으므로 전역 atomic permission snapshot 또는 영구 권한 cache를 제공하지 않는다. UI 새로고침과 후속 작업은 항상 native 재인가가 필요하다. 동기 JSON 처리의 하드 선점은 없다.

## 검증

없는 실제 모듈 import RED부터 strict DTO·새 backend source GREEN까지 구현했다. native bridge/런타임 등록 및 개발자 실계정 provisioning은 Root의 별도 체크포인트이며 이 source 테스트는 synthetic transport만 사용한다. DB/S3/Stage/Git/Plane 변경 0.

증거: `artifacts/next-cms-cp291-client-permissions-{red,green,related-green,typescript}.log`.

최종 검증: 신규 value/source 64개 PASS, UI 포함 관련 7개 파일 158개 PASS, 전체 TypeScript 검사 exit 0.

CP303 후속 TDD 증거: `artifacts/next-cms-cp303-client-permissions-actor-{red,green,related-green,typescript}.log`. actor-in-clients의 enabled/disabled 두 case가 실제 RED 이후 GREEN이다. value 35 tests 및 source/shared HTTP/entry 관련 4 suites 91 tests 통과, 전체 TypeScript 검사 exit 0. 최대1000 정상 cohort fixture는 developer actor를 제외하는 실제 native 계약을 유지하며 overflow 거절을 그대로 검증한다.
