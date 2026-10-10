# Next CMS 인증과 읽기 권한

Plane M10 #53/#57 · `feat/next-cms` · CP58/CP77/CP80/CP81/CP82

## 계정과 세션

기존 WordPress가 계정과 세션의 정본이다. Next는 비밀번호나 비밀번호 해시를 복제하지 않는다.

1. Next 서버가 `wordpress_logged_in_{32hex}` 쿠키 한 개만 선택한다. 중복 쿠키, 제어 문자, 과도한 크기는 거절한다.
2. 고정된 원천의 `GET /wp-admin/admin-post.php?action=weact_cms_session`을 호출한다.
3. WordPress의 `wp_validate_auth_cookie(..., 'logged_in')`가 서명과 실제 세션 토큰을 검증한다.
4. 브리지는 원래 만료 시각을 다시 확인한다. POST 유예 만료를 허용하지 않는다.
5. `_weact_client_disabled=1`은 만료·철회와 함께 `AUTH_REQUIRED/401`로 처리한다.
6. 서버가 받은 WP REST nonce는 후속 원천 REST 요청에만 사용한다. Next 응답과 React props에 넣지 않는다.

관리 API의 모든 요청은 원천에 다시 인증한다. 브라우저가 보낸 actor ID, 역할, 권한 JSON은 사용하지 않는다.
Application Password 인증을 이 브리지의 사용자 세션으로 대체하지 않는다.
`private, no-store`, `Vary: Cookie`, 고정 원천, redirect 거절, 5초 제한과 JSON escape를 고려한13MiB 응답 제한을 적용한다.

## 보기 권한

기본 `read`가 필요하다. 편집 capability를 보기 전용 클라이언트에 추가하지 않는다.

- `weact_client`: `_weact_client_permissions.version=1` 및 정확한 resource의 `view=true`만 허용한다.
  승인된 resource의 초안·비공개 문서도 읽기 범위에 포함된다.
- 개인 정책이 있는 운영자: 그 정책으로 resource를 제한하고, 객체마다 native `read_post`도 확인한다.
- 개인 정책이 없는 운영자/관리자: native `edit_weact_contents`로 resource 접근을 판단하고 `read_post`를 확인한다.
- 정책이 없거나 잘못된 클라이언트, 기본 읽기 권한이 없는 계정, 승인된 resource가 전혀 없는 계정은 403이다.

허용 resource는 안내 페이지 `about`, `volunteer`, `donate`, `stories.intro`와
소식 `stories.rescue`, `stories.animal_updates`, `stories.press`, `stories.notice`, `stories.report`의 9개다.
개체는 CP81의 [전용 native 읽기 경로](next-cms-animals.md)로 연결하며 이9개 CMS resource와
별도 권한을 확인한다. 홈·후원 관리 어댑터와 계정/권한 관리 화면은 후속 작업이다.

목록은 resource와 객체 권한을 적용한 다음 total과 페이지를 계산한다.
승인되지 않은 resource는 403, 승인된 resource로 다른 분류의 객체를 요청하면 존재를 숨겨 404로 반환한다.
WordPress 관리자 역할을 Next 개발자 역할로 승격하지 않는다. 현재 브리지는 개발자·환경 관리 기능을 제공하지 않는다.

## 기존 관리자 화면과 연결

`AdminChrome::bounceHome`은 클라이언트를 개체관리로 이동시킨다. 브리지 활성 상태의
정확한 `admin-post.php` + GET + `action=weact_cms_session` 또는
`action=weact_cms_logout_session`만 이 이동의 예외다.
CP81의 개체 읽기 인증인 `action=weact_animal_session`도 같은 정확한 GET 예외를 사용한다.
다른 admin-post 작업과 POST는 기존 동작을 유지한다.

로그인 복귀 주소는 `https://weact-new.devfor.link/admin`만 기본 허용한다.
로컬 staging의 WP_HOME이 localhost/127.0.0.1:18080인 경우 해당 호스트의 Next18081/admin 및18082/admin도 허용한다.
Next 로그인 링크는 내부 Docker 원천 주소와 독립된 공개 주소로 만든다.

CP80의 [현재 세션 로그아웃](next-cms-logout.md)은 별도 native 세션 bootstrap을 사용한다.
유효한 세션은 콘텐츠 view 철회·계정 비활성화 후에도 본인 토큰 하나만 종료할 수 있다.
콘텐츠 쓰기 gate를 열지 않으며 서버 nonce와 쿠키 값은 브라우저에 전달하지 않는다.

## 현재 배포 범위

