# 기존 편집 서식의 선택 표시 동기화

## 제품 결함과 수정

MVP #43의 기존 고정 한국어 편집 메뉴에서 굵게·기울임·제목 크기·정렬·목록 표시가 실제 선택 서식과 달라질 수 있었다. `BlogEditor`의 `onUpdate`는 이미 수정된 문서에서 `setDirty(true)`를 다시 호출하므로 React 렌더를 보장하지 않는다. 선택만 이동하는 transaction도 본문 수정 이벤트가 아니다. 기존 `useEditorState`는 밑줄·취소선만 구독하고 있었다.

같은 구독에 기존 서식 버튼의 boolean 상태와 제목 크기 값을 포함했다. 코드 및 코드 블록에서 링크 버튼을 비활성화하는 기존 표시도 해당 구독을 사용한다. 에디터 본문이나 HTML을 React 상태로 복제하지 않는다. 명령 실행, 선택 범위, undo history, 저장 payload, native schema, 권한·IME·busy·inert 검사에는 변경이 없다.

## 검증

기준은 immutable commit `68539ae8bd2a54ceb0d1b248a6f1ff2a707707d4`의 별도 detached 작업폴더다. 실제 Tiptap을 사용하고 `useEditor` mock은 실행 중인 instance를 테스트에서 관찰하는 용도뿐이다.

- 수정 전 확인한 RED: 신규 20개 중 14개 실패, 6개 통과. 실제 engine 서식은 변경됐으나 `aria-pressed`, 글자 크기 select, 링크 disabled 표시가 이전 값에 남았다.
- 이미 dirty인 문서에서 서식 해제, 서식이 다른 문단 간 선택 이동, h2/h3/본문 전환, 정렬, 실제 키보드 undo/redo 및 이후 커서 입력을 검사한다.
- 선택만 이동할 때 본문 HTML이 그대로인지 검사한다.
- IME 이벤트·inert·저장 대기·owner/version/scope/권한 전환의 기존 명령 차단과 같은 owner의 저장 acknowledgment 후 history 유지도 검사한다.
- 최종 GREEN: 신규 20개 통과, 관련 12 suites 총 194개 통과, 전체 TypeScript 검사 exit 0.
- 원본 RED와 중간 로그를 보존한다. 초기 테스트의 trailing paragraph 및 인접 bold mark 병합에 관한 HTML 기대값은 실제 Tiptap serialization에 맞춰 수정했다. 본문을 변경하는 제품 코드를 추가하지 않았다.

로그는 작업폴더 `artifacts/next-cms-formatting-selection-state-*.log`에 보존한다. 모든 Vitest는 `--maxWorkers=1`, Node 24.21.0으로 실행한다. 실제 OS IME, 브라우저 화면 크기, native 저장/Stage acceptance를 새로 증명한 작업은 아니다.

## 범위

변경 파일은 `blog-editor.tsx`, 신규 `editor-formatting-selection-state.test.tsx`, 이 문서뿐이다. 링크 URL 규칙·사진/갤러리/표 identity·서버/API·기능 gate·배포 설정은 이 작업에서 변경하지 않는다. 원격 서비스 호출 및 고객 데이터 쓰기는 수행하지 않는다.
