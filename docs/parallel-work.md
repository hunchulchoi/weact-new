# 병렬 개발 분담 · 2026-10-09

사용자 지정 pane 세 개를 개발 worker로 사용한다. 디자인·어려운 핵심 개발·통합과
Plane 갱신/최종 체크포인트 커밋은 이 Codex 세션이 맡는다.
동일 checkout에서 파일 소유권을 나누며 worker는 Git add/commit/reset/checkout을 하지 않는다.

| 담당 | 현재 이슈 | 수정 소유권 |
|---|---|---|
| Codex | #1 범위/ADR → #3 도메인/상태/공개 정책 → #17 권한 및 UI 설계 | docs/scope.md, docs/adr/, db/, wp-content/plugins/weact-core/, wp-content/themes/weact/, tests/php/, tests/test_domain.py |
| Devin c344 | #2 재현 환경 | compose.yaml, docker/, scripts/dev/, tests/test_environment.py, docs/development-environment.md |
| Cursor 4070 | #4 합성 fixture | fixtures/, scripts/fixtures/, tests/test_fixtures.py, docs/fixtures.md |
| agy e159 | 완료한 공개 자료 조사 보정 | collection/만; 실제 자료/사진은 합성 seed와 구분 |

먼저 테스트를 작성·실행해 실제 실패를 확인하고 구현·통과 결과를 각각 담당 문서에 기록한다.
작업 도중 공용 파일/인터페이스 변경이 필요하면 Codex에 요청한다.
DB·MinIO는 사용자 지정 stage.devfor.link만 사용한다. 기존 .env와 비밀 없는 .env.runtime은 Git에서 제외한다. 로컬 DB·MinIO를 실행하지 않는다. stage 쓰기는 root와 조율하고 본인 합성 UUID/객체만 수정한다.
실 계정 조건을 만족하지 않는 외부 연동은 로컬 검증과 구분해 보고한다.

## 공유 인터페이스

- 로컬 CMS 스택: WordPress + PHP 8.2 전용 weact-core 플러그인 + weact 가벼운 테마.
- WordPress는 계정/세션/기본 CMS, 도메인 데이터는 기존 db/schema.sql의 별도 테이블을
  플러그인에서 `{wp_prefix}weact_`로 생성·관리한다. 표시와 도메인 로직을 분리한다.
- compose 서비스 이름 wordpress/nginx/wpcli. 웹만 localhost:18080에 bind하며 DB·S3는 stage.devfor.link를 사용한다. 실제 WordPress prefix는 weactnew_, 객체 prefix는 weact-new/.
- wp-content/plugins/weact-core 및 wp-content/themes/weact는 Codex 소유. worker가 임시 bootstrap 생성하지 않는다.
- fixtures manifest는 schema_version=1.0, fixture_origin=synthetic, 고정 UUID/합성 이름,
  155개 카드·139개 고유 PNG. 모든 개체는 합성이며 관찰된 실제 개체 상태/건수와 동일하다고 주장하지 않는다.
- seed 입력은 fixtures/animals.json, 이미지 fixtures/images/, 수용 기준 fixtures/manifest.json,
  baseline fixtures/baseline.json. 실제 수집 자료의 본문/사진을 seed로 복제하지 않는다.

## 후속 배정

- Devin: 환경 완료 후 `tests/test_public_http.py`, `docs/public-http-tests.md`의
  읽기 전용 공개 HTTP 검증. 환경 재시작/코어/테마 수정 없이 RED를 root에 전달한다.
- Cursor: 합성 개체 seed에 이어 `scripts/fixtures/seed-media.php`로 이미 구현한
  Media API를 연결한다. ImageProcessor/S3/gateway/디자인은 root 소유다.
- root: 파일 검증·S3 서명/adapter·처리 lease·갤러리 transaction·이미지 공개/철회와
  관리자 디자인/UI, 각 결과 검수·Git·Plane.

