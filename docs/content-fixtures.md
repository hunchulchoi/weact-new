# 합성 소식(content) fixture seed · WK158999-4 / #12

작성 2026-10-09. Cursor pane 소유만:
`scripts/fixtures/seed-contents.php`, `tests/test_content_fixtures.py`,
`tests/php/content-fixtures.php`, `docs/content-fixtures.md`.

`fixtures/contents.json`은 **root 작성·읽기 전용**. 이 pane에서 수정하지 않음.
core/API/theme/animals seed 수정 금지. commit은 root.
**운영 stage DB write는 이 pane에서 실행하지 않음** (root가 최종 self-test+stage 별도).

## 입력 (root)

`fixtures/contents.json` · `fixture_origin=synthetic` · **3건** 고정 UUID:

| public_id | kind | slug | relation |
|---|---|---|---|
| `fe3d4c23-18bf-5f20-8069-2d097fd0a031` | story | `synthetic-news-new-home` | `adoption_review` → animal `5f662280-656e-56a5-9b5b-2dae498e8a05` (`synthetic-animal-044`) |
| `49cca613-fccb-5de9-8ddc-f568cec8aeee` | notice | `synthetic-news-volunteer` | — |
| `cb260134-e43c-56b1-8765-d8476464eb36` | report | `synthetic-news-care` | — |

body/title/summary는 HTML 태그 없는 합성 문구. author seed 시
`author_ref=synthetic-content-seed`, `publication_status=published`.

## Stage gate (모두 필요)

| 조건 | 값 |
|---|---|
| `WP_ENVIRONMENT_TYPE` / `wp_get_environment_type()` | `staging` |
| `$wpdb->prefix` | `weactnew_` |
| `WEACT_DATA_SCOPE` | `weact-new` |
| `WEACT_STAGE_SEED_ALLOW` | `1` |
| `WEACT_DEMO` | `"0"` 아님 |

## Seed 동작 (`seed-contents.php`)

1. gate 통과 후에만 진행.
2. `contents.json` 검증 (고정 3 UUID 유지):
   - enum kind/relation · UUID · synthetic slug · **HTML 금지**
   - `summary` TEXT: `strlen` **bytes ≤ 65535**
   - `source_published_at`: UTC `DateTimeImmutable::createFromFormat('Y-m-d H:i:s')`
     exact round-trip (잘못된 달력일 거부)
   - relation animal UUID → `fixtures/animals.json`에서 slug+name 로드 후
     synthetic 소유(`synthetic-animal-NNN` + `합성-` prefix) 확인
3. `START TRANSACTION`.
4. 행별:
   - 동일 `public_id`+`slug`+`author_ref=synthetic-content-seed` → **skip**
   - 다른 소유/슬러그 충돌 → 예외 → **ROLLBACK 전체**
   - 없으면 insert published
5. relation: DB animal의 slug+name이 animals.json 기대값과 **strict 일치**.
   animal 필드/상태 **미수정**. `animal_content` idempotent.
6. live adapter: SELECT/`get_var` 후 `$wpdb->last_error`면 generic
   `Database operation failed` (null을 없음으로 해석 금지).
7. `COMMIT`. 새 schema 불필요.

## 단위 검증 (pane 실행 · DB write 없음)

```sh
.venv/bin/python -m unittest tests.test_content_fixtures -v

docker run --rm -v "$PWD:/workspace:ro" -w /workspace -e WEACT_ROOT=/workspace \
  wordpress@sha256:b99fac444f68b8d41b23c6496c7c036082d86a2f6a2b669217d0987a06ef775f \
  php /workspace/tests/php/content-fixtures.php

docker run --rm -v "$PWD:/workspace:ro" -w /workspace -e WEACT_ROOT=/workspace \
  wordpress@sha256:b99fac444f68b8d41b23c6496c7c036082d86a2f6a2b669217d0987a06ef775f \
  php /workspace/scripts/fixtures/seed-contents.php --self-test
```

## 결과 (2026-10-09 pane)

| 단계 | 결과 |
|---|---|
| unittest | **4/4 OK** (0.836s) |
| content-fixtures.php | JSON + animals.json slug/name + UTC date |
| seed-contents --self-test | `REJECT_INVALID_DATE` · `REJECT_OVERSIZE_SUMMARY` · `REJECT_WRONG_ANIMAL_NAME` · `REJECT_DB_ANIMAL_NAME` · `DB_ANIMAL_NAME_ROLLBACK` + 기존 gate/skip/relation → `SELFTEST_PASSED` |
| stage eval-file write | **미실행** (root 담당) |

## root stage 실행 (참고 · 이 pane 금지)

```sh
docker compose --env-file .env --env-file .env.runtime run --rm --no-deps \
  -e WEACT_STAGE_SEED_ALLOW=1 -T wpcli \
  eval-file /workspace/scripts/fixtures/seed-contents.php
```

기대: 1차 `created=3 relations=1` · rerun `skipped=3 relations=0`.

## root stage 결과 (CP18)

- 검토 보강 후 단위4 GREEN(0.654s).
- 실제 stage 실행 `created=3, skipped=0, relations=1`.
- 실제 stage 재실행 `created=0, skipped=3, relations=0`.
- 공개 news/content/후기 연결9화면200·overflow0. 전체133 회귀 GREEN,
  기존155 합성 animal의 네 탭 분리·전체 건수 검사가 함께 통과했다.
