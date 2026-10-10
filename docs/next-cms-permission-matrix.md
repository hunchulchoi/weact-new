# CP292 — 개발자 정책 매트릭스 읽기 화면

`PermissionMatrixWorkspace({initialPage: ClientPermissionsPage})`는 CP291의 검증된 정책 읽기 DTO를 표시합니다. 개발자 인증은 native CP294/Next 서버 경로가 수행해야 하며, 이 컴포넌트는 이름·콘텐츠 CRUD·`canEdit:false`를 개발자 인증으로 해석하지 않습니다. 서버 라우트/메뉴 연결은 Root의 별도 체크포인트입니다.

## 구현 범위

- native tracked CMS의 안정적인 9개 메뉴 ID와 순서만 사용: about, volunteer, donate, stories.intro, stories.rescue, stories.animal_updates, stories.press, stories.notice, stories.report.
- 대상 ID로 계정을 선택하여 조회·추가·수정·삭제 설정을 표시합니다. 동일한 이름의 계정도 ID로 구분합니다. 비활성 상태를 표시하며 현재 실행 권한을 추론하지 않습니다.
- `allow` 허용, `deny` 명시 거부, `unset` 미설정·거부, `na` 해당 없음. 안내 페이지의 전체 추가/삭제는 N/A이고, 본문 내용을 삭제하는 작업과 구분합니다.
- 계정 생성/삭제 위임은 별도 정책이며 CP293의 계정 조회 화면이 담당합니다. 이번 화면에는 정책 저장·비밀번호·권한 쓰기·계정 쓰기 UI가 없습니다.
- 허용된 초기 DTO만 표시합니다. 9개 catalog 및 정책 행의 순서·타입·키, 오름차순 unique positive safe account IDs(최대 1000), 4개 strict enum 및 N/A, strict booleans, sha256 version, 250 scalar/1000 byte well-formed 이름을 독립 검사합니다. 잘못된 DTO는 계정/정책을 렌더링하지 않습니다. 빈 계정 이름만 명시적인 ‘이름 미설정 · 계정 N’ 표시로 구분하며 실제 이름을 만들지 않습니다.
- 새 actor/초기 snapshot props로 변경되면 선택을 즉시 폐기합니다. 과거 이벤트 및 inert/aria-disabled 하위 이벤트는 선택을 바꾸지 않습니다. 추가 조회·브라우저 저장·cookie/nonce/URL/role 전달은 없습니다.
- SSR에서 조회 가능한 계정 선택 목록을 표시하고 클라이언트 네이티브 select로 정책을 선택합니다. 500px 이하에서도 문서 폭은 제한되고 표만 가로 스크롤합니다. 표 스크롤 영역은 키보드 포커스를 받을 수 있습니다. 공식 녹색 `#146d63`을 사용합니다.

## 증명 및 한계

Pinned Node 24.21.0/Vitest에서 실제 missing-module RED 후 제품 구현과 DTO 경계 RED→GREEN을 수행합니다. `artifacts/next-cms-cp292-permission-matrix-*.log` 참조.

이 slice는 #48의 **현재 설정 조회 UI**입니다. 변경 전후 확인·재인증·감사·저장·위임·실제 사용자 역할 전환은 완료로 주장하지 않습니다. 기존 home/adopt 또는 untracked legacy ClientPolicy catalog를 활성화하거나 새 메뉴 권한을 만들지 않습니다. mounted snapshot 이후의 온라인 철회 확인/HTTP 오류 처리는 서버 라우트와 CP291 read adapter의 책임이며, 새로운 snapshot이 전달되면 컴포넌트는 이전 정책을 폐기합니다. 실제 stage/mobile browser 검증과 고객 계정 변경은 수행하지 않았습니다.
