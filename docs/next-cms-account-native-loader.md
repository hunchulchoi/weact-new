# CP341: 필요한 CMS 계정 저장 경로 연결

플러그인 loader는 ClientManagementBridge → ClientAccountChangeInput → ClientAccountReauthentication → ClientAccountNativeCreate → ClientAccountCreation → ClientAccountMutation → ClientAccountMutationBridge 순으로 한 번씩 읽고 account REST bridge를 등록한다. 기존 권한 저장과 비활성 계정 인증 보호 등록을 보존한다.

ClientAccountMutation은 create를 CP338 생성 writer에, delete를 CP334 비활성화 writer에 전달한다. loader 자체가 사용자를 생성하거나 fixture를 만들지 않는다. 고정 REST/Next 경로, 본인 비밀번호 재인증, 현재 개별 생성/삭제 위임과 보호 대상 확인만 지원하는 CMS 최소 계정 관리다. WordPress 플러그인/테마/사이트 설정/범용 계정 플랫폼을 재현하지 않는다.

Stage에서는 일반/native 쓰기 게이트가 닫혀 있고 조회의 canEdit:false를 바꾸지 않는다. 생성/비활성화는 서로 다른 기존 fixture grant/ledger가 필요하다. CP340 확인 UI primitive는 아직 runtime 저장 화면에 연결하지 않는다.

새 테스트는 실제 전체 플러그인 require 및 pinned WordPress hook dispatcher로 의존 클래스와 고정7method REST callback 등록을 확인하고 closed gate가 create/delete를 503으로 거절하며 계정 metadata read/write를 실행하지 않음을 검증한다. CP339 접근 보호 회귀도 같은 loader에서 유지한다. 이것은 실제 Stage 생성/비활성화나 MariaDB 동시 원자성 검수 완료가 아니다.
