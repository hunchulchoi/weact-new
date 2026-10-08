# 권한 매트릭스 테스트 · WK158999-17

작성 2026-10-08. Cursor pane 소유 파일만:
`tests/php/permissions-integration.php`, `tests/test_permissions.py`,
`docs/permissions-tests.md`.

core / Media / schema / compose / theme / Git / Plane 변경 없음.
로컬 DB·MinIO 금지. 비밀(argv/env/.env) 출력 금지.
합성 UUID·본인 생성 user만 사용하고 `finally`에서만 정리.
root `admin_browser`와 UUID 충돌 없도록 run-scoped `perm-{12hex}` prefix 사용.

## Gate

| 조건 | 값 |
|---|---|
| `wp_get_environment_type()` | `staging` |
| `$wpdb->prefix` | `weactnew_` |
| `WEACT_STAGE_TEST_ALLOW` | `1` |

미충족 시 즉시 거부.

## 실행

```sh
WEACT_STAGE_TEST_ALLOW=1 .venv/bin/python -m unittest tests.test_permissions -v

docker compose --env-file .env --env-file .env.runtime run --rm --no-deps \
  -v "$PWD:/workspace:ro" -e WEACT_STAGE_TEST_ALLOW=1 -T wpcli \
  eval-file /workspace/tests/php/permissions-integration.php
```

## Red / Green

| 단계 | 결과 |
|---|---|
| RED | `missing tests/php/permissions-integration.php` |
| GREEN (2026-10-08) | unittest 2/2 OK · WP `64 permissions assertions passed` |

## 매트릭스 요약

역할: anonymous / subscriber / operator / admin  
개체: draft / published / hidden / deceased (admin 사망→자동 hidden)

| 행동 | anon/sub | operator | admin |
|---|---|---|---|
| public GET draft/hidden/deceased | 404 | 404 | 404 |
| public GET published | 200 | 200 | 200 |
| public list (`q=tag`) | published만 | published만 | published만 |
| manage GET/preview/history draft·published·hidden | 401/403 | 200 | 200 |
| manage GET/preview/history deceased | 401/403 | 404 | 200 |
| manage list | 401/403 | deceased 제외 | deceased 포함 |
| POST create/update | 401/403 | 허용(비사망) | 허용 |
| operator→deceased (repo/REST spoof) | — | 거절, 상태 불변 | 사망+hidden |

추가:
- body `role=admin` spoof로 운영자 사망 전환 불가.
- photo(가능 시): manage/preview/public 응답에 `original_key`·`/originals/` 미노출;
  draft/hidden 공개 media gateway 404; published gallery는 `/weact/v1/media/` gateway.

## 실패 시

core 정책/REST 로직 수정은 Codex(root). 이 pane은 재현 출력만 보고.