## 이번 체크포인트 분담

아래는 CP13 초기 분담이다. CP16~18의 최신 배정은 마지막 절을 따른다.

- root: schema 1.5 `is_hall_of_fame` boolean, 도메인/API/관리자/테마 네 번째 `honorary` 탭.
  명예 분류는 보호·입양·신청·공개 네 축과 독립적이다. 세 일반 탭은 명예 분류를 제외하고,
  명예 탭에도 published/in_care/미삭제 공개 정책을 적용한다.
- Cursor: fixture 생성기/seed/fixture 테스트/문서만. 합성 honorary 37개의 명시적 boolean을
  추가하고 기존 합성 UUID만 갱신한다. root migration 완료 통지 전 stage seed 금지.
- Devin: 새 `tests/test_public_detail_browser.py`와 `docs/public-detail-tests.md`만.
  상세/필터/모바일/OG acceptance 테스트를 먼저 작성하고 RED를 보고한다. core/테마 수정 금지.
- agy: 사용자와 진행 중인 추가 자료 수집. collection 변경은 root가 자동 stage/commit하지 않는다.
- 모든 worker는 비밀 출력, Git 변경, 로컬 DB/MinIO 실행, 공용 설정 재시작을 하지 않는다.

## CP16~18 최신 분담

- root: 안전한 외부 영상, 상세 구조 정보, 접근성 보정, 공개 후기/소식 조회·디자인,
  합성 소식 문구/고정 UUID, stage 검수·seed 실행·Plane·체크포인트 커밋.
- Cursor: axe tooling/검수 → 상태/관리자 메뉴 수용 테스트 → 합성 소식 seed와 단위 검증.
  각 배정의 테스트·문서·스크립트만 소유하며 운영 DB seed 실행은 root가 맡는다.
- Devin: 상세 영상/구조 정보 검수 → 공개 콘텐츠 stage/API/browser 검수. core/테마 수정 금지.
- agy: 공개 링크 관찰1,115건 완료 후 collection 동결. root가 계약/회귀/권리 상태와
  CSV 행 수를 재확인하고 CP17에서 해당 snapshot만 커밋했다.

## CP19~20 최신 분담

- root: HTML 캐시 설계/핵심·권한/상태 fencing, 실제 갤러리/OG cache 검증,
  파생 물리 정리의 plan hash·asset row/advisory lock·tombstone·retry 설계/구현,
  통합 회귀·Plane 업데이트·체크포인트 커밋.
- agy e159: collection은 동결하고 실제 개발 테스트에 참여한다. HtmlCache 순수
  계약94 assertions와 독립 runner/검수 문서만 수정한다. core/DB/S3/commit 금지.
- Cursor 4070: 캐시 HTTP11 및 run UUID별 합성 helper/문서. 로그인 비밀은 출력하지
  않고 user/row 소유·cleanup을 확인한다. 서비스 재시작/core/commit 금지.
- Devin c344: SigV4 query 서명/S3 scoped inventory·XML 파서·If-Match 저장소 검증,
  읽기 전용 Collector dry-run/테스트/문서. physical apply는 root가 맡는다.
- 모든 worker는 자기 소유 파일만 수정하며 root 검수 때 동결한다. stage 객체를
  삭제하는 테스트는 정확히 자기 실행이 만든 합성 키로만 제한한다.

## CP21 최신 분담

- root: ImageCache·digest URL·현재 DB gate·정확한 파생 경로·SHA256 검증 구현.
  stage fault injection/내용 교체/최종 공개 상태 race/경로 query override의 TDD,
  통합 회귀·Plane·체크포인트 커밋을 맡는다.
- agy e159: 순수 이미지 캐시 계약95 assertions·독립 runner·검수 문서.
  X-WP-Nonce 헤더 우회/빈 헤더 허용을 보강하고 동결했다.
