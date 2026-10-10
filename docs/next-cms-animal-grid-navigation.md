# CP93 개체 목록 URL 및 탐색 복원

Plane MVP개발 #42. `/admin/animals`의 q/offset/보호·입양·신청·공개 상태/publicTab/domain UUID id를 보존한다. WordPress post ID를 개체 UUID로 취급하지 않는다. q는 원문 공백을 포함한 최대120 scalar/480UTF8bytes, offset은24 배수·0..1,000,000(최대유효값999,984) canonical 정수다. 중복·array·잘못된 percent UTF8·다른 업무 query를 거절한다. 서버도 같은 parser를 쓰며 현재 원천 인가로 목록과 선택 상세를 조회한다.

검색 제출·상태·페이지·상세 선택은 로컬 관리 URL에 기록하고 브라우저 뒤로/앞으로 이동은 온라인 조회로 복원한다. history에는 위치 번호와 URL만 저장하며 기존 Next 상태를 보존한다. 실제 본문·계정 권한·토큰·사진·row cache를 history에 넣지 않는다. 자기 화면이 생성한 경로만 복원하고 다른 history는 현재 주소로 복구한다.

이름 미저장 이동에는 확인을 적용한다. 이름 저장·한국어 조합·로그아웃 중에는 탐색을 차단한다. 이름 편집기와 로그아웃은 선택 optional callbacks로 부모 busy/dirty 상태를 동기적으로 갱신한다. 기본 단독 로그아웃 동작은 유지한다. 계정·초기 조건 변경에서 진행 요청을 취소하고 이전 응답을 폐기하며 재사용된 이전 목록/상세를 새 권한의 자료로 보여 주지 않는다. 명시적 목록 버튼도 캐시 대신 새 목록을 읽는다.

TDD URL52·서버진입9·워크스페이스탐색29·이름상태5·로그아웃상태5 신규. 실제 RED30/33과 홈링크/초기필터 재사용/명시적 목록 조회의 추가 RED를 확인했다. UI관련13 suite193건 GREEN. 기존 캐시 즉시 복귀를 기대하던 테스트만 새 온라인 조회를 기다리도록 바꾸고 늦은 응답·401/409·열선택 검증을 보존했다. 정확한 checkpoint tree의 전체 3,833건 PASS·1건 skip, TypeScript 및 production build PASS로 통합 검증했다. 브라우저 history 및 composition의 합성 이벤트 테스트이며 실제 OS 한국어 IME 검수나 클라이언트 계정/운영 배포 합격을 의미하지 않는다.
