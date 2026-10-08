# 병렬 개발 분담 · 2026-10-08

사용자 지정 pane 두 개를 개발 worker로 사용한다. 디자인·어려운 핵심 개발·통합과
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
별도 .env/실 DB/S3에 연결하지 않는다. 로컬 설정은 .env.local이며 Git에서 제외한다.
실 계정 조건을 만족하지 않는 외부 연동은 로컬 검증과 구분해 보고한다.

## 공유 인터페이스

- 로컬 CMS 스택: WordPress + PHP 8.2 전용 weact-core 플러그인 + weact 가벼운 테마.
- WordPress는 계정/세션/기본 CMS, 도메인 데이터는 기존 db/schema.sql의 별도 테이블을
  플러그인에서 `{wp_prefix}weact_`로 생성·관리한다. 표시와 도메인 로직을 분리한다.
- compose 서비스 이름 db/wordpress/nginx/minio/minio-init/wpcli. 외부 계정 없이 localhost만 bind.
- wp-content/plugins/weact-core 및 wp-content/themes/weact는 Codex 소유. worker가 임시 bootstrap 생성하지 않는다.
- fixtures manifest는 schema_version=1.0, fixture_origin=synthetic, 고정 UUID/합성 이름,
  155개 카드·139개 고유 PNG·활성43/비활성112의 관찰 구조를 재현한다.
- seed 입력은 fixtures/animals.json, 이미지 fixtures/images/, 수용 기준 fixtures/manifest.json,
  baseline fixtures/baseline.json. 실제 수집 자료의 본문/사진을 seed로 복제하지 않는다.

## 후속 배정

- Devin: 환경 완료 후 `tests/test_public_http.py`, `docs/public-http-tests.md`의
  읽기 전용 공개 HTTP 검증. 환경 재시작/코어/테마 수정 없이 RED를 root에 전달한다.
- Cursor: 합성 개체 seed에 이어 `scripts/fixtures/seed-media.php`로 이미 구현한
  Media API를 연결한다. ImageProcessor/S3/gateway/디자인은 root 소유다.
- root: 파일 검증·S3 서명/adapter·처리 lease·갤러리 transaction·이미지 공개/철회와
  관리자 디자인/UI, 각 결과 검수·Git·Plane.
