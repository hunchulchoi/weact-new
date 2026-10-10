# CP214 저장된 사진 목록의 빈 페이지 복구

## 실제 문제

`DocumentMedia`는 20장씩 현재 글의 저장된 사진을 읽습니다. 첫 페이지에서 사진 21장 이상을 확인한 뒤 두 번째 페이지로 이동하는 동안 서버의 현재 사진 수가 20장 이하로 줄면, 정상 응답은 두 번째 페이지의 `items: []`입니다. 기존 화면은 `total > 20`일 때만 페이지 버튼을 보여 주어, 사진이 있는 첫 페이지로 돌아갈 방법이 사라졌습니다.

사진 목록 전체를 닫고 다시 여는 우회 대신, 빈 두 번째 이후 페이지에서 **첫 사진 페이지로** 버튼을 제공합니다. 첫 페이지가 원래 빈 경우에는 기존 **저장된 사진이 없습니다.** 안내만 유지합니다. 후속 페이지는 **이 페이지에 저장된 사진이 없습니다.**라고 안내하므로 전체 글에 사진이 없다고 단정하지 않습니다.

## 제품 동작

- 사용자가 복구 버튼을 누르면 동일 resource/owner의 page 1을 기존 private BFF로 다시 읽습니다. 자동 조회 반복이나 서버 상태 변경은 없습니다.
- 이동 시 이전 결과와 선택 순서를 비웁니다. 갤러리 선택은 현재 페이지에서 다시 해야 하며, 반환되는 원래 사진 identity/ALT/caption은 변경하지 않습니다.
- 복구 버튼이 사라지는 동안 포커스는 항상 존재하는 **사진 목록** 버튼에 돌려 줍니다. 버튼은 native button으로 Enter/Space 조작이 가능하고 최소 높이 44px·컨테이너 폭 안의 줄바꿈을 적용했습니다.
- 기존 owner remount와 요청 AbortController를 사용합니다. owner가 바뀌거나 목록이 닫히면 이전 복구 응답도 무시합니다.
- 읽기 전용 목록에서도 복구할 수 있습니다. 편집 권한 철회 시 삽입/갤러리 선택을 새로 허용하지 않습니다. 조회 401/403 등은 기존 안전한 한국어 오류와 재시도 흐름을 사용합니다.

## 범위와 검증

변경 파일은 `document-media.tsx`, `document-media.css`, 신규 `document-media-empty-page.test.tsx`와 이 문서입니다. `PendingMediaUploads`, `BlogEditor`, source/native/upload/pending jobs와 다른 권한 계약은 변경하지 않았습니다. 클라이언트 기능 개발 전 `apps/cms/AGENTS.md`와 설치된 Next `use-client` 문서를 읽었습니다.

실제 기존 화면에서 복구 안내/버튼이 없는 RED 5개를 기록한 뒤, 신규 behavioral 테스트 6개가 GREEN으로 전환되었습니다. 줄어든 total, total 0, Enter와 포커스, 선택 초기화·원래 사진 값 보존, owner 변경과 abort/늦은 응답, 403 후 page 1 재시도·읽기 전용, 최초 빈 페이지의 자동 조회 없음까지 검증합니다.

로그: `artifacts/next-cms-cp214-library-empty-page-{red,green,related,typescript}.log`.

테스트는 Node 24.21.0·Vitest·jsdom의 synthetic fetch와 키보드 동작입니다. 실제 브라우저·모바일 500px 시각 확인·실기 IME 검증 완료를 주장하지 않습니다. 고객 DB/S3/서버 쓰기, stage 실행, Git/Plane 변경은 없습니다.
