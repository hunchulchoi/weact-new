# CP235 대시보드 게시 상태에서 작업 목록으로 이동

## 요구사항과 실제 빈 흐름

Plane #49 `[P0] 관리자 대시보드·입양/최근 글/후원 현황`의 최신 description/acceptance를 읽기 전용으로 확인했습니다. 이슈는 최신 글의 게시 상태·시각·작성자를 제공하고 조회 정책을 목록/드릴다운에도 동일하게 적용하도록 요구합니다. 현재 대시보드의 개체 숫자 드릴다운, 공개/수정 모드와 전체 게시판 바로가기는 이미 있으므로 변경하지 않았습니다.

최근 글의 게시 상태는 기존에 표시용 span이었습니다. 초안·예약·비공개 등 같은 상태의 업무 목록을 확인하려면 전체 게시판으로 간 뒤 필터를 다시 설정해야 했습니다. 현재 상태 배지를 해당 게시판의 같은 상태 목록으로 이동하는 링크로 바꿨습니다.

## 정확한 링크와 권한 범위

링크는 검증된 카드 resource와 행 status만 사용해 고정 `/admin`으로 생성합니다. 문서 id는 붙이지 않고 첫 페이지·빈 검색어로 열립니다. 최근 수정 모드는 기존 `modified_desc` 기본 정렬, 최근 공개 모드는 `publish` 상태와 `published_desc` 정렬을 유지합니다. 기존 제목 링크의 해당 글 상세 이동과 게시판 전체 바로가기는 변경하지 않았습니다.

한국어 접근성 이름은 `구조 소식 초안 글 보기`와 같이 게시판·상태·행동을 나타냅니다. 실제 anchor이므로 Tab/Enter로 사용할 수 있고, 밑줄·기존 focus outline·최소 44px 높이로 조작 가능성을 표시합니다. 새 API, 상태별 숫자, 기간별 실적, 후원 연결, 수정/삭제 권한을 만들지 않았습니다.

현재 source가 view를 허용한 검증된 행에만 링크가 있습니다. 빈/조회 불가 카드에 상태나 숫자를 추정하지 않으며, 새로고침·401/403·actor/source 교체로 기존 자료가 지워질 때 링크도 사라집니다. destination의 기존 SSR/native 조회 권한을 그대로 적용합니다. 링크 자체는 조회 grant가 아닙니다. 원본 DTO URL은 사용하지 않습니다.

## TDD와 소유

실제 기존 제품에서 신규 13개 중 12개 실패·1개 통과의 RED를 기록했습니다. 제품 변경 후 13개가 통과합니다. 공개/초안/비공개/검토/예약/휴지통 각 상태, 현재 표시 정렬, 정확한 resource·status·첫 페이지, 문서 id 미포함, readonly 행의 조회 링크, private 원본 URL 미사용, source 변경·권한 실패·빈/조회 불가·Tab focus를 검증합니다.

기존 대시보드·표시 모드·입양 모집·SSR 드릴다운·그리드 URL parser와 함께 6개 suite, 204개 테스트가 통과했습니다. 전체 TypeScript `--noEmit --incremental false`도 exit 0입니다.

소유는 기존 `apps/cms/src/components/DashboardWorkspace.tsx`와 `dashboard-workspace.css`, 신규 `apps/cms/tests/dashboard-status-work-links.test.tsx`, 이 문서 4개입니다. 기존 테스트와 SSR/native/source/계약/grid/parser/gates는 수정하지 않았습니다. Plane skill은 읽기에만 사용했으며 Git·Plane·stage·customer·DB·S3 쓰기는 없습니다. AGENTS와 설치된 Next client guide를 적용했습니다.

로그: `artifacts/next-cms-cp235-dashboard-status-work-links-{red,green,related,typescript}.log`. Node 24.21.0·Vitest·jsdom synthetic 검증이며 원격 실제 계정/UI 검수나 이슈 전체 대시보드 수용 완료를 주장하지 않습니다. 기간 입양/후원 지표 등 기존 미연결 범위는 이 변경의 기능이 아닙니다.
