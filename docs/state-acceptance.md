# 상태·이력·관리자 메뉴 수용 테스트 · WK158999-7 / #8

작성 2026-10-09. Cursor pane 소유만:
`tests/test_state_acceptance.py`, `tests/php/state-acceptance.php`,
`docs/state-acceptance.md`.

core / design / permission / `admin.js` 변경 금지. commit은 root.
로컬 DB·MinIO 금지. 비밀(`.env` 값·비밀번호) stdout 금지.
run-scoped 합성 UUID·user만 생성하고 `finally`에서 events→animal→user FK 정리.
기존 fixture 155 미수정.

## Plane 검수 기준 매핑

### #7 `[P0][M02-03] 보호·입양·공개 상태 변경과 변경일·기록`

| 기준 | 자동화 |
|---|---|
| 상태 변경 시각 서버·같은 상태 저장 정책 | adopt noop + REST/history reason |
| 사망/숨김 → 목록·직접 URL·검색 제외 | public list/detail 404·q 격리 |
| 권한 없는 상태 변경 차단 | operator death 422/403 + 상태 불변 |
| 주요 변경 이벤트 | death reason으로 **3축** events; history REST |

추가 REST 계약(사용자 요청): adopted→`application_status=closed`, stale **409**,
이력 reason, 죽은 개체 일반 운영자 manage/preview/history **404**.

### #8 `[P0][M02-04] 운영자 시나리오·간소화 메뉴·사용성 검증`

| 기준 | 자동화 범위 |
|---|---|
| 콘솔 없이 대표 흐름 | **부분**: 메뉴 등록·capability·markup (`#weact-admin`, history) |
| 연습 후 시간·오류 측정 | **비자동화** (실 사용자/시연 — root·운영 관찰) |
| 개발자 대리 vs 실 운영자 구분 | 본 스위트=대리 자동화. 실 운영자 피드백은 별도 |

메뉴 관찰(2026-10-09):

```
STATE_MENU_OBS slug=weact-animals title=WEACT 개체
path=/wp-admin/admin.php?page=weact-animals
```

범위 확장 후보(관찰만, 미구현): 도움말 문구·일괄 오류 UI·전체 수작업 스크립트
녹화. core 변경 없이 추가 관찰 가능하면 후속.

## Gate

| 조건 | 값 |
|---|---|
| `wp_get_environment_type()` | `staging` |
| `$wpdb->prefix` | `weactnew_` |
| `WEACT_STAGE_TEST_ALLOW` | `1` |

## 실행

```sh
WEACT_STAGE_TEST_ALLOW=1 .venv/bin/python -m unittest tests.test_state_acceptance -v

docker compose --env-file .env --env-file .env.runtime run --rm --no-deps \
  -v "$PWD:/workspace:ro" -e WEACT_STAGE_TEST_ALLOW=1 -T wpcli \
  eval-file /workspace/tests/php/state-acceptance.php
```

## 결과 (2026-10-09)

| 단계 | 결과 |
|---|---|
| unittest | **2/2 OK** |
| WP | **`46 state acceptance assertions passed`** |
| 결함(core) | **없음** — root 수정 요청 불필요 |

커버 요약:

- operator adopt → application `closed` + history 2축(reason)
- operator death 거절 · admin death → hidden+closed · events=3(reason)
- op deceased manage/preview/history 404 · list 제외
- public draft/hidden/dead 404 · q 누출0 · adopted tab/detail 200
- stale version **409** · empty reason 422
- menu `weact-animals` / operator render / subscriber cap 거부

## 제약

- Git/Plane 상태 갱신 금지(이 pane).
- 로그인 비밀 규칙: runtime 값 echo 없음(본 PHP 스위트는 WP 내부 user 생성만).
- 발견 결함 시 core 수정하지 말고 root 보고.
