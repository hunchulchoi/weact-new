# 공개 HTTP 회귀 테스트 (WK158999-27 공개 부분)

작성 2026-10-08 · 담당 Devin c344. `tests/test_public_http.py` — stdlib
`http.client`만 사용하는 읽기 전용 테스트. 로컬 compose nginx 포트는
`docker compose --env-file .env.local port nginx 80`으로 알아낸다
(없으면 `.env.local`의 `WEACT_HTTP_PORT` fallback, 둘 다 없으면 skip).
환경 재기동·쓰기·외부 요청 없음. 유일한 비-GET은 익명 거절 검증용 POST이다.

## 실행

```sh
.venv/bin/python -m unittest discover -s tests -p 'test_public_http.py' -v
```

## 계약과 현재 결과 (2026-10-08, 합성 seed 미완료 상태)

| 테스트 | 기대 | 결과 |
|---|---|---|
| home 200 + text/html | 200 | ok |
| `lang="ko"`, skip link, `<h1>` | 존재 | ok |
| hero `.webp` 참조 → 실제 200 + `image/webp` | 200/MIME | ok |
| `/?view=adopt` 필터 species/sex/min_age/max_age/min_weight/max_weight/q | 존재 | ok |
| adopt 선택 tab 정확히 1개 (`aria-pressed="true"`) | 1개 | ok |
| REST list `items`/`total`, `limit=2`→≤2, `limit=100`→≤24 캡 | shape | ok |
| 임의 UUID GET `/weact/v1/animals/{uuid}` | 404 | ok |
| list+detail 공개 응답에 `original_key`·`actor`·`actor_ref`·`internal_version`·`version`·`staging_key`·`upload_session`·`media_jobs` 키 없음 | 없음 | ok |
| 익명 POST `/weact/v1/manage/animals` | 401 | ok |
| `min_age=abc`, `min_age=99&max_age=1` | 422 | ok |
| `/?view=<없는 뷰>` | **404** | RED → **ok** |
| `/`, `/?view=adopt`, REST list에 `Cache-Control: no-store` | no-store | RED → **ok** |

## RED → GREEN 기록

- Red (2026-10-08): 최초 실행 `Ran 12 tests ... FAILED (failures=2)`.
  1. missing view: 테마 라우터가 알 수 없는 `?view=`에 200을 반환 → 404 필요.
  2. no-store: 공개 HTML/REST 응답에 `Cache-Control` 헤더 부재.
  두 실패 모두 코어/테마 구현 미완료에 따른 기대 실패이며 테스트 오류가 아니었다.
- Codex가 missing view 404와 no-store 헤더를 코어에서 수정하고
  fixture 155개 seed를 생성했다.
- Green (2026-10-08, 재실행 확인): `Ran 12 tests in 0.567s — OK` (12/12).
- #27 전체 완료는 관리자/갤러리/캐시 전환 검수 후 별도 판단이다.

## 제약

- 합성 seed 완료 전이므로 정확한 count 총량 assertion은 두지 않는다
  (`limit` 상한·shape만 검증).
- REST 경로는 `?rest_route=` 형태로 호출해 permalink 설정과 무관하게 동작한다.
- 포트는 동적 발견이며 비밀 값은 출력하지 않는다.
