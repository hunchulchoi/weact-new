# CP111 독립 검색 PDO 읽기 도구

MVP #61. WordPress bootstrap 없이 기존 독립 contents 조회 어댑터에 PDO를 연결했다. 입력은 신뢰된 어댑터의 SELECT와 바인딩 값뿐이며, 네이티브 prepare·예외 모드·비버퍼 조회를 확인하고 SQL 오류/잘못된 행/크기 초과를 거절한다.

별도의 pinned PHP 도구 이미지에 pdo_mysql만 설치한다. 운영 WordPress 이미지나 Portainer 환경을 바꾸지 않았다. 실행 도구는 stage.devfor.link 또는 승인된 stage 내부 mariadb를 대상으로 READ COMMITTED / READ ONLY transaction과 statement 5초 제한을 확인하고, 문서 본문·접속 자격증명 대신 건수와 digest만 출력한다. 끝에는 rollback과 transaction 종료를 확인한다.

TDD 176 PHP assertions/관련 Python 20 PASS. Root 도구 이미지 빌드 및 source/adapter 오프라인 4 tests PASS. 실제 MariaDB의 ATTR_EMULATE_PREPARES 반환값이 정수 0이어서 첫 실행은 connection 단계 FAIL이었다. 회귀 테스트 후 false 또는 정수 0만 허용하도록 수정했다. 문자열 0/true/1 등은 계속 거절한다.

Root 원격 실행 재시도 PASS: WordPress bootstrap false, index/customer/DDL writes 0, read-only transaction 종료 true, 1 batch/0 documents, 빈 SHA256 digest. 기존 native WP 소유 contents를 독립 원본으로 간주하지 않는 정책 때문에 반환 0건이다. 따라서 이 증거는 독립 검색 데이터 전환이나 전체 corpus 색인 완료를 뜻하지 않는다. proof: artifacts/next-cms-cp111-remote-dry-run-proof.json.

일반 검색 writer/alias 전환과 실제 공개 corpus 이전은 후속 작업이다.
