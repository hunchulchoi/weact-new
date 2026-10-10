# CP293 클라이언트 계정 목록과 독립 위임 읽기

## 해결한 제품 누락

Plane #48의 계정 추가·삭제 위임은 메뉴별 콘텐츠 CRUD 권한과 별개입니다. 기존 Next 관리자에는 클라이언트 계정 목록을 확인하는 화면/계약이 없었습니다. `ClientAccountList`는 현재 클라이언트 목록, 활성/비활성 상태, 계정 추가와 계정 삭제의 독립 위임, 서버가 계산한 자기 계정 및 마지막 계정 관리 담당자 보호를 읽기 전용으로 표시합니다. 두 보호 사유는 동시에 표시할 수 있습니다.

조회 범위는 클라이언트 계정뿐입니다. 개발자 계정은 목록에 섞지 않으며 보호 범위를 안내합니다. 역할/capability, login, email, nonce, 쿠키, 내부 정책 원문은 이 DTO에 들어가지 않습니다. 이름은 React plain text로 표시합니다. 빈 display_name은 원문 `''`를 유지하고 화면에서만 `표시 이름 없음 (계정 N)`으로 구분합니다. 공백/Unicode 이름을 재작성하지 않습니다.

계정 생성/삭제, 권한 저장/재위임, 개발자 계정 관리 버튼이나 쓰기 요청을 제공하지 않습니다. 화면의 위임 표시는 현재 저장 권한 정보를 뜻하며 작업 가능한 API나 신규 grant를 만들지 않습니다. 비활성 계정에 저장된 위임 정보도 그대로 읽으며 활성 계정처럼 작업할 수 있다고 주장하지 않습니다.

## 공유 읽기 계약

`contracts/client-accounts.ts`:

```ts
ClientAccountPage = {
  actor: { id: number; label: string };
  version: string; // sha256: + 64 lowercase hex
  canEdit: false;
  delegation: { create: boolean; delete: boolean };
  clients: Array<{
    id: number;
    label: string;
    disabled: boolean;
    delegation: { create: boolean; delete: boolean };
    protectedReasons: Array<'self' | 'last_account_manager'>;
  }>;
};
```

전체 clients는 최대 1000개이며 ID 오름차순/중복 없이 읽습니다. 과대 결과를 일부만 표시하지 않습니다. label은 wellformed Unicode 최대 250 scalar/1000 UTF-8 bytes, C0/DEL 금지이며 빈 문자열을 허용합니다. ID는 양의 safe integer입니다. 정확한 필드 목록, canEdit=false, 독립 boolean, snapshot hash 문법을 검사합니다.

보호 사유는 source/native와 동일한 파리티 검증을 합니다. 자기 ID에는 `self`, 비활성 아닌 클라이언트 중 create 또는 delete 위임을 가진 사람이 단 한 명이면 그 행에는 `last_account_manager`를 추가합니다. 순서·중복·누락·조작을 거절합니다. actor가 목록에 있는 경우 비활성이거나 actor 위임과 그 행의 위임이 다르면 전체 자료를 거절합니다. 이 검증은 read DTO의 일관성 확인이며 새로운 작업 권한이 아닙니다. 최종 권한/현재 세션/범위 판정은 native bridge와 서버 adapter의 책임입니다.

## 컴포넌트 연결 API

```ts
ClientAccountList({
  initialPage,
  scopeToken,
  onRead?: (signal: AbortSignal) => Promise<ClientAccountPage>,
  onAuthorityDenied?: (status: 401 | 403) => void,
});
```

`scopeToken`은 부모의 현재 actor/source/session 범위 identity입니다. 부모는 새로운 범위에 대해 서버가 확인한 initialPage를 전달해야 합니다. 다른 범위에서 옛 initialPage 객체를 그대로 재사용하면 그 자료를 새 권한으로 재해석하지 않고 폐기합니다. 같은 actor의 명시적 새로고침을 통해 다시 확인할 수 있으며, callback이 다른 actor ID를 반환하면 거절합니다. actor가 실제로 바뀌었으면 새 서버 receipt를 제공해야 합니다.

