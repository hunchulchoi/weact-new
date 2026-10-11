# CP351 링크 카드 설명 직접 편집

## 구현 범위

선택한 v2/v3 링크 카드의 설명을 직접 입력하고 명시적으로 적용할 수 있다. 빈 입력을 적용하면 설명만 제거한다. 취소는 현재 저장된 설명으로 로컬 입력을 되돌린다. v1 카드에는 가져온 정보의 시각이 없으므로 먼저 기존 링크 정보 조회 흐름을 안내하며 시각을 발명하지 않는다.

URL, 제목, fetchedAt, 썸네일 attachment/UUID/version/SHA/ALT/caption/source는 변경하지 않는다. 주변 본문과 선택 위치도 보존한다. 설명 변경은 기존 에디터 트랜잭션 한 번이며 각각 Undo 한 번으로 복원할 수 있다. 네트워크 요청, 업로드, 저장, 권한 확대는 없다.

## 입력과 현재 문서 경계

원문 입력은 최대 500 UTF-16 단위이며 정상 Unicode여야 한다. TAB/LF/CR과 일반 공백은 적용 시 하나의 공백으로 정리한다. 기존 설명 validator의 제어문자·bidi·대체문자·태그·shortcode·noncharacter 금지 규칙을 적용한다. NFC 정규화는 하지 않는다. 유효하지 않은 입력은 로컬에 보존하며 본문을 바꾸지 않는다.

정확한 최상위 카드 NodeSelection, 노드 identity, 문서 resource/id/version, source scope를 확인한다. 문서/버전/카드/source 교체는 로컬 초안을 지운다. 같은 문서의 enabled 철회는 로컬 초안을 보존하지만 변경·취소 콜백을 차단한다. IME 조합 중 textarea 입력은 보존하고 적용을 막는다. inert, 읽기 전용 에디터, 늦은 이전 노드 이벤트, unmount 뒤 이벤트 역시 적용하지 않는다. 이는 합성 DOM/ProseMirror 검증이며 실제 OS IME 검증은 아니다.

## 소유 파일과 에디터 연결

새 파일 다섯 개만 소유한다: `cms-link-card-description.ts`, `SelectedLinkCardDescription.tsx`, `selected-link-card-description.css`, `selected-link-card-description.test.tsx`, 이 문서. 기존 BlogEditor는 CP352 소유이므로 Root가 연결한다.

```tsx
import {SelectedLinkCardDescription} from './SelectedLinkCardDescription';
```

기존 `SelectedLinkCardTitle` 다음에 아래를 삽입한다. `canAct`는 메타데이터 네트워크 callback이 없어도 로컬 설명을 편집할 수 있도록 독립적으로 검증한다.

```tsx
{editor && <SelectedLinkCardDescription
  editor={editor}
  target={selectedLinkCard}
  owner={{resource:document.resource,id:document.id,version:document.version}}
  scopeToken={props.previewScopeToken??initialDocument}
  enabled={editable && initialDocument.operations.view && initialDocument.operations.edit
    && initialDocument.compatibility.editable && !composing && busy===null}
  canAct={()=>editable && initialDocument.operations.view && initialDocument.operations.edit
    && initialDocument.compatibility.editable
    && metadataAuthority.current.source===initialDocument
    && metadataAuthority.current.document.id===document.id
    && metadataAuthority.current.document.resource===document.resource
    && metadataAuthority.current.document.version===document.version
    && !busyRef.current && !composingRef.current && !editor.isDestroyed
    && editor.isEditable && !editor.view.composing && !editor.view.dom.closest('[inert]')}
  onComposition={setComposing}
  onUpdated={node=>{
    if(humanCardTitles.current.has(selectedLinkCard.node))humanCardTitles.current.add(node);
    cancelMetadata();
  }}/>}
```

검증 로그는 `artifacts/next-cms-cp351-link-card-description-{red,green,related-isolated,typescript}.log`에 둔다. missing-module RED 이후 실제 Editor와 React를 사용해 변경/제거/Undo/메타데이터 보존 및 현재 권한 가드를 확인한다. 일반 병렬 related 실행의 호스트 부하 timeout 로그도 보존하며, timeout 값을 늘리거나 기존 검증을 제거하지 않는다. 실제 BlogEditor 화면 연결은 Root 패치 이후 별도로 확인한다. 고객·Stage·DB·S3 자료 변경은 수행하지 않았다.

단일 워커 관련 검증은 8 suites / 178 tests PASS, 전체 TypeScript 검사는 exit 0이다. 자체 30개 테스트가 포함되어 있으며 v3 사진 identity/ALT exact 보존, foreign owner 거절, 권한 복구, 반복 적용 차단, 변경 두 번의 독립 Undo도 확인한다.
