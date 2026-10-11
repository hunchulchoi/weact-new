# WEACT 신규 사이트

Next.js로 CMS를 이전하고 있다. 최종 구조에서는 Next.js가 관리자와 공개 콘텐츠를 제공하고,
승인된 Stage PostgreSQL과 MinIO를 사용한다. WordPress 전체 기능을 복제하지 않고 필요한 CMS 기능만 구현한다.

## 전환 상태

전환 결정과 작업 순서는 [Next.js 단독 CMS ADR](docs/adr/002-next-only-cms.md)에 기록했다.
[CMS 실행·검증 방법](apps/cms/README.md), [전환 설계](docs/next-cms/architecture.md),
[Stage 원천 조사](docs/next-cms/inventory.md)도 참고한다.

현재 Next 앱은 아직 독립 운영 상태가 아니다. Stage Next overlay는 일부 경로만 Next로 라우팅하며,
나머지 페이지와 Next의 로그인·콘텐츠·미디어 경로는 WordPress/PHP에 의존한다.
Stage PostgreSQL에는 CMS 전용 DB가 확인되지 않아 Next 저장소 연결과 데이터 이관은 완료되지 않았다.
로컬 compose 역시 기존 PHP/WordPress 개발 스택이다.

## 실행 환경

기존 사이트는 **stage.devfor.link**의 MariaDB 11.4와 MinIO를 사용한다. 이 자원은 현재 Next 전용 저장소가 아니다.
PostgreSQL CMS 데이터베이스는 아직 확인되지 않았으며 Stage에 생성하거나 변경하지 않았다.
로컬 compose에는 기존 WordPress/nginx/WP-CLI만 있다. DB prefix는 `weactnew_`, S3 객체 경로는 `weact-new/`이다.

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
