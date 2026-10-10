# CP118 공개 활동 소식 목록 소스

MVP #60. 고정 익명 endpoint /weact/v1/public-cms/stories에 category/page만 보내고 페이지 receipt를 두 번 읽는다. 전체 5초, JSON 512KiB, exact DTO·중복 JSON/비정규 정수·고유 UUID·5개 분류와 native gallery/feed/board 설정을 확인한다. Cookie/nonce·임의 이미지/원문 URL/본문을 요청하거나 내보내지 않는다.

최대 24개·25번째 sentinel의 hasMore를 사용한다. Source는 native 원래 순서를 보존하며 JS에서 날짜/DB ID로 다시 정렬하지 않는다. 날짜 미상 null을 등록/수정 시각으로 보충하지 않는다. 목록 summary는 최대300Unicode scalars/1200UTF8 bytes의 plain teaser이며 상세 문서 summary는 그대로다.

두 번째 조회에서 공개 상태/페이지 순서/layout/receipt가 달라지면 거절한다. body/reader의 정리는 exact-once이고 producer의 지연된 정리가 전체 시간 제한을 늘리지 못한다. 단절 때 기존 endpoint로 자동 대체하지 않는다.

TDD 신규116 PASS/상세 소스 회귀 포함208 PASS, 타입 검사 PASS. native 목록 endpoint와 UI·SSR 파일럿은 다음 체크포인트에서 연결한다. 이 단계는 실제 갤러리/피드 사진 또는 공개 root 이전 완료가 아니다.

Root가 고정 index tree 48834fee44490370793bb14e70a1c726ff39f416로 격리하여 전체4814 PASS/1 skip, TypeScript 및 production Docker build PASS를 확인했다.
