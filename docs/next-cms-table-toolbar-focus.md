# CP233 표 도구 사용 뒤 본문 입력으로 복귀

## 실제 문제와 제품 변경

블로그 에디터의 표 도구 버튼은 `runCmsTableCommand`로 현재 셀의 행·열·머리글 등을 편집합니다. 기존 helper는 transaction만 dispatch해 성공한 뒤에도 포커스가 도구 버튼에 남았습니다. 사용자는 이어 입력하려면 표 셀을 다시 클릭해야 했습니다.

성공한 명령 뒤 현재 ProseMirror selection을 유지하면서 `editor.view.focus()`로 contenteditable에 포커스를 반환합니다. 추가 문서 transaction이나 selection 재생성을 하지 않습니다. 기존 표 명령·내용·span 계산과 Undo 계약은 그대로입니다. 표 삭제 시에도 명령이 만든 본문 selection을 그대로 사용합니다.

후보 생성은 이제 destroyed·읽기 전용·inert·IME 상태를 거절합니다. 가능한 명령을 조회하는 `cmsTableCan`과 실제 실행이 같은 조건을 사용합니다. transaction listener가 편집 권한이나 inert 상태를 바꿀 수 있으므로 dispatch 뒤에도 이 조건을 다시 검사하고, 상호작용이 철회되면 포커스를 가져오지 않습니다. 명령 실행 뒤 철회된 경우 이미 적용된 로컬 transaction의 성공 반환값은 바꾸지 않습니다.

실패·표 밖 selection·상호작용 차단 시 문서와 포커스를 유지합니다. 이는 로컬 편집 경계이며 서버 권한을 새로 부여하거나 저장을 실행하지 않습니다. owner/version과 서버 저장 권한은 기존 호출자와 native 검증을 유지합니다.

## TDD

실제 mounted Tiptap contenteditable DOM과 표 도구를 나타내는 HTML 버튼을 사용했습니다. 기존 제품에서 포커스 복귀·읽기 전용/inert/destroyed 명령 거절의 RED 8개 실패·2개 통과를 기록했습니다. 추가로 dispatch listener가 상호작용을 철회하는 RED 2개를 재현한 뒤 후속 포커스 검사도 구현했습니다.

신규 12개 테스트가 통과합니다. 행·열·머리글·표 삭제 뒤 포커스 복귀, 현재 셀의 이어 입력, 원문·탭·굵게/기울임과 유효한 병합 span, 한 번 Undo의 exact JSON/HTML 복원, IME·읽기 전용·inert·destroyed·표 밖 selection·늦은 상호작용 철회를 검증합니다. 행 추가에 따른 rowspan 증가는 기존 명령의 실제 의미를 유지하며 Undo로 원래 span까지 복원합니다.

기존 표 helper·실제 BlogEditor 표 통합과 함께 3개 suite, 25개 테스트가 통과했습니다. 전체 TypeScript `--noEmit --incremental false`도 exit 0입니다.

jsdom에 없는 화면 geometry/scroll은 `handleScrollToSelection` fixture hook으로만 제외합니다. 실제 selection·focus·명령·history는 mock하지 않았습니다. synthetic DOM 검증이며 실기 브라우저·IME·원격 저장 검증 완료를 주장하지 않습니다.

## 소유와 증거

소유는 기존 `apps/cms/src/lib/editor/cms-table.ts`, 신규 `apps/cms/tests/cms-table-toolbar-focus.test.ts`, 이 문서 3개입니다. BlogEditor wiring·기존 테스트·photo/gallery/metadata/native/source/gates는 수정하지 않았습니다. AGENTS와 설치된 Next client component 지침을 적용했습니다. Git·Plane·stage·customer·DB·S3 쓰기는 없습니다.

로그: `artifacts/next-cms-cp233-table-toolbar-focus-{red,revocation-red,green,related,typescript}.log`.
