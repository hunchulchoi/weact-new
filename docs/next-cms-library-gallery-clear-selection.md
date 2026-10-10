# CP238 사진 라이브러리의 갤러리 선택 전체 해제

## 실제 빈 사용 흐름

현재 사진 라이브러리는 현재 페이지에서 클릭한 순서대로 2~20장의 사진을 갤러리에 전달합니다. 선택을 새로 시작하려면 기존에는 체크박스를 하나씩 해제해야 했습니다. 최대 20장 선택을 한 번에 취소하는 명령이 없어 키보드 사용자도 각 체크박스를 다시 방문해야 했습니다.

갤러리 삽입을 사용할 수 있는 현재 라이브러리에 **갤러리 선택 전체 해제** 버튼을 추가했습니다. 선택이 0장이면 비활성화되며, 실행 시 현재 페이지의 선택과 선택 번호만 비웁니다. 갤러리 삽입은 다시 비활성화되고, 이후 클릭한 사진부터 1번으로 새 선택 순서가 시작됩니다.

해제 버튼이 비활성화되면서 포커스가 남거나 사라지지 않도록 처음 선택한 사진의 체크박스로 포커스를 돌립니다. Enter/Space로 전체 해제 후 같은 체크박스에서 Space로 새 선택을 시작할 수 있습니다. 버튼은 한국어 이름·최소 44px 높이·줄바꿈 가능한 기존 스타일을 사용합니다.

## 유지한 범위와 권한

이 기능은 라이브러리의 로컬 선택만 변경합니다. 저장된 사진, 본문, 사진 순서, ALT·캡션·asset identity를 수정하거나 삭제하지 않습니다. 요청이나 insertion callback도 실행하지 않습니다. 본문 갤러리 삽입은 기존 명시적 버튼과 token 전달을 유지합니다.

현재 owner/resource/page의 검증된 결과와 gallery callback·enabled가 있어야 사용할 수 있습니다. 조회 중·결과 오류·권한/기능 철회 시 기존 selection 초기화 정책을 유지합니다. 새 owner로 이동하면 기존 선택과 해제 대상도 사라집니다. inert 경계에서는 새 해제 명령을 실행하지 않습니다. 본문 단일 삽입과 대표 사진 선택은 그대로입니다. 전체 해제는 이 페이지 밖의 사진이나 이전 페이지 선택을 다루지 않습니다.

## TDD와 증거

실제 기존 제품에서 신규 10개 모두 실패하는 RED를 기록했습니다. 제품 구현 후 10개가 통과합니다. 0개 비활성화·1/20장 한 번에 해제·새 선택 순서·원본 ALT/캡션/identity 전달·Enter/Space focus 복귀·권한/기능 철회·페이지 조회·owner 변경·단일/대표 사진 callback을 검증했습니다. 기존 테스트의 timeout이나 assertions를 변경하지 않았습니다.

기존 라이브러리/페이지 복구/사진 교체·키보드와 함께 5개 suite, 55개 테스트가 통과했습니다. 전체 TypeScript `--noEmit --incremental false`도 exit 0입니다.

소유는 기존 `apps/cms/src/components/document-media.tsx`와 `document-media.css`, 신규 `apps/cms/tests/document-media-clear-gallery-selection.test.tsx`, 이 문서 4개입니다. AGENTS와 설치된 Next client guide를 적용했습니다. BlogEditor/native/BFF/upload/metadata/저장 계약/gates와 기존 tests는 변경하지 않았습니다. Git·Plane·stage·customer·DB·S3 쓰기는 없습니다.

로그: `artifacts/next-cms-cp238-gallery-clear-selection-{red,green,related,typescript}.log`. Node 24.21.0·Vitest·jsdom synthetic DOM·키보드 검증이며, 실제 고객 사진이나 원격 브라우저/IME 검수 완료를 주장하지 않습니다.
