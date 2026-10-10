# CP200 한국어 본문 실행 취소·다시 실행

## 수용조건과 실제 기능

Plane #43의 한국형 간편 에디터와 UndoRedo/기존 본문 보존 검수 범위에 연결한다. 기존 StarterKit 엔진의 undo/redo와 키보드 기능은 있었으나 고정 서식 메뉴에 한국어 클릭 도구가 없었다. `실행 취소`와 `다시 실행`을 실제 엔진 명령에 연결하여 모바일·키보드 버튼 탐색으로도 본문 편집 이력을 사용할 수 있다. 새 네이티브 리비전 복원 기능을 만들지 않는다.

현재 undo/redo 가능 여부를 엔진 transaction으로 갱신하고, 사용할 이력이 없으면 버튼을 비활성화한다. 버튼 조작은 편집기 포커스를 복원한다. 기존 compact 고정 메뉴와 500px 모바일 가로 스크롤 형식을 유지하며 새로운 큰 고정 패널을 추가하지 않는다. 제목 input의 브라우저 자체 이력과 본문 엔진 이력은 별개이다.

## 권한·소유자와 엔진 이력 경계

- toolbar handler는 현재 편집권한, 지원 본문, busy, IME, native composing 및 외부 inert를 확인한다. 폐기된 컨트롤과 오래된 editor 참조는 명령을 수행하지 않는다.
- 같은 BlogEditor 인스턴스라도 resource/id/source, 명시한 authority scope 또는 view/edit/compatibility 권한이 바뀌면 이전 본문 엔진을 유지하지 않는다. 새 소유자의 승인된 canonical body를 먼저 적용하고 ProseMirror EditorState를 새로 초기화하여 history를 포함한 plugin state를 재초기화한다. 권한이 없으면 내부 편집 본문도 비운다.
- 실제 keyboard undo도 초기화한 같은 엔진을 사용하므로 UI 버튼만 숨기는 것으로 이전 소유자 본문이 남지 않는다. 재허용 시 현재 canonical body에서 undo history 0으로 시작한다.
- 이전 selected photo/table/card context, 링크 폼과 pending metadata를 폐기한다. 사진 삽입 ack token·featured·분류·제목·dirty 상태도 새 소유자/권한 경계에 맞춰 정리한다.
- 같은 소유자의 정상 저장 acknowledgment나 version만 갱신되는 경우에는 저장 중 작성한 local input과 undo/redo를 보존한다. 이후 저장은 최신 서버 version을 사용한다. 저장/충돌/CAS 권한이나 native API는 변경하지 않는다.

엔진의 composition/beforeinput 또는 키보드 undo를 임의 override하지 않는다. toolbar의 IME gate와 권한 경계에서의 엔진 history 초기화가 이 범위이며, 실제 OS 한국어 IME 합격을 주장하지 않는다.

## 증거와 범위

기존 제품에 버튼이 없어 8 FAIL/1 PASS 실제 baseline RED를 확보했다. 별도 기존 엔진 테스트에서는 owner 전환 후 이전 본문이 남고 조회 권한 철회 후 내부 body가 남는 2개 실제 RED를 확보했다.

실제 engine undo/redo로 문단, href-only 링크, 표와 사진/갤러리 identity·ALT·캡션·순서를 왕복한다. redo를 새 편집으로 무효화하고 복원된 body를 기존 저장 계약으로 전달하는 것, same-owner version 최신화, 권한 철회·재허용, keyboard history, StrictMode, explicit actor scope, old selected controls와 late metadata를 검사한다.

최종 신규 16개와 기존 회귀 188개를 포함한 19개 suite, 204개 테스트가 통과했고 전체 TypeScript 검증은 exit 0이다. 원격/고객 자료, schema/native/API/write authority 및 DB/S3는 변경하지 않는다. #43의 전체 실계정·OS IME·공개 수용을 이 checkpoint의 unit 통과로 대체하지 않는다.

증거: `artifacts/next-cms-cp200-editor-history-{red,boundary-red,green,typescript}.log`.
