# 공개 필터 경계·누출 테스트 · WK158999-10

작성 2026-10-09. Cursor pane 소유 파일만:
`tests/php/filter-integration.php`, `tests/test_filters.py`,
`docs/filter-tests.md`.

core / Repository / REST / theme / fixture / Git / Plane 변경 없음.
로컬 DB·MinIO·S3 금지. 비밀(argv/env/.env) 출력 금지.
run-scoped 합성 UUID 8마리 + operator/admin user만 생성하고 `finally`에서만 정리.
기존 fixture 155 상태 **미수정**. 격리 키: unique `q=filt-{12hex}`.

## Gate

| 조건 | 값 |
|---|---|
| `wp_get_environment_type()` | `staging` |
| `$wpdb->prefix` | `weactnew_` |
| `WEACT_STAGE_TEST_ALLOW` | `1` |
| `.env` + `.env.runtime` | compose env-file |

미충족 시 즉시 거부 / unittest skip.

## 실행

```sh
WEACT_STAGE_TEST_ALLOW=1 .venv/bin/python -m unittest tests.test_filters -v

docker compose --env-file .env --env-file .env.runtime run --rm --no-deps \
  -v "$PWD:/workspace:ro" -e WEACT_STAGE_TEST_ALLOW=1 -T wpcli \
  eval-file /workspace/tests/php/filter-integration.php
```

## 합성 카드 (본인 UUID만)

| key | 공개 기대 | 특징 |
|---|---|---|
| birth | available | dog/male, birth≈36mo, weight=5.0 |
| obs | available | cat/female, observed age=18, weight=12.25 |
| unk | available | rabbit/male, age/weight unknown |
| hof | honorary only | `is_hall_of_fame=true` |
| draft | 없음 | draft 누출 금지 |
| hidden | 없음 | hidden 누출 금지 |
| dead | 없음 | deceased→hidden 누출 금지 |
| prep | preparing | available+under_review (available 탭 제외) |

## 검사 항목

- tab isolation: available 3 / honorary 1 / preparing⊃prep
- public leak: draft·hidden·dead·hof∉available
- species/sex 단건 UUID
- inclusive `min_age=max_age` (birth SQL age / observed 18)
- inclusive weight 5 / range 5–12.25; unknown age·weight 배제
- 다중조건(q+species+sex+age+weight) → birth UUID 1건
- empty/no-match → total 0
- REST 422: bad tab, min>max, NaN/abc/음수, 배열 q·species·sex, 잘못된 species/sex
- 공개 JSON에 `original_key` / `actor_ref` / `version` / `staging_key` 미포함

## Red / Green

| 단계 | 결과 |
|---|---|
| 최초 stage 실행 (2026-10-09) | unittest **2/2 OK** · WP **`61 filter assertions passed`** → **GREEN** |

기대는 root Repository 필터 검증 미완 시 RED였으나, stage 플러그인에 이미
`publicList` string/enum/numeric 가드가 있어 전 케이스 422·경계·누출 통과.

core 버그 재현 없음 → root 수정 요청 불필요.

## 제약

- fixture/`scripts/fixtures/` 추가 수정 금지(커밋 안정 유지).
- Git / Plane / 앱 재시작 / collection / 로컬 DB·S3 금지.
- 실패 시 core 수정은 root. 이 pane은 재현·문서만.