컴포넌트가 임의 endpoint를 고르거나 직접 fetch하지 않습니다. 고정 authenticated accounts GET을 실행하는 Root의 bridge/adapter/route 연결에 onRead를 제공합니다. 별도 CP291 메뉴 매트릭스와 CP294 native 읽기 경계를 공유하되 legacy untracked Client* 모듈을 호출·활성화하지 않습니다. 이 5개 파일의 완성은 contract+읽기 UI slice이며 배포/계정 쓰기/전체 #48 검수 완료를 뜻하지 않습니다.

## 실패 복구와 현재성

- 사용자 새로고침에만 callback을 호출합니다. 최초 자동 호출/자동 재시도/새 계정 생성은 없습니다.
- 조회 중 이전 계정 이름과 위임을 숨기고 중복 조회를 차단합니다. 전체 callback 기한은 15초입니다. Abort를 무시하는 callback도 기한 이후 성공/실패로 화면을 바꾸지 못합니다.
- source 객체/scopeToken/reader 변경이나 unmount는 이전 작업을 abort하고 generation을 폐기합니다. 소스 callback만 바뀌고 옛 initialPage가 재사용돼도 자료를 숨긴 뒤 명시 재확인을 요구합니다.
- 현재 callback의 `EditorRequestError('AUTH_REQUIRED'|'FORBIDDEN')`만 401/403으로 해석합니다. 계정 자료를 지우고 부모에게 한 번 통지하며 같은 범위의 재시도를 숨깁니다. 다른 오류와 raw SQL/쿠키 문자열은 일반 한국어 오류로 표시합니다.
- IME composition, inert/aria-disabled, 연결이 끊긴 노드 및 현재 조회 중 상태에서는 새로고침을 실행하지 않습니다.
- 한국어 표/헤더/보호 사유, 44px 버튼, 500px 이하 세로 배치를 제공합니다. focus가 있는 새로고침 버튼은 성공 후에도 유지합니다. 저장소/localStorage/sessionStorage/cookie 권한 캐시는 없습니다.

## TDD 및 검증

초기 테스트 JSX 오타를 수정한 뒤 새 컴포넌트가 없는 상태를 복원하여 missing-module RED를 다시 기록했습니다. 구현 뒤 실제 동작 검토로 옛 receipt 재사용 결함 2개 RED(30개 통과), 보호 사유/순서 불일치 6개 RED(32개 통과), native 파리티/빈 display_name 등 9개 RED(33개 통과)를 확보하고 제품 코드로 수정했습니다. 새 단위 테스트 42개가 통과합니다.

로그: `artifacts/next-cms-cp293-client-account-list-{red,reused-scope-red,protection-red,native-parity-red,green,related,typescript}.log`.

증거는 synthetic React/jsdom/callback/clock 검증입니다. 실제 고객 계정/권한 변경, stage 계정 생성/삭제/권한 활성화, 실기 OS IME, 배포 검증은 이 작업에서 수행하지 않았습니다. 기존 source/DB/schema/S3/gate/Plane/Git 쓰기는 없습니다. Root가 다른 소유 경계와 결합하여 전체 회귀와 checkpoint commit을 진행합니다.

최종 검증: 신규 42개 GREEN, 계정 projection/메뉴 권한 매트릭스 포함 관련 3개 suite 94개 GREEN, 전체 TypeScript exit 0, 소유 파일 `git diff --check` 통과입니다. 중간 전체 타입 오류는 별도 소유의 아직 없는 SSR/routes 및 HeadersInit 테스트 작성 중 상태였고, 해당 소유자가 준비한 뒤 다시 실행한 최종 로그는 진단 없이 통과했습니다. CP293 소유는 신규 계약/컴포넌트/CSS/테스트/이 문서의 5개 파일뿐입니다.
