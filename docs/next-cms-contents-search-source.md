# CP108 독립 콘텐츠 검색 source

MVP #61의 SELECT 전용 domain adapter다. `ContentsSearchSource`는 기존 contents/source_records를 읽는 주입 reader와 `ContentSearchVisibility`를 사용한다. WordPress bootstrap이나 WP_Post/Relevanssi에 의존하지 않는다. 실제 connection factory·색인 writer·alias 변경·worker·cutover는 연결하지 않았다.

기존 독립 author_ref 값 synthetic-content-seed, weact-public-import-2026-10-09 및 null만 허용한다. wp:* projection은 현재 native 게시 상태를 독립 검증할 정본 권한이 없으므로 제외한다. 따라서 현재 WP 소유 corpus 전체를 대체하는 source가 아니다. page도 이 첫 adapter 범위에서 제외한다. published/미삭제/미래가 아닌 story·notice·report만 반환하며 기존 Contents 공개 조건을 이 범위로 좁힌다.

최대 100개 ascending ID cursor batch와 named bindings를 사용한다. raw batch 8MiB/문서 평문 256KiB를 제한하고 UUID·버전·날짜·source receipt를 검증한다. 같은 배치의 owner/source를 두 번째 SELECT로 다시 읽어 변경·비공개·삭제를 거절한다. 주입 reader는 DB 오류를 반드시 throw해야 한다. 이후 실제 색인 쓰기 시점의 재검증은 writer가 담당해야 한다.

DTO는 content:UUID, 한국어 제목/요약/평문, 기존 /?content=UUID 공개 URL, digest, category와 sourceIdentity(board/idx)를 전달한다. HTML·원본 source URL·author·native ID·raw_fields는 전달하지 않는다. 원본 publication 날짜가 없으면 null을 유지하며 import/created 시각으로 채우지 않는다. scripts/styles·shortcode는 검색 평문에서 제외하고 표 셀 사이 간격을 보존한다.

TDD missing module RED(초기 log의 CP106은 임시 번호)/추가 shape RED→native-free 102 assertions, 검색/Contents 회귀 17 Python tests PASS, 고정 network-none PHP lint PASS. Root adapter와 pilot 오프라인 재실행도 통과했다. browser 테스트는 별도 Python 환경의 playwright import가 없어 실행하지 않았고 stage DB/실제 색인 쓰기도 하지 않았다.
