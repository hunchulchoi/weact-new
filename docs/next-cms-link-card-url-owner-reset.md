# CP311 선택한 링크 카드의 조합 입력 범위 초기화

## 실제 결함과 변경

MVP #47 URL 카드의 주소 변경 입력에서 조합 중에는 기존 reset effect가 URL 초기화를 생략했습니다. 부모가 동일 컴포넌트 인스턴스에 다른 source/scope, 문서 version, 선택 노드를 전달하면 이전 미저장 주소가 다음 대상에 남고 조합 잠금도 유지되었습니다. 새 카드와 이전 입력을 혼합하지 않도록 `SelectedLinkCardUrl` 내부에서 editor/node/position/owner(resource/id/version)/sourceToken/metadata callback 단위로 입력 세션을 분리했습니다.

이 경계가 바뀌면 새 세션은 실제 현재 카드의 주소로 시작합니다. 이전 URL draft/검토/오류/조회 상태를 폐기하고, 조합 중이었던 이전 세션의 잠금만 종료하며 진행 중 조회는 취소합니다. 이전 DOM의 늦은 이벤트와 unmount 후 캡처된 교체 콜백은 현재 문서에 영향을 주지 못합니다. 부모 BlogEditor의 기존 key/권한 가드는 그대로이며 내부 보호는 부모가 key를 생략한 범위 변경에도 적용됩니다.

같은 owner/선택 노드에서 busy 또는 permission enabled 변경만 있는 경우는 기존대로 미저장 URL을 유지합니다. 조합이 진행 중이면 그 입력을 마무리할 수 있고, 구조 변경/조회는 차단됩니다. 현재 조합 종료는 inert가 된 이후에도 자기 잠금 해제만 수행할 수 있습니다. 새로운 입력/조회/교체를 허가하지 않습니다. 서로 다른 권한 범위로 draft를 넘기거나 자동 조회/자동 저장하지 않습니다.

## 기존 계약 보존

- URL은 기존 공개 HTTPS 정규화·메타데이터 receipt 검증을 사용합니다. 새로운 URL 허용, endpoint, 서버 권한, API/gate 변경은 없습니다.
- 검토 전 원문 문서를 변경하지 않습니다. 교체는 기존 현재 선택/owner/버전 검증과 단일 ProseMirror transaction/Undo를 사용합니다. 제목·설명·썸네일 교체 정책은 기존 CP135 계약 그대로입니다.
- 소유 source 변경 및 늦은 metadata 결과를 폐기하고 기존 15초 전체 조회 기한을 유지합니다. 일반 실패 후 재시도와 새 주소의 명시 적용을 보존합니다.
- local panel inert/aria-disabled와 분리된 노드·unmount 검사를 입력/조회/제목 동의/취소/교체에 적용합니다. 같은 owner의 정상 rerender와 클론 props는 불필요하게 draft를 초기화하지 않습니다.
- 변경은 SelectedLinkCardUrl 제품 파일, 독립 테스트, 이 문서 3개뿐입니다. BlogEditor/helper/native/storage/고객자료/Stage/Git/Plane 변경은 없습니다.

## 증거와 한계

기존 제품 코드에서 독립 테스트 12개 중10개 실제 RED/2개PASS를 확보했습니다. 조합 중6종 owner 교체, 이전 compositionEnd가 새 조합을 해제하는 결함, unmount 뒤 캡처된 교체 콜백 및 panel inert 입력을 재현했습니다. 코드 수정 후 기존 URL 주소 변경 13개 테스트도 통과했습니다. 추가로 동일 owner draft 보존, StrictMode 초기화와 inert 이후 정상 조합 종료를 검증합니다.

로그: `artifacts/next-cms-cp311-url-owner-{red,green,related,typescript}.log`. 증거는 실제 Tiptap/ProseMirror 문서와 React/jsdom 합성 이벤트를 사용하는 오프라인 단위 검증입니다. 실제 OS IME, 고객 계정 또는 인증된 Stage URL 카드 검수 완료를 뜻하지 않습니다. 외부 OG/API 요청이나 계정/DB/S3 쓰기는 실행하지 않았습니다.

최종 신규15개 및 관련6suite105개 PASS, 소유 tracked 변경 diff check 통과입니다. whole tsc 실행에서 CP311 진단은 없었고 별도 동시 개발 `permission-matrix-local-review`의 아직 없는 allowDraftReview prop 11개 진단만 확인했습니다. 해당 로그를 숨기지 않고 Root에게 전달했으며 최종 병합 타입 검증은 그 소유자 구현 완료 후 재실행해야 합니다.
