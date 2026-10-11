# CP358 선택한 본문 사진의 대체 텍스트 편집

## 실제 누락과 구현

기존 BlogEditor에는 ALT 입력란이 있지만 매 타이핑마다 본문 노드가 바뀌므로 설명 작성 취소와 명시적 적용의 경계가 없었다. 신규 `SelectedPhotoAlt`는 입력을 로컬에 보관하고 **대체 텍스트 적용**, **대체 텍스트 편집 취소**를 제공한다. 빈 입력을 적용하면 ALT가 빈 문자열이 된다. 변경 한 번을 Undo 한 번으로 되돌리며, 이후 캡션 입력과도 Undo 경계를 분리한다.

단독 본문 사진과 갤러리의 선택한 사진 모두 지원한다. src, attachment, UUID, version, SHA, 캡션, 갤러리 순서 및 주변 본문은 그대로 유지한다. 서버 저장·업로드·원본 파일 변경·사진 삭제·대표 사진 변경은 없다. 입력이 아직 적용되지 않았다면 본문에는 포함되지 않는다.

기존 `isCmsPhotoPlainText` 규칙을 그대로 사용한다: 정상 Unicode, 최대 2,000 UTF-16 단위, 기존 C0/DEL 및 shortcode 금지 경계. 일반 텍스트의 `<`와 `&`는 기존 계약에 따라 허용하며 React/에디터 serializer가 문자열로 취급한다. 추가 정규화나 새 권한은 없다. 잘못된 입력은 로컬에 남겨 수정할 수 있다.

## 현재 선택과 권한

정확한 현재 NodeSelection/노드 참조/위치와 현재 문서 resource/id/version을 확인한다. 갤러리는 기존 2~20장 구조와 모든 사진의 owner identity를 검사한다. 문서·source scope·노드가 바뀌면 이전 초안을 폐기한다. 같은 문서에서 enabled만 철회되면 로컬 입력은 보존하고 적용·취소를 차단한다.

IME 조합 중 입력은 유지하지만 적용하지 않는다. 현재 canAct 검사 전후에 mounted/current props/root DOM을 재검사하므로 검사 도중 owner가 바뀌는 경우도 차단한다. 읽기 전용, inert, 늦은 이전 선택 이벤트, 반복 적용, unmount 뒤 이벤트로 본문이나 콜백을 변경하지 않는다. 합성 React/ProseMirror 검증이며 실제 OS IME 또는 고객 자료 검증을 주장하지 않는다.

## 소유 파일과 Root 연결 패치

신규 네 파일만 소유한다.

- `apps/cms/src/components/SelectedPhotoAlt.tsx`
- `apps/cms/src/components/selected-photo-alt.css`
- `apps/cms/tests/selected-photo-alt.test.tsx`
- 이 문서

BlogEditor는 이 작업에서 수정하지 않았다. Root가 아래 import를 추가하고, 기존 `사진 대체 텍스트` input 한 줄을 교체한다. 캡션 textarea와 사진 이동/교체/삭제 컨트롤은 그대로 둔다.

```tsx
import {SelectedPhotoAlt} from './SelectedPhotoAlt';
```

```tsx
{editor && <SelectedPhotoAlt
  editor={editor}
  target={selectedPhoto}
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
    && editor.isEditable && !editor.isDestroyed && !busyRef.current
    && !composingRef.current && !editor.view.composing
    && !editor.view.dom.closest('[inert]')}
  onComposition={setComposing}/>}
```

기존 ALT 입력 후 곧바로 저장하는 테스트는 입력 후 명시적 적용 클릭을 추가해야 한다. 기존 테스트는 이번 신규 네 파일 범위에서 변경하지 않았다. Root 연결 후 실제 BlogEditor 검증은 별도로 수행한다.

## 증거

`artifacts/next-cms-cp358-photo-alt-red.log`는 실제 missing-module RED, `late-owner-red-final.log`는 canAct 검사 도중 동기 owner 교체를 실제 commit한 RED를 보존한다. 최초 `late-owner-red.log`에는 React 배치 갱신과 NodeSelection의 storedMarks에 관한 잘못된 가정도 포함됐다. 동기 교체는 flushSync로 명확히 모델링하고, ProseMirror가 NodeSelection의 storedMarks를 null로 만드는 점을 반영해 키보드 적용 후 선택 보존을 확인한다. 본문·Undo·사진 identity 검증은 그대로 유지한다.

모든 Vitest 실행은 `--maxWorkers=1`이다. 기존 photo/gallery/order/replacement 관련 회귀와 전체 TypeScript 검사를 기록한다. Stage·DB·S3·Plane·Git 변경은 수행하지 않는다.

최종 자체 25개 테스트 PASS, 관련 8 suites / 106개 PASS. 로그는 `next-cms-cp358-photo-alt-green-final.log` 및 `related-final.log`에 있다. 전체 타입 검사 `typescript-final.log`에는 외부 작업 중인 `tests/client-account-workflow.test.tsx:24`의 mock tuple 오류 한 건이 있었으며, CP358 소유 파일의 타입 진단은 없었다. Root 통합 시 해당 외부 작업의 완료 후 전체 검사를 다시 수행한다.
