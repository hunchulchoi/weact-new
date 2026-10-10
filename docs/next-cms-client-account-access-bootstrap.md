# CP339: native 비활성 계정 보호의 실제 부팅 연결

`weact-core.php`의 기존 클래스 require 목록에서 `CmsLogout` 다음에 `ClientAccountAccess`를 로드합니다. 모든 require가 끝나면 `ClientAccountAccess::register()`를 조건 없이 먼저 호출합니다. `ClientManagementBridge`와 권한 변경 input → reauthentication → mutation → mutation bridge의 기존 의존 순서와 등록 위치는 보존합니다.

인증 보호는 CMS bridge/fixture 쓰기 게이트와 독립적입니다. 비활성 표시가 있는 계정의 인증을 막는 기능이며 새로운 쓰기 권한이나 역할을 부여하지 않습니다. 계정 생성·비활성화 input, reauthentication, mutation, mutation bridge는 이 체크포인트에서 메인 플러그인에 로드하거나 등록하지 않습니다. 해당 writer의 후속 연결과 분리됩니다.

## 실제 부팅 검증

`tests/test_next_cms_client_account_access_bootstrap.py`는 pinned WordPress의 실제 plugin hook dispatcher를 로드한 후 실제 `weact-core.php` 전체를 require합니다. 사용자·캐시·메타 읽기는 합성 포트이며 init/activation/REST 액션은 실행하지 않습니다. 따라서 원격 DB, 계정, 정책, 세션 및 저장소 쓰기는 없습니다.

CMS bridge 0/1과 쓰기 scope disabled/fixture의 네 조합 모두에서 다음을 확인합니다.

- 네 인증 필터가 `PHP_INT_MAX`에 실제로 한 번씩 등록되고 인수 수가 맞습니다.
- 비활성 principal은 비밀번호/별도 인증 결과에서 401, ID 경로에서 0, 후속 REST에서 401입니다.
- 익명 요청은 사용자/메타 읽기 0회입니다.
- 기존 권한 변경 모듈은 로드되며 이번 계정 변경 writer는 로드되지 않습니다.
- 실제 activation/deactivation hook 등록은 유지되지만 실행하지 않습니다.

최초 테스트는 실제 플러그인의 클래스/필터 연결 부재로 실패했고 최소 loader 항목+등록 한 줄로 통과했습니다. 별도 CP335의 실제 core 비밀번호/current-user 흐름 및 permission loader 회귀도 함께 실행합니다.

실행:

```sh
python3 -m unittest tests.test_next_cms_client_account_access_bootstrap tests.test_client_account_access tests.test_next_cms_permission_loader tests.test_next_cms_client_permission_mutation_bridge tests.test_next_cms_client_management
```

이번 증거는 로컬 synthetic boot qualification입니다. Stage 등록·계정 비활성화·cookie/application-password 실제 네트워크 증거를 주장하지 않습니다. 인증 필터의 동순위 후속 플러그인/직접 principal 설정 한계는 CP335 문서 그대로입니다.
