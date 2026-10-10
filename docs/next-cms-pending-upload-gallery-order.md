# CP248 임시 업로드 사진의 선택 순서→갤러리→저장 연결

## 확인한 기존 연결과 실제 문제

MVP #59 대표사진 연결은 기존 `PendingMediaUploads`/`DocumentMedia` 선택 → workspace `chooseFeatured` → BlogEditor `featuredMedia` → BFF mutation 검증 → native `CmsEditorBody::prepare`의 attachment proof/임시사진 promotion → `CmsMutation`의 `_thumbnail_id` 및 revision → `featuredForBridge` → Next detail DTO로 이미 이어져 있다. 실패 후 동일 업로드 요청 재시도는 CP245에 연결되어 있다. 이 경로와 native 권한/스토리지 계약을 새로 만들지 않았다.

남은 실제 문제는 임시 업로드 여러 사진에서 체크한 순서가 본문에 반영되지 않는 것이었다. `selected[]`는 선택 순서를 보관했지만 `galleryJobs`가 `jobs.filter(...)`로 업로드/표시 순서로 되돌렸고, 이 순서로 사진과 `sourceTokens`를 전달했다. 기존 저장 사진 라이브러리의 CP183 선택 순서 구현과 다른 경로다.

## 제품 변경

- `selected[]` 순서로 현재 성공한 업로드 job을 찾아 갤러리로 전달한다. 사진 asset과 해당 mutationId `sourceTokens`가 같은 인덱스로 이어진다.
- 선택해제 후 다시 고르면 마지막 선택으로 들어간다. 각 체크박스에 **선택 순서 N번**을 표시하고 `aria-describedby`로 연결했다.
- 선택한 임시 사진 수와 2~20장/선택 순서 안내를 표시한다. 기존 WEACT 선택 번호 스타일을 재사용한다.
- 기존 소유 문서·원본 version·업로드 성공·insertedTokens·enabled 조건을 유지한다. 다른 소유 문서를 열면 기존 queue 전체가 unmount되고 선택이 사라진다.
- 중복 선택을 추가하지 않으며, 서로 다른 업로드 응답이 같은 attachment를 반환하면 갤러리 삽입을 거절한다. inert 패널의 삽입·선택 조작도 거절한다.
- ALT/caption/UUID/asset version/SHA/variant/원본 요청 정보는 그대로 전달한다. 대표사진 선택, CP245 upload timeout helper, native API·스키마·게이트·스토리지 ID는 변경하지 않는다.

## 실제 로컬 행동 검증

초기 신규 7개 테스트 중 6개가 기존 제품에서 실패했다. 선택순서/접근성 번호/재시도 뒤 순서/20장 역순/실제 workspace 본문 노드 순서가 재현된 RED였다.

최종 신규 9개는 성공한다. callback뿐 아니라 실제 AuthenticatedWorkspace→BlogEditor의 갤러리 노드 순서, 선택된 업로드 두 건만의 본문 삽입 acknowledgement, 정확한 대표사진 identity, 저장 실패 후 입력 보존 및 동일 저장 payload/mutationId 재시도를 확인한다. 20개 선택에서도 모든 ALT/caption/asset identity를 비교한다. 기존 업로드·실패 복구·리비전 busy·사진/갤러리 workspace·대표사진 DTO 회귀 및 전체 타입 검사를 실행했다.

로그: `artifacts/next-cms-cp248-upload-gallery-order-{red,green,related,typescript}.log`.

합성 로컬 HTTP와 실제 Tiptap 편집 모델 검증이다. 고객 자료 업로드/저장·실제 OS IME·native/storage 실기 완료 또는 MVP #59 전체 완료를 뜻하지 않는다. 외부 쓰기·배포·Git·Plane 변경은 수행하지 않았다.
