# CP183 사진 라이브러리 갤러리 선택 순서

## 실제 변경

기존 `DocumentMedia`는 선택한 attachment ID를 클릭 순서로 기록했지만, 삽입 대상은 `result.items.filter(...)`로 만들었습니다. 따라서 선택 순서와 다르게 라이브러리 표시 순서대로 갤러리가 만들어졌습니다.

이제 선택 ID 배열 순서대로 현재 페이지에서 원래 `CmsMediaLibraryItem`을 찾습니다. 원래 item의 attachment·UUID·version·SHA·thumbnail/image identity·ALT·caption·크기를 그대로 전달하며 새 identity나 대체 텍스트를 만들지 않습니다. 라이브러리 자체 표시 순서는 변경하지 않습니다.

사진을 해제하면 남은 사진의 선택 번호를 앞당깁니다. 다시 선택하면 마지막 번호로 추가합니다. 각 체크박스 옆에 한국어 `선택 순서 N번`을 보여주고 `aria-describedby`로 동일한 번호를 안내합니다. 현재 페이지에서 선택한 순서대로 2~20장을 넣는다는 안내와 선택 수를 표시합니다. 여러 페이지의 선택을 합치지 않습니다.

## 입력·권한·현재 페이지 경계

현재 page/resource/id와 맞는 완료된 결과에 대해서만 선택·삽입합니다. 선택 ID는 중복 추가하지 않고 최대20개이며, 모든 선택이 현재 페이지의 같은 owner에 속한 기존 `cmsPhotoAttrsFromAsset` 검증을 통과해야 합니다. 불완전한 선택에서 일부만 조용히 넣지 않습니다. 응답에 중복 attachment ID나 잘못된 ID가 있으면 페이지를 일반 오류로 거절합니다.

owner 또는 resource 변경 시 기존 key remount가 이전 썸네일·선택을 즉시 폐기합니다. 페이지 이동, 재조회, 오류 후 재시도는 기존 요청 취소와 선택 초기화를 유지합니다. 목록을 닫거나 편집 enablement가 철회되거나 갤러리 callback이 제거되면 선택도 초기화합니다. 다시 허용돼도 이전 선택을 되살리지 않습니다. 늦은 이전 요청은 AbortController 조건으로 무시합니다.

이 UI의 `enabled`는 서버 권한을 새로 부여하지 않습니다. 기존 source/네이티브 인증, 사진 identity 검증과 상위 에디터의 owner/documentVersion/IME/inert/읽기 전용 가드는 변경하지 않았습니다. 단일 사진 삽입·대표사진 선택과 callback token 의미도 그대로입니다. 갤러리 callback 호출은 로컬 편집 요청이며 원격 업로드·삭제·저장 작업은 추가하지 않습니다.

## 접근성·검증

기존 한국어 checkbox와 버튼을 유지하며 키보드 Space 선택을 지원합니다. 번호는 글자와 화면 낭독기 설명으로 제공하고 색상만으로 순서를 구별하지 않습니다. 선택 label의 최소 높이와 모바일 삽입 버튼은44px이며500px 이하에는 버튼을 컨테이너 폭에 맞춥니다. 실제 작은 화면 픽셀 배치 검증은 별도입니다.

표시 순서가 아닌 클릭 순서, 번호 누락, 해제/재선택, 최대20장, enablement/callback 철회와 중복 응답에 대해 기존 구현에서 8개 실제 RED를 확보한 뒤 수정했습니다. owner/resource/page 변경, 재조회·권한 오류, 외부 owner identity, 기존 단일 사진/대표사진 동작도 검증합니다.

증거: `artifacts/next-cms-cp183-library-gallery-selection-{red,green,related,typescript}.log`.

범위는 `document-media.tsx`, `document-media.css`, 기존 전용 테스트와 이 문서입니다. BlogEditor, 네이티브/BFF/upload source, pending 작업, DB/S3/고객 자료, 운영 권한·Git·Plane은 변경하지 않았습니다. jsdom의 로컬 callback 검증을 실제 저장·운영 브라우저 검증으로 주장하지 않습니다.
