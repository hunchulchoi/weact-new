# CP287: 표 셀 선택 도구

MVP #43/#58의 표 기본 편집 흐름에 현재 행·현재 열·표 전체 선택과 셀 선택 해제를 제공한다. 기존 셀 병합은 여러 셀 선택이 필요했지만 사용자 선택 도구가 없어 마우스 드래그 또는 엔진 단축키에 의존했다.

- 기존 canonical table validator 및 실제 ProseMirror `CellSelection.rowSelection`, `colSelection`, `TableMap`을 사용한다. 병합 셀의 rowspan/colspan을 포함한 라이브러리 경계를 그대로 따르며 선택된 고유한 물리 셀 수를 `표 R행 C열 · 선택한 셀 N개`로 알린다. 병합 셀 경계 때문에 한 행 선택이 여러 행을 포함할 수 있다.
- 선택 도구는 sticky 밖에 있어 고정 메뉴 높이를 늘리지 않는다. native button 키보드 사용 중 선택 버튼 포커스를 유지하며, `셀 선택 해제`는 실제 head cell 안의 커서로 전환하고 에디터 포커스로 돌아가 작성할 수 있게 한다. 임의 문서 시작으로 보내지 않는다.
- selection-only transaction에 `addToHistory:false`를 사용한다. 문서 변경 step, dirty 변경, 새 undo event를 만들지 않으며 기존 undo/redo를 보존한다. 선택 이후 기존 병합/분할/행·열 편집 도구를 사용할 수 있다.
- 현재 table node/위치, editor, resource/id/source/version, explicit scope 및 operation epoch를 재검증한다. 양 끝이 현재 표 안의 셀인 selection만 사용한다. permission, IME, busy, inert/aria-disabled, unmount 또는 이전 callback이면 적용하지 않는다.
- 50행×20열/1000물리셀의 기존 한도를 유지한다. 공식 #146d63 및 44px 이상 버튼, 500px 이하 2열 control grid를 사용한다.

## 증거와 범위

`artifacts/next-cms-cp287-table-selection-red.log`는 실제 BlogEditor의 신규 6개 모두 실패(셀 선택 도구 없음)를 기록한다. 실제 Tiptap/ProseMirror 회귀는 row/column/all 및 merged-span 범위, 선택-only HTML/dirty/history 불변, 버튼 Enter, 병합 후 canonical 재열기, 해제 후 typing, 권한/busy/composition/inert, owner 및 캡처된 source/version/epoch/scope callback, 최대 셀 경계를 검증한다.

Native/schema/API/저장 권한/쓰기 gate/사진 및 갤러리 identity는 변경하지 않는다. synthetic composition/키보드 이벤트는 실제 OS IME 또는 모바일 터치 검수 완료를 뜻하지 않는다. 실제 브라우저의 레이아웃/사용성 검수는 root checkpoint에서 별도로 수행한다.
