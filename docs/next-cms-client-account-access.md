# CP335: 비활성 계정의 native 인증 차단

`ClientAccountAccess`는 계정 역할이나 CMS 메뉴 권한으로 활성 상태를 추정하지 않습니다. 현재 native 사용자에 저장된 `_weact_client_disabled`만 읽습니다. 비활성화 후 역할이 바뀌어도 이 표시가 있으면 접근이 거절됩니다. 계정과 작성 자료를 삭제하거나 정책·세션·비밀번호를 수정하지 않습니다.

## 연결 계약

`register()`는 환경의 CMS 쓰기·worker·fixture 게이트와 독립적으로 아래 필터를 `PHP_INT_MAX`에 연결합니다. 메인 플러그인의 실제 require/register 연결은 별도 체크포인트이며 이 모듈 자체는 배포나 등록을 활성화하지 않습니다.

| 필터 | 공개 콜백 | 받는 인수 |
| --- | --- | --- |
| `wp_authenticate_user` | `authenticateUser` | principal만 1개 |
| `authenticate` | `finalAuthenticate` | principal/username/password 3개 |
| `determine_current_user` | `determineCurrentUser` | native ID 1개 |
| `rest_authentication_errors` | `restAuthenticationError` | 이전 결과 1개 |

Username/password는 검사·보관·로그하지 않습니다. 마지막 authenticate 필터는 비밀번호 인증을 건너뛰고 WP_User를 반환한 다른 공급자에도 같은 검사를 적용합니다. 기존 WP_Error는 authenticate/비밀번호/REST 경로에서 객체 그대로 보존됩니다.

Native ID는 양의 PHP 정수이며 JavaScript 안전 정수 범위 이내여야 합니다. 숫자 문자열·실수·참값·범위를 벗어난 값은 성공 principal로 인정하지 않습니다. native 사용자 캐시와 메타 캐시를 무효화한 후 현재 WP_User의 ID와 일치하는지 확인합니다. 원본 메타는 `get_user_meta(id,key,false)`의 list 0~1행이어야 하며, 허용 값은 정확히 `null`, `''`, `'0'`, `'1'`입니다. 중복·잘못된 값·행 형태·SQL 오류·예외는 `SOURCE_UNAVAILABLE` 503으로 거절하고 `'1'`은 `AUTH_REQUIRED` 401로 거절합니다. 사용자가 사라진 경우도 401입니다. SQL 오류 내용과 원본 메타는 오류 응답에 포함하지 않습니다.

ID 필터는 WP_Error를 core에 전달할 수 없으므로 실패 시 0을 반환합니다. 이 고정 오류만 요청 메모리에 보존해 core가 익명 사용자로 바꾼 이후 REST에서 401/503을 반환합니다. 원래 REST 오류가 있으면 그것이 우선입니다. 진짜 익명 `null`/`false`/0은 그대로 유지하며 활성 계정/메타 조회를 수행하지 않습니다. REST에서 미해결 principal을 조회하면서 ID 필터가 차단한 경우에도 차단 오류가 유지됩니다.

`determineCurrentUser`는 현재 사용자 조회 API를 호출하지 않습니다. native `clean_user_cache` 액션 등 다른 훅이 같은 principal 해석을 재진입하면 요청 내 가드가 재귀를 중단하고 503으로 거절합니다. REST는 이미 캐시된 principal도 현재 원본 사용자/메타로 다시 확인합니다.

## 검증과 한계

Pinned WordPress 이미지의 실제 plugin dispatcher, `user.php`, `pluggable.php`를 로드한 network-none 테스트입니다. 사용자·메타·캐시·비밀번호 검사 데이터 포트만 합성합니다. native 비밀번호 흐름에서는 비활성 계정이 password 검사 이전에 거절되고, 별도 공급자 흐름과 실제 `_wp_get_current_user` 흐름에서도 차단됩니다. 익명 조회 0회, 중복/오류 메타, 역할 변경, 같은 요청 중 비활성화, 기존 nonce/auth 오류 보존, 재진입 거절을 포함합니다. 클래스 부재 baseline RED와 캐시 훅 재진입 RED를 별도로 기록했습니다. 초기 core stub 중복으로 발생한 harness 설정 실패도 별도 로그로 보존했습니다.

실제 stage 계정·쿠키·application password 인증은 이번 테스트에서 사용하지 않았습니다. 실제 계정 비활성화 CAS/세션·application-password 폐기 증거는 별도 writer/qualification의 책임입니다. core filter를 거치지 않는 직접 `wp_set_current_user`, 직접 사용자/쿠키 API 호출 및 플러그인 자체 인증의 모든 경로를 봉쇄했다고 주장하지 않습니다. 같은 최대 우선순위에 나중에 등록된 다른 필터가 결과를 바꿀 수 있으며 WordPress nonce 검사는 기존 흐름 그대로입니다. 모듈의 현재 결과를 영구 권한이나 세션 해지 증명으로 사용하면 안 됩니다.

실행: `python3 -m unittest tests.test_client_account_access`.
