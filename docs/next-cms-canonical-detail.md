# CP109 권한을 확인한 정본 본문 조회

MVP #60/#59. native `GET /weact/v1/next-cms/detail`의 선택 query `format=canonical`을 추가했다. 공개 글을 읽기 전용으로 열 때 responsive 표시 HTML이 native 사진 block identity를 없애는 문제를 해결할 서버 표면이다. format을 생략하면 기존 화면 표시를 유지하며 정확한 canonical 이외 값은 400이다.

현재 문서 view 권한이 있어야 원래 post_content bytes를 반환한다. 편집·게시·업로드 권한이나 write gate는 늘리지 않는다. trash 본문은 계속 빈 문자열이다. 최종 응답 전에 사용자·역할·native owner·문서 버전/본문·fixture scope와 UUID를 다시 확인한다. 버전 metadata 조회 후에도 owner를 다시 읽어 늦은 변경을 닫는다. S3 바이트를 읽지 않는다.

TDD missing format 및 마지막 버전 조회 중 owner 변경 RED→93 native assertions, 기존 bridge/demo/list/revisions/media 포함 6 Python tests PASS. Root canonical/bridge/demo 재실행 3 tests PASS와 고정 PHP lint를 확인했다. Next source에서 이 query를 사용하는 연결은 CP110에서 진행한다.
