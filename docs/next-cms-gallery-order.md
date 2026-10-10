# CP160 갤러리 사진 순서 편집

MVP #56/#59의 로컬 에디터 기능이다. 선택한 갤러리 사진을 한 칸 이전/다음 위치로 옮긴다. 업로드, 삭제, 서버 저장, 고객 자료 변경은 수행하지 않는다.

## 새 파일과 인터페이스

- `apps/cms/src/lib/editor/cms-gallery-order.ts`: `galleryPhotoPosition`과 `moveSelectedGalleryPhoto`.
- `apps/cms/src/components/SelectedGalleryOrder.tsx`: 한국어 순서 안내와 이동 버튼.
- `apps/cms/src/components/selected-gallery-order.css`: WEACT 녹색, 44px 버튼, 500px 이하 줄바꿈.
- 신규 helper/UI 테스트 두 개.

컴포넌트 props는 `editor`, `target: {pos, node}`, `owner: {resource, id, version}`, `scopeToken`, `enabled`, `canAct`다. 현재 에디터 안의 선택된 `cmsPhoto`만 대상으로 하며, 최상위 `cmsGallery`의 직접 자식이어야 한다. 갤러리의 모든 사진은 같은 문서의 검증된 `/api/cms/media` identity를 가진다. 반복된 자산 참조도 허용한다.

helper는 호출 시점의 owner/scope/target을 캡처하고 최신 문서 권한을 확인한다. IME, inert, 읽기 전용, busy, 문서 교체, 오래된 선택/노드, 첫/마지막 위치에서는 변경하지 않는다. `canAct`는 현재 사용자·원본 문서·문서 버전과 실제 편집 허용 상태를 검사하는 상위 에디터의 동기 콜백이다. 새 helper 자체가 서버 권한이나 저장 권한을 부여하지 않는다.

인접한 기존 노드를 그대로 교환하므로 ALT, 캡션, attachment/UUID/assetVersion/SHA/src와 앞뒤 본문을 보존한다. 이동 앞뒤에 history 경계를 두어 앞선 캡션 수정, 이동, 이후 캡션 수정이 서로 실행 취소에 합쳐지지 않는다. 이동에는 한 번의 본문 변경 트랜잭션과 실행 취소 경계용 비본문 트랜잭션을 사용한다. 선택은 이동한 사진을 계속 가리키고 버튼의 키보드 포커스를 에디터로 강제 이동하지 않는다.

## BlogEditor 연결 (Root 소유)

기존 `blog-editor.tsx`는 이 작업에서 수정하지 않았다. Root가 다음 좁은 연결을 적용한다.

1. `SelectedGalleryOrder`를 import하고, 기존 `cms-gallery` import에서 `moveGalleryPhoto`를 제거한다. 기존 helper/API는 삭제하지 않는다.
2. 갤러리 사진이면 새 컨트롤을 표시한다. 기존 `사진 위로`/`사진 아래로` 버튼은 갤러리가 아닌 독립 사진에서만 유지한다. 삭제 기능은 기존 경로를 유지한다.
3. 다음과 같이 선택된 사진 패널에 연결한다.

```tsx
{selectedPhoto.gallery && editor && <SelectedGalleryOrder
  editor={editor}
  target={selectedPhoto}
  owner={{resource:document.resource,id:document.id,version:document.version}}
  scopeToken={props.previewScopeToken??initialDocument}
  enabled={editable && initialDocument.operations.view
    && initialDocument.operations.edit && initialDocument.compatibility.editable
    && !composing && busy===null}
  canAct={()=>editable && initialDocument.operations.view
    && initialDocument.operations.edit && initialDocument.compatibility.editable
    && metadataAuthority.current.source===initialDocument
    && metadataAuthority.current.document.id===document.id
    && metadataAuthority.current.document.resource===document.resource
    && metadataAuthority.current.document.version===document.version
    && !busyRef.current && !composingRef.current && !editor.view.composing
    && !editor.view.dom.closest('[inert]')}
/>}
```

상위 `transaction` listener가 새 선택의 위치·노드를 갱신하여 이동 직후 안내와 첫/마지막 버튼 상태를 업데이트한다. 기존 갤러리 에디터 테스트의 갤러리 이동 버튼 이름은 `다음 위치로 이동`으로 바꾼다. 독립 사진의 기존 이름은 그대로다.

## 검증 범위

missing-module RED를 기록한 뒤 실제 Tiptap/ProseMirror 문서와 history로 구현을 검증했다. owner 객체가 guard 실행 중 같은 참조에서 변경되는 경계도 실제 실패를 기록한 뒤 snapshot 캡처로 고쳤다. 에디터는 활성이고 컨트롤만 inert인 경우도 실제 실패를 기록한 뒤 컨트롤의 inert 조상 확인으로 차단했다. 새 helper/UI 테스트는 순서·본문·메타 보존, 한 번 Undo/Redo, 이전/이후 편집 분리, 연속 이동 분리, 현재 선택, foreign owner, 문서 버전/scope, 권한/IME/inert/읽기 전용, keyboard activation, fetch 미호출을 확인한다.

jsdom/정적 CSS 검증이다. 실제 모바일 픽셀 배치, 공개 사이트 반영, 서버 저장·revision·DB/S3 무변경의 원격 실측이나 브라우저 저장 후 재열기 검증은 여기서 주장하지 않는다. Root의 wiring과 실제 통합 검증은 별도다.

최종 focused 검증: 신규 32개, 관련 9 suites 총 121개 통과. 전체 TypeScript 실행에는 CP160 진단이 없었지만 병렬 개발 중인 PublicRichBody/PublicSearchResults missing-module 및 파생 implicit-any 진단 5개가 있어 전체 실행은 exit 2였다. 통합 완료 후 Root가 전체 타입을 다시 검증한다. 로그는 `artifacts/next-cms-cp160-gallery-order-{red,authority-red,inert-red,green,typescript}.log`다.
