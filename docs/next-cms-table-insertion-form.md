# CP274: 표 크기를 선택해서 삽입

MVP #43의 한글 기본 표 작성 흐름을 보완한다. 기존 `표` 버튼의 즉시 3×3 삽입 대신 고정 메뉴 밖의 `표 만들기` 폼에서 행 수, 열 수, 첫 행 제목 여부를 지정한다. 기본값은 기존과 같은 3×3 및 첫 행 제목이다.

- 행은 1..50, 열은 1..20, 물리 셀은 최대 1000이다. 기존 CmsTable 명령과 wire/schema를 그대로 사용한다.
- 입력은 선행 0·공백·소수·지수 표기를 허용하지 않는 양의 십진 정수다. 오류 입력은 그대로 유지하며 문서를 변경하지 않는다.
- 폼을 열 때 실제 ProseMirror selection bookmark, document node, 저장 버전, 현재 source 및 authority generation을 기록한다. 입력 폼의 포커스 또는 이후 selection 이동으로 표 위치를 바꾸지 않는다.
- 본문이 수정되거나 owner/resource/source/권한/지원 여부/명시 scope/저장 버전이 바뀌면 폼을 폐기한다. 삽입 직전에도 현재 권한·generation·원본 document 일치 여부를 검사한다.
- 저장/미리보기 등 busy, IME composition, 외부 inert/aria-disabled 상태에서는 삽입하지 않는다. 조합 중 Escape도 취소하지 않는다.
- 취소와 Escape는 문서를 변경하지 않고 캡처한 selection/stored marks 및 에디터 포커스를 복원한다. 성공한 표는 기존 표 편집 메뉴로 이어지고 실행 취소/재실행이 가능하다.
- 폼은 sticky 영역 밖에 있고 작은 화면에서는 두 크기 입력과 줄바꿈 가능한 44px 이상 버튼을 사용한다. 공식 색상 #146d63을 사용한다.

## 증거와 경계

`next-cms-cp274-table-form-red.log`는 변경 전 실제 BlogEditor/Tiptap의 신규 20개 실패를 기록한다. 신규 및 기존 표 테스트는 canonical marked table, 1×1/50×20 경계, 원래 본문/선택/서식, 취소, 잘못된 정수 입력, owner·version·권한 변경, composition/busy/inert, undo/redo를 검증한다. 기존 표 테스트 세 사례는 `표` 클릭 뒤 `표 넣기`를 누르는 새 사용자 흐름만 추가했다.

서버/native/API/쓰기 권한/fixture/schema/사진 identity 계약은 변경하지 않는다. synthetic composition은 실제 OS IME 검증이 아니다. 모바일 실제 브라우저 검증 및 전체 immutable snapshot 검사는 root가 별도로 수행한다.
