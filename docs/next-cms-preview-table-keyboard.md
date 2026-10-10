# CP276: 미리보기 표의 키보드 탐색과 가로 스크롤

MVP #43/#56의 읽기전용 편집 미리보기에서 넓은 표를 좁은 셀로 압축하던 표시와 버튼만 순회하던 포커스 순서를 보완한다.

서버가 검증한 preview tree의 각 table을 `본문 표 N` 이름을 갖는 `role=region`, `tabIndex=0` 가로 스크롤 영역에 담는다. table에도 같은 접근성 이름을 준다. colspan을 포함한 첫 행의 논리 열 수에 따라 최소폭을 열당 72px, 최대 20열로 계산한다. 표는 모달을 넓히지 않고 자체 영역 안에서 스크롤한다. 기존 셀 태그·colspan·rowspan·텍스트·줄바꿈·사진 설명은 유지한다. 이 포커스 영역·CSS 폭은 React 표시용이며 저장 입력/서버 HTML/사진 권한을 생성하지 않는다.

Tab/ShiftTab은 닫기·오류 재조회 등 현재 버튼과 표 영역을 문서 순서대로 순회하고 모달 끝에서 순환한다. 포커스 대상은 키 입력마다 다시 조회하며 disabled, 음수 tabindex, hidden, inert, aria-hidden, aria-disabled 및 CSS display/visibility로 숨겨진 대상/상위 요소는 제외한다. 방향키의 스크롤은 브라우저 기본 동작을 유지한다. 조합 중 키는 처리하지 않으며 기존 Escape/닫기와 원래 미리보기 버튼의 포커스 복원을 유지한다.

## 범위와 증거

- `artifacts/next-cms-cp276-preview-table-red.log`: 변경 전 실제 ContentPreview 신규 10개 중 9개 실패, 1개 통과. 표의 이름 있는 초점/스크롤 영역과 Tab 접근 부재를 재현했다.
- 신규 테스트는 20열/병합셀·여러 표의 순서, 양방향 Tab, 동적 오류/조회 상태, 가려진 초점 대상, 입력 보존, Escape/조합, owner/scope 변경 및 이전 응답 폐기를 검증한다.
- 기존 preview sanitizer/private-photo queue/source・route/owner/version/권한 처리 계약은 변경하지 않는다. 미리보기를 열거나 읽는 동작은 저장하지 않는다.
- 실제 OS IME 또는 375/1440 브라우저에서의 스크롤 검수를 jsdom 테스트로 대체하지 않는다. 실제 뷰포트 검수는 root의 immutable checkpoint 과정에서 별도로 수행한다.
