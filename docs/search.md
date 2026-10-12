# CMS 검색

CMS 검색은 Next.js가 직접 제공합니다. 공개 콘텐츠는 PostgreSQL의 기존 가져오기 카탈로그와 Next 소유 발행 테이블에서 읽고, 한국어 분석에는 기존 OpenSearch Nori 서비스의 `_analyze` API를 사용합니다. WordPress, PHP, Relevanssi, WP-Cron은 검색 요청이나 CMS 저장 경로에 필요하지 않습니다.

## 동작

- 헤더 자동완성은 두 글자부터 요청하고 최대 6개 결과를 보여줍니다. 한국어 조합 중에는 요청을 보류하고, 요청 중에는 로딩 표시를 보여줍니다. 방향키, Enter, Escape를 지원하며 검색 제출은 JavaScript 없이도 동작합니다.
- 결과는 페이지당 24건입니다. 분석된 검색어를 원문에 안전한 `<mark>` 태그로 강조합니다. 응답과 결과 페이지는 캐시하지 않습니다.
- 공개 상태이며 예약 시간이 지난 글만 검색합니다. 원본 UUID, 카테고리, URL을 보존하고 기존 `/?content=<UUID>` 주소로 연결합니다.
- 현재 검색은 최대 1,000개 문서를 읽어 제목 가중치와 부분 일치 규칙으로 순위를 계산합니다. 이는 Relevanssi 순위와 완전히 동일하다는 보증이 아닙니다. 더 큰 corpus나 엄격한 기존 순위 일치가 필요하면 별도의 색인/비교 작업이 남아 있습니다.

## 런타임 설정

`compose.deploy.yaml`의 Next 서비스가 `WEACT_CMS_DATABASE_URL`로 PostgreSQL에 연결하고 `WEACT_CMS_NORI_ENDPOINT`로 내부 Nori 서비스를 호출합니다. 기본 Nori 주소는 `http://opensearch-nori:9200`입니다. 색인 read cutover는 기본 비활성입니다. 승인 후 `WEACT_CMS_SEARCH_READ_ENABLED=true`, `WEACT_CMS_SEARCH_READ_ENDPOINT=http://opensearch-nori:9200`, `WEACT_CMS_SEARCH_READ_INDEX=<검증한 구체 index>`를 함께 설정해야 합니다. 불완전하거나 허용되지 않은 설정은 503으로 실패하며 다른 검색 원본으로 자동 전환하지 않습니다.

OpenSearch는 검색 후보 ID와 순위만 제공합니다. 각 요청은 PostgreSQL에서 공개 상태·예약 시각·owned 우선권·legacy 억제를 다시 확인하고 현재 제목·요약·본문을 읽습니다. 오래된 색인 ID가 철회된 글을 되살리지 않습니다. 응답 크기와 요청 시간은 제한합니다.

## 색인 쓰기 준비 경로

Next 코드에는 별도 구체 index generation에 전체 공개 스냅샷을 기록하는 `npm run search:index-snapshot`과 PostgreSQL outbox를 처리하는 `npm run search:index-drain` 경로가 있습니다. 스냅샷 index 이름은 공개 문서 집합의 SHA-256으로 결정됩니다. 증분 작업은 공개 콘텐츠 UUID로 재시도 가능한 upsert 또는 delete를 보냅니다. Bulk 요청은 최대 100개 작업과 4 MiB로 나누며, 스냅샷과 응답도 크기 상한을 적용합니다.

M10-11 마이그레이션 트리거는 Next 발행 상태, legacy 공개 카탈로그, legacy UUID 억제 초안의 insert/update/delete를 outbox에 같은 PostgreSQL 트랜잭션으로 기록합니다. Worker는 색인 전에 현재 PostgreSQL 공개 원본을 다시 읽고, 더 이상 공개되지 않은 UUID는 삭제 작업으로 보냅니다. OpenSearch 읽기는 위 환경 변수로 opt-in할 수 있으나, 검증된 analyzer mapping과 corpus parity를 확인하기 전에는 Stage에서 켜지 않습니다.

Stage에서 전환하려면 승인된 DB 마이그레이션과 권한 확인, Nori analyzer/mapping이 설정된 구체 index 프로비저닝, snapshot 기록, `WEACT_CMS_SEARCH_INDEX`를 지정한 outbox drain 스케줄, 승인 corpus의 검색 결과 확인이 필요합니다. `WEACT_CMS_SEARCH_READ_INDEX`는 alias가 아닌 검증한 concrete index를 가리키며, public read를 켜고 alias를 바꾸는 일은 각각 별도 검수해야 합니다. 이 작업은 Stage 서비스·alias·도메인을 변경하지 않았고, 실제 index 데이터나 검색 parity를 검증했다고 주장하지 않습니다.

검색 카탈로그 테이블과 검토된 내보내기 데이터를 준비하지 않으면 검색은 오류를 반환하고 WordPress/PHP 경로로 대체하지 않습니다. 데이터베이스 URL과 스토리지 자격 증명은 Next 컨테이너의 런타임 환경으로 전달하며 저장소에 기록하지 않습니다.

## 검증과 제한

자동완성, 입력 정규화, 형태소 분석 응답, 공개 상태 필터, 하이라이트 이스케이프, 정렬과 오류 처리는 Next 테스트에서 검증합니다. 실제 Stage corpus와 기존 검색 순위의 비교 및 운영 전환은 별도 승인/검증 단계입니다.
