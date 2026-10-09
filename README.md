# WEACT 신규 사이트

WordPress 관리 화면과 개체·상태·사진을 관리하는 독립 도메인 플러그인을 개발하고 있다.
크림/녹색 테마 시안, 공개 목록·상세 API, 비공개 이미지 저장·WebP 변환을 구현했다.
관리자 UI와 이전·캐시·부하 검증은 진행 중이다.

## Next.js CMS 전환

Plane M10 / WK158999-50–65에 따라 `feat/next-cms` 브랜치에서 Next.js 커스텀 CMS로 전환 중이다.
[CMS 실행·검증 방법](apps/cms/README.md), [전환 설계](docs/next-cms/architecture.md),
[Stage 원천 조사](docs/next-cms/inventory.md)를 참고한다.
현재 한국어 목록과 블로그 편집기의 합성 예시 화면을 구현했다. 실제 계정·저장·사진 연결은 후속 작업이며
기존 운영 서비스는 WordPress를 정본으로 유지한다.

## 실행 환경

DB와 MinIO는 **stage.devfor.link**의 기존 프로젝트 자원을 사용한다.
현재 제공된 DB는 MariaDB 11.4이다. 로컬 compose에는 앱용 WordPress/nginx/WP-CLI만 있다.
DB prefix는 `weactnew_`, S3 객체 경로는 `weact-new/`이다.

```sh
bash scripts/dev/up.sh
# http://localhost:18080
```

기존 `.env`가 stage 접속 정보를 제공한다. 설치용 관리자 자격증명과 포트는
Git에서 제외된 `.env.runtime`에 생성된다. [환경 문서](docs/development-environment.md).

## TDD 검증

```sh
python3 -m venv .venv
.venv/bin/pip install -r requirements-test.txt
.venv/bin/python -m unittest discover -s tests -p test_domain.py -v
.venv/bin/python -m unittest discover -s tests -p test_collection.py -v
.venv/bin/python -m unittest discover -s tests -p test_environment.py -v
WEACT_STAGE_TEST_ALLOW=1 .venv/bin/python -m unittest discover -s tests -p test_schema.py -v
WEACT_STAGE_TEST_ALLOW=1 .venv/bin/python -m unittest discover -s tests -p test_integration.py -v
```

스키마 테스트는 stage의 무작위 `weactnew_test_*` 테이블만 생성·검증·정리한다.
통합 테스트는 전용 namespace에서 합성 행·객체를 만들고 자신이 만든 자료만 정리한다.
기존 자료 삭제, DB/MinIO 재시작, 버킷 정책 변경은 수행하지 않는다.

## 설계와 자료

- [DB 설계·상태 정책](docs/database-design.md), [DDL](db/schema.sql)
- [업로드 설계](docs/upload-design.md), [사진 구현](docs/media-implementation.md)
- [도메인 구현](docs/domain-implementation.md), [체크포인트](docs/checkpoints.md)
- [agy 수집 지침](docs/agy-collection-task.md), [수집 계약](contracts/collection.schema.json)
- [합성 시험 이관 dry-run](docs/migration-dry-run.md), [이관 실행·복구 설계](docs/migration-trial-design.md)

이관 dry-run은 관리자 CLI 전용이며 현재 DB 충돌을 읽기만 한다.
합성25행 입력을 검사하고 기존 개체는 덮어쓰지 않는다. apply/retry/rollback은 후속 작업이다.

```sh
.venv/bin/python scripts/validate_collection.py collection/records.jsonl
```

실제 사이트 조사 자료는 합성 fixture와 구분한다. 수집 사진은 권리 확인 전 서비스에
반영하지 않는다. 테마의 대표 사진은 생성한 합성 이미지다. 실제 고객 납품·운영 이전
완료를 의미하지 않는다.