- Cursor 4070: 공개 이미지 HTTP8/browser srcset 및 sanitized bytes/hash/viewport
  검수. preview는 공개 digest가 없는 기존 경로로 확인한다. core 수정 금지.
- internal image_cache_review: source read-only review. nonce 헤더 누락, REST query의
  path override, animal/manifest 두 조회 사이 상태 변경을 발견해 root TDD로 수정했다.
- Devin c344의 기존 개발 산출물은 CP20에서 동결한다.

## CP22 최신 분담과 stage 검수 직렬화

- root: 모든 REST path identity 보강·private preview exact path/SHA/최종 DB gate,
  실제 stage 읽기·쓰기 및 원본 경로/체크섬/revision race·fixture delete retry TDD.
  각 stage 실행 완료를 확인한 후 다음 fixture를 실행한다. 전체 회귀·Plane·커밋을 맡는다.
- agy e159: NEW 순수 callback 계약36 assertions·runner·문서. network-none mock은
  identity를 검증하며 actual permission 검수와 구분한다. 최종 GREEN 후 동결했다.
- Cursor 4070: NEW security-gap-audit.md를 tracked source 읽기만으로 작성했다.
  실제 env/비밀·stage/network 검수 없이 구현/미검수/미구현을 구분하며 이후 동결한다.
- internal review: source/test cleanup read-only 검수. 새 개체 cleanup 실패가 gallery
  cleanup을 건너뛰는 문제를 발견했고 root가 nested finally로 보강했다.
- CP21 회귀에서 late 외부 gallery probe가 public4탭 총수를156으로 늘렸고,
  실패한 DELETE 뒤 orphan1건도 확인했다. exact 소유·참조/진행작업0을 검사해 정리했다.
  모든 worker의 stage 동결 보고를 받은 뒤 기본 데이터 감사와 통합166 회귀를 시작한다.
  개발 파일 작업은 병렬로 유지하고, 공용 stage fixture 검수는 root 한 실행으로 제한한다.

## CP23 · 이관 입력과 read-only dry-run

- root: migration 계약/schema, Manifest/DryRun 코어·CLI, admin/path/충돌/비활성 종과
  stage 쓰기0·반복 보고 검수. 실제 백업/apply/retry/rollback은 후속 범위다.
- agy e159: 별도 합성25행 trial input 및 offline PHP306 assertions/runner를 실제 작성.
  missing fields·원본 계약 혼입·enum/date/type·중복·source_key 공백 RED→GREEN 후3파일 동결.
- internal review: 소스/설계 읽기만 수행. stored precision에서 weight가0이 되는 결함과
  species 조회 누락·PAD SPACE source identity 위험을 발견. root 각각 RED→GREEN 보강.
- domain16테이블을 정렬한 전체 row SHA로 dry-run 전후 비교했다. 관계 테이블은
  단일 id를 가정하지 않는다. HTTP 차단/SELECT 강제로 dry-run 부작용을 검사한다.
- worker stage 작업은 계속 동결하며 전체170 회귀는 root가 직렬 실행한다.

## CP24 · transactional DB receipt

- root: Repository callback/최종 read guard, actual stage commit/rollback/race 및
  count 조회 실패 주입 검수. UUID3개와 무작위 InnoDB fixture 테이블만 만들고 정리한다.
- agy e159: NEW pure mock transaction65 assertions와 runner를 작성, RED→GREEN 후 동결.
  mock receipt 컬럼은 현재 source_records와 구분하고 예외·순서·실패 read를 검증한다.
- internal review: count 실패를0으로 오인하는 cleanup 위험과 transactional receipt
  table/콜백 domain 불변 조건을 발견. root가 테스트 실패 주입과 계약을 보강했다.
- 기존 focused stage 회귀9는 root 직렬 실행. 전체170은 CP23 source 기준이며
  새2 tests 및 CP24 source를 포함한 전체172로 혼동하지 않는다.
