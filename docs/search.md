# CMS 검색 (M09)

공개 `weact_page`와 `weact_story`의 제목·요약·본문·게시판 분류를 검색한다. 개체 이름/입양 조건은 기존 입양 검색에서 찾는다.

## 구성

- Relevanssi 무료 4.28.4: WordPress SQL 색인 및 관련도 순위. 제목 가중치 6, AND 검색, 자동완성은 접두어 검색. 검색어 기록은 꺼둔다.
- 기존 OpenSearch 2.18.0 `analysis-nori`: 문서와 검색어의 한국어 형태소 분석. 원문 CMS 필드는 수정하지 않는다. 별도 OpenSearch 문서 색인은 만들지 않는다.
- 헤더: 2자부터 250ms 지연 후 최대 6개 제안. Nori가 아직 완성되지 않은 마지막 2자 이상 단어를 제외하면 그 접두어도 검색한다. 한국어 조합 중에는 요청하지 않는다. 방향키/Enter/Escape 지원. Enter 제출은 JavaScript 없이도 동작한다.
- 결과: 페이지당 24건, 분석한 검색어를 원문에서 안전한 `<mark>`로 강조한다. 검색 응답과 결과 화면은 캐시하지 않는다.

## 배포 설정

Portainer **Environment**의 `SEARCH_ENDPOINT=http://opensearch-nori:9200`을 고정한다. WordPress/wpcli는 기존 외부 `opensearch_opensearch-net`에 연결한다. MinIO는 기존 `S3_ENDPOINT=http://minio:9000`을 유지한다.

로컬에서는 `.env.runtime`의 `SEARCH_ENDPOINT`에 Infisical에 등록된 기존 OpenSearch endpoint를 설정한다. 로컬 DB/MinIO/OpenSearch를 만들지 않는다.

Dockerfile은 공식 Relevanssi zip의 SHA256을 검증하고 안전하게 추출한다. WordPress 볼륨에 플러그인 파일이 준비된 후 `wp plugin activate relevanssi`로 활성화한다.

## 색인과 복구

CMS 저장은 네트워크 응답을 기다리지 않고 WP-Cron 단일 작업을 예약한다. 분석 장애에는 15/60/300초 간격으로 재시도한다. 분석은 기존 색인을 삭제하기 전에 모두 완료한다. 원문 digest, 원문 공개 여부를 색인 전후와 검색 결과 반환 직전에 다시 확인한다. 후보는 한 번의 원문/메타 묶음 조회로 검증하고 WordPress/Relevanssi 캐시를 채워 후보마다 DB를 조회하는 문제를 피한다. 비공개/비밀번호/미래 게시물/초안과 변경 후 아직 미색인인 글은 노출하지 않는다.

실패가 계속되면 관리자 CLI로 다시 실행한다. 기존 digest가 일치하는 글은 건너뛰므로 재실행 가능하다.

```sh
docker compose --env-file .env --env-file .env.runtime run --rm \
  -e WEACT_SEARCH_REINDEX_ALLOW=1 wpcli \
  eval 'require "/workspace/scripts/search/reindex.php";'
```

`WEACT_DATA_SCOPE=weact-new`, staging, `weactnew_` 테이블 접두어가 일치해야 한다. 결과 `failed_ids`가 비어 있어야 완료다. 단일 문서당 원문 평문은 256KiB, 검색어는 120자/480바이트까지 처리한다. 분석 장애에는 검색 API가 503을 반환하고 UI가 재시도 안내를 표시한다.

## 검증

오프라인 단위 테스트는 Nori 응답 제한, 실제 Relevanssi의 원문 재조회, SQL 오류가 후속 쿼리로 가려지는 사례, 동시 저장·잠금·공개 상태, 안전한 강조와 IME/늦은 응답을 검사한다. 실제 native smoke는 전용 임시 글만 만들고 정리한다. 브라우저 검증은 375/1440px 및 JavaScript 없는 제출을 포함한다.
