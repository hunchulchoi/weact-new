# CP262 — CMS409 비교와 명시 재편집

## 실제 사용자 경로

현재 편집 저장의 409는 제목·본문·대표사진·dirty 상태를 유지하지만 예전 버전과 같은 요청 UUID만 재전송할 수 있었다. 이 변경은 409 뒤 `최신 글과 비교` → 현재 정본 GET → `내 입력을 유지하여 다시 편집` 명시 확인을 추가한다. 비교/취소/기준 변경은 정본 저장·POST·새 permission을 만들지 않는다. 실제 다음 저장은 기존 CAS/receipt writer만 수행한다.

비교는 고정 GET `/api/cms/detail?resource=<현재resource>&id=wp:N`만 사용한다. source/public/nativeID/category/현재 view·edit·본문 호환·버전/DTO/bounds를 검증한다. 다른 owner·분류, 미지원 원문, 현재 view/edit 권한 철회, 상태와 맞지 않는 lifecycle/trash/visibility 권한, 잘못된 응답은 기준으로 쓰지 않는다. 최신 공개 상태가 변경되었으면 그 상태에 맞는 저장 동작과 현재 action만 사용한다. HTML은 parse5의 DOM 없는 텍스트 projection으로 제목/본문/사진 ALT·caption/표 텍스트 순서를 비교한다. raw HTML·이미지 src·링크는 비교 패널에 삽입하거나 가져오지 않는다.

## 보존과 충돌 해소

- 명시 확인 전에 최신 버전은 기존 입력/버전을 바꾸지 않는다. 비교 후 입력이 바뀌면 다시 비교하도록 한다.
- 명시 기준 변경은 같은 에디터/업로드 queue를 remount하지 않는다. 입력 제목·본문·수정한 대표사진과 사진 UUID·ALT·caption·갤러리 순서/표 구조, 업로드 sourceTokens는 유지한다. 동일 owner의 기존 undo history도 유지한다.
- 최초 503/네트워크 실패 재시도는 기존 workspace의 동결 payload+UUID를 계속 쓴다. 명시 재편집 때만 이전 pending UUID를 지우고 다음 저장은 최신 버전/새 UUID를 사용한다. 자동 덮어쓰기/저장은 없다.
- 최신 정본 body/featured에서 확인되지 않는 이전 사진 identity는 새 grant로 해석하지 않는다. 입력은 남겨두고 저장을 막는다. 사용자가 기존 사진 삭제·교체/대표사진 해제로 정리한 뒤 저장할 수 있다. 전체 선택 삭제와 undo 등 실제 PM 변경마다 fence를 다시 평가한다.
- 이전 미삽입 업로드는 queue를 유지하지만 버전 불일치의 기존 stale 제한을 유지한다. inserted sourceTokens만으로 이전 사진을 새 대표사진으로 승격하지 않는다. 최신 정본에서 확인되지 않으면 현재 사진 목록에서 다시 선택하도록 안내한다. pending receipt를 새 버전의 권한으로 복제하지 않는다.
- 이 비교 기준의 허용 집합은 최신 canonical body/featured에 있는 identity만이다. 이전 권한이 불명확한 사진을 정리하고 먼저 저장한 뒤 기존 업로드 흐름으로 다시 선택할 수 있다. 현재 업로드 callback은 enqueue 문서 버전을 넘기지 않으므로 rebase 뒤 새 pending receipt를 별도 신규 grant로 확대하는 것은 이 slice에 포함하지 않는다.
- 최신 GET의 참조 집합은 조회 시점의 비교 기준이다. 영구적인 사진/쓰기 권한 보증이 아니며 실제 다음 저장에서 native 현재 버전·정본 참조·권한/receipt를 다시 검증한다.

## 취소와 범위

최신 읽기는 whole10초·decoded13MiB로 제한하고 UTF8/중복 decoded JSON key/비정규 숫자/압축 wire cap/identity exact length/chunk copy를 확인한다. 취소·owner/actor/scope 변경·unmount는 중단하고 늦은 응답을 버린다. 비교 중 저장/이력복원/상태전환/업로드/탐색·로그아웃을 막으며 조합/외부 inert에서는 새 조회/기준 변경을 하지 않는다. 현재401/403은 기존 authority-denied 경로로 private 목록·상세를 비운다. cleanup 오류/끝나지 않는 cancel은 기다리지 않는다.

고객 권한/fixture/write gate/API/native/storage/schema를 바꾸지 않는다. 고객·stage DB/S3 쓰기나 원격 테스트는 이 체크포인트에서 수행하지 않는다. 초기 supported rich editor/CAS 계약과 동일 owner에 대한 명시 재편집 UI이며 자동 merge, 모든 legacy HTML 또는 다른 원본의 사진 재인가 완료를 주장하지 않는다.

## 증거

- 실제 기존 UI RED: `artifacts/next-cms-cp262-editor-conflict-red.log` (2실패/1기존503성공).
- 실제 상태/action authority RED: `artifacts/next-cms-cp262-conflict-authority-red.log` (현재 상태와 맞지 않는 권한7실패/정상25성공).
- 실제 media cleanup RED: `artifacts/next-cms-cp262-conflict-media-red.log` (선택 없는 전체 삭제 후 save disabled 해제 누락).
- 새로운 UI/client/workspace focused45건, 기존 연관 회귀(최종 로그의 수량): `next-cms-cp262-conflict-focused.log`, `next-cms-cp262-conflict-related-green.log`.
- `next-cms-cp262-conflict-related.log` 첫 실행의 CSS2실패는 저장소 루트에서 실행된 상대 파일경로 ENOENT다. 테스트/제품을 약화하지 않고 `apps/cms` 작업 디렉터리에서 같은 회귀를 다시 실행한다.
- 타입 검사: `next-cms-cp262-conflict-typescript.log`.
