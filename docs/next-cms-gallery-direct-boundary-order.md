# CP242 선택한 갤러리 사진을 맨 앞·맨 뒤로 이동

## 실제 제품 변경

Plane MVP #43/#59 최신 요구사항은 사진 순서와 캡션·대표사진 관계 보존을 포함한다. 기존 선택 사진 패널은 이전/다음 한 칸 이동만 제공하여, 20번째 사진을 첫 번째로 옮기려면 19번 조작해야 했다.

선택한 갤러리 사진에 **맨 앞으로 이동**, **맨 뒤로 이동** 버튼을 추가했다. 기존 이전/다음 버튼과 `갤러리 사진 N장 중 M번째` 안내를 유지한다. 이미 해당 끝 위치라면 버튼을 비활성화하고 함수 직접 호출도 문서 변경 없이 거절한다. 기존 44px 버튼·키보드 포커스·500px 줄바꿈 스타일을 재사용한다.

## 보존과 차단

- `moveSelectedGalleryPhotoToBoundary(editor,target,'first'|'last',authority,current)`는 현재 루트 갤러리의 선택된 `cmsPhoto`에만 적용한다.
- 기존 `galleryPhotoPosition`의 문서 resource/id/version, scope, 현재 선택 노드, 2..20장, 모든 사진의 소유 문서 identity, editable/IME/inert/실시간 canAct 검사를 그대로 사용한다.
- 원본 ProseMirror 노드 객체를 재배열하므로 attachment/UUID/asset version/SHA/src/ALT/caption 및 갤러리 앞뒤 본문을 변경하지 않는다. 같은 자산을 서로 다른 설명으로 참조한 사진도 각각 유지한다.
- 한 번의 문서 변경 transaction으로 이동하고 전후 `closeHistory` 경계를 두므로 한 번 Undo로 원래 순서를 복구한다. 직전·직후 캡션 수정은 별도의 Undo 단계로 남는다.
- 선택 사진 identity를 유지하고 에디터로 강제 포커스를 옮기지 않는다. 기존 대표사진 선택, 업로드, 삭제, 서버 저장 계약을 변경하지 않는다.
- API/DB/S3 요청과 저장은 발생하지 않는다. 실제 저장은 기존 문서 저장 흐름에서 수행한다.

## 검증

- 기능 부재 RED: 새 20개 테스트가 모두 실패했다(새 함수와 버튼 없음).
- 구현 GREEN: 새 20개 테스트 통과. 실제 Tiptap 편집 모델의 20장 양끝 이동, 모든 원본 노드 보존, 문서 변경 transaction 1회, Undo/Redo, 반복 자산, 소유/권한/IME/inert/선택 노드 변경 차단, Enter/Space 조작, 현재 순서 안내, 네트워크 요청 없음 확인.
- 관련 갤러리 모델·에디터·워크스페이스·본문 변환 회귀 테스트 및 TypeScript 검사를 실행했다. 정확한 수량은 `artifacts/next-cms-cp242-gallery-boundary-related.log`에 남긴다.
- 로그: `next-cms-cp242-gallery-boundary-{red,green,related,typescript}.log`.

합성 이벤트와 로컬 편집 모델 검증이다. 실제 OS 한국어 IME, 실제 고객 자료 저장/재접속 또는 배포 검수 완료를 뜻하지 않는다. 본 변경은 사진 순서 이동 기능이며 #43/#59 전체 완료를 주장하지 않는다.
