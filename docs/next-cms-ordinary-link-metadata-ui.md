# CP477 일반 CMS 링크 카드 정보 조회 UI

## 실제 사용자 흐름

현재 제목·본문 저장 전용(`editingScope:'save-only'`) 문서의 링크 카드에서 기존 **링크 정보 가져오기**를 연결한다. API는 기존 `POST /api/cms/link-metadata`, 요청의 resource/id/version/url 네 필드와 응답의 일곱 필드를 그대로 사용한다. 기존 form 조회·수동 제목 유지·카드 제목/설명 제안·명시적 적용·취소·다시 조회 UX를 재사용하고, BlogEditor를 추가 수정하지 않는다.

기존 v2 카드의 조회는 현재 제목과 설명을 덮어쓰지 않는다. **가져온 제목 적용**, **가져온 설명 적용**을 사용자가 선택하여 로컬 본문을 바꾼다. 현재 입력 URL과 카드 host는 유지하며 redirect 최종 URL을 저장 URL로 교체하지 않는다. 새 카드 form에서 조회할 때 사용자가 직접 입력한 제목도 유지한다. 조회·적용·새 카드 삽입 후 자동 저장은 하지 않는다.

`onLinkMetadata`만 저장 전용 문서에 연결한다. 업로드 대기열, 라이브러리, 사진 교체, featured, `onLinkThumbnail`, 썸네일 저장, lifecycle, 이력 복원의 CP467 제한은 유지한다. 이 UI 연결은 일반 쓰기 gate 또는 계정·개체·게시판 권한을 켜지 않는다.

## 현재 권한 경계

Workspace는 현재 Wordpress owner/resource/version과 view/edit/compatibility, busy/IME, actor/source generation을 조회 전후 검사한다. 저장 전용 문서는 draft/publish만 허용하며 조회 중 editingScope가 달라진 결과를 거절한다. 현재 문서 갱신·권한 철회·계정 변경·이탈·unmount는 기존 metadata controller를 abort한다. BlogEditor의 현재 immutable node/form URL·title serial·inert·IME·취소 guards는 그대로 사용한다.

401/403/503 등 조회 오류는 고정된 한국어 안내로 처리한다. 서버 원문 오류를 화면에 내보내지 않고 카드와 raw 편집 입력을 유지한다. 재시도는 같은 현재 owner/version/URL을 다시 조회할 뿐 저장이나 썸네일 요청을 시작하지 않는다.

CP475 서버가 ordinary CMS config와 현재/final save-only 문서 권한, 상태, owner/version, fresh actor를 검증하는 읽기 경로다. UI 필드나 callback 자체는 권한 증명이 아니며 Native/source 검사를 대체하지 않는다.

## 검증

`6ca3607291388e6f0fd704c7a3ee6433bf646bc0`의 CP467 Workspace를 대상으로 현재의 faithful 테스트를 실행한 실제 RED 두 건은 저장 전용 문서에 조회 callback이 연결되지 않아 기존 카드와 form에서 조회 버튼을 사용할 수 없었던 결함이다. 실제 컴포넌트와 DI HTTP 응답으로 단일 조회, 명시적 제목/설명 적용, 원문 URL·주변 본문 유지, StrictMode, 조회 중 입력, 취소, 안전한 오류·재시도, actor/version/scope/permission 변경, IME/inert, unmount와 미지원 상태를 검증한다.

Node 24.21.0 / maxWorkers=1 전용 14 PASS, CP475 포함 관련 25 suites / 494 PASS(21.01초), 전체 TypeScript exit 0 및 소유 경로 diff 검사 exit 0을 확인했다.

기존 CP467 테스트의 metadata 부재 기대 한 케이스만 읽기 조회 제공·썸네일 부재 기대에 맞췄다. CP467 원본 RED/GREEN 로그는 보존한다.

증거 로그는 `artifacts/next-cms-cp477-ordinary-link-metadata-baseline-red.log`(CP467 기준 2 FAIL/나머지 선택 제외), 최초 `-red.log`, 최종 `-green.log`, `-related.log`, `-typescript.log`이다. 최초 StrictMode fixture는 실제 detail GET 재조회 응답을 제공하도록 바로잡았으며, baseline-red는 그 수정 후 두 UI 버튼 부재를 재현한 증거다. CP467 소유 파일은 테스트 직후 현재 CP477 bytes로 복원했다. 합성 HTTP/DOM 검증이며 실제 외부 사이트 조회, 고객 저장, Stage HTTP 수용 또는 OS IME 검증을 수행하지 않았다. 서버/config/contracts와 Stage/DB/S3/Git/Plane은 변경하지 않았다.