`WEACT_NEXT_CMS_BRIDGE_ENABLED=1`일 때만 WordPress 세션 action과 읽기 REST를 등록한다.
기본값은 0이며, 운영 main 서비스는 이번 브랜치로 전환하지 않았다.
소식과 안내 페이지의 실제 자료는 읽기 전용이다. 소유 stage 테스트 초안에 한해 별도 fixture 모드와
개인 view/edit 권한이 일치하면 원자 저장을 검증할 수 있다. create/delete와 고객 자료 edit는 닫혀 있다.
`sha256:{64hex}`는 정본 본문·주요 메타·증가 카운터를 포함한다. 행 잠금 후 온라인 세션·토큰·권한을
다시 확인하고 버전 CAS와 리비전을 함께 처리한다. 전체 쓰기 경로 전환 완료를 뜻하지 않는다.
구체적인 범위와 트랜잭션은 [저장 경로](next-cms-write-paths.md)에 기록했다.

공개 사진은 `CmsMedia::renderBody`로 실제 글 owner에 맞춰 재바인딩한다.
원본 저장 바이트를 바꾸지 않는다. 보호된 본문의 공개·비공개 CMS 사진은 승인된
resource.view와 저장 참조를 확인하는 Next 인증 프록시로 표시한다. nonce를 브라우저에
보내지 않고 저장소 조회 후 철회를 재검사한다. [사진 조회 계약](next-cms-private-media.md)을 따른다.

`ClientPolicy`, `ClientAccounts`, `ClientGuard` 등 기존 untracked WIP는 현재 안정 bootstrap에 등록되지 않았다.
이들 계정 비활성화/위임 UI의 존재를 배포된 기능으로 취급하지 않는다.
브리지는 해당 클래스에 런타임 의존하지 않으며, 승인된 메타 정책만 직접 읽는다.

## 검증과 남은 범위

PHP8.2의 30개 assertion, Next 단위 테스트, 실제 stage DB를 사용하는 임시 `weact_client` 세션을 검증한다.
테스트 계정은 native 편집 capability가 없으며 테스트 종료 시 계정과 세션을 삭제한다.
401/403/404, 승인 분류 목록과 상세, 비활성화·활성화·세션 철회, 375/1440 화면과 hydration을 검사한다.
합성 에디터 검증이나 한국어 문자열 입력을 실제 OS IME 검증으로 취급하지 않는다.

repo 코드와 활성 플러그인 조사에서는 passkey 실행 기능을 찾지 못했다.
DB 전체에 passkey 정보가 없다고 단정하지 않는다. RP ID·credential·복구·기기 정책은 #57의 후속 범위다.
실제 로그인 복구/계정 위임, 고객 자료 저장과 전체 상태 전환, 전체 고객 본문 왕복과 cutover 게이트가 남아 있다.

CP77에서 [두 개의 실제 WP 세션을 통한 BFF HTTP 검증](next-cms-authenticated-http.md)을 수행했다.
각자의 새 fixture에 사진을 업로드·저장·재열고 권한/세션 철회와 공유 보기 범위를 확인했다.
고객 비밀번호 로그인 폼이나 고객 자료 쓰기를 검증한 것은 아니다. 수정 이력 metadata-only
경로에도 조회 후 session/view 재검사를 추가했다. 실제 서비스의 쓰기 gate는 계속 disabled다.

CP78에서 목록·관리자 메뉴의 조회 후 권한 재검사도 추가했다. 진행 중 개인 정책이나 작업 권한이
바뀌면 이전 제목·건수·버튼을 반환하지 않는다. [조회 철회 계약](next-cms-read-revocation.md)에
TDD와 두 계정 HTTP 회귀, 정리 및 남은 범위를 기록했다.

CP82의 [개체 상태 이력](next-cms-animal-history.md)은 같은 native 개체 권한을 사용한다.
열린 상세의 정수 version과 현재 개체를 재확인하고, 이력/개체 읽기 후 온라인 권한을
검사한다. actor_ref를 새 DTO에 전달하지 않으며401/403 시 화면의 이전 자료를 비운다.

CP83의 [개체 사진](next-cms-animal-photos.md)은 같은 native 관리 권한으로 실제 연결된
사진만 읽는다. S3 GET 전후에 세션/역할/caps, 개체 정책/version, 연결/자산/파생 manifest를
확인한다. BFF는 완성된 바이트의 SHA/WebP/치수 검사 후 현재 metadata를 다시 읽는다.
401/403은 이전 사진을 포함한 개체 자료를 지우며, version/SHA 충돌409는 상세를 다시 열도록 안내한다.
원본 URL/저장소 key/권리 증빙/서버 nonce를 클라이언트로 보내지 않는다.
