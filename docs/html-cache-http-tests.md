# 공개 HTML 캐시 HTTP 수용 테스트 · WK158999-19

작성 2026-10-09. Cursor pane 소유만:
`tests/test_html_cache_http.py`, `tests/php/html-cache-integration.php`,
`docs/html-cache-http-tests.md`.

core / theme / 다른 tests / compose restart / Git / Plane 변경 금지.
commit은 root. 영속 fixture seed(155 등) **미수정**.
run-scoped 합성 animal만 setup/update/hide/cleanup.
비밀(`.env.runtime` 값) stdout 금지. 마커는 `WEACT_TEST_ANIMAL=<uuid>` 등만.

## Plane #19 검수 매핑

| 기준 | 테스트 |
|---|---|
| A 비공개가 B 익명에 전달되지 않음 | cookie/Authorization BYPASS 후 익명 HIT 격리; 로그인 manage private→anon theme 404 |
| 필터/언어/페이지·로그인 분리 | `q`/`page`/`per_page`/`lang` key별 MISS→HIT; Cookie BYPASS |
| 공개→숨김·수정 후 새 상태 | detail update MISS+new marker; hide 404·OG 없음 |
| TTL≤60s 후보·purge/fallback | **실시계 ~61s** 동일 query MISS→HIT→MISS; purge/FALLBACK unit은 root |

root 구현 계약(테스트 기대):
- 공개 theme 200 GET → 내부 filesystem HTML cache
- 응답 `X-Weact-HTML-Cache: HIT|MISS|BYPASS|FALLBACK`
- 외부 `Cache-Control` **no-store 유지** (모든 외부 응답)
- key = 허용 query + template hash + **fresh projection lookup** fingerprint
- 허용 query: `view,animal,content,tab,q,species,sex,min/max_age|weight,page,per_page,lang`
- unknown query / Cookie / Authorization / preview / REST → BYPASS
- PHP status **404 + missing** → **BYPASS** (HIT 금지)
- 목록 REST no-store (HTML HIT 아님)

정책 단위(`tests/test_html_cache_policy.py` / `html-cache-policy.php`)는 **root 소유**
(deterministic clock TTL·directory→file purge/write→FALLBACK·old key 재사용 없음).
이 pane은 HTTP acceptance 3파일만.

로그인 private HTTP는 `.env.runtime` `WP_ADMIN_*`로 cookie+nonce manage GET.
`WP_ADMIN_*` 없으면 skip → 역할 행렬은 `tests/test_permissions.py` +
`tests/php/permissions-integration.php`(op manage draft/hidden 200;
anon/subscriber public draft/hidden 404).

## 실행

```sh
WEACT_STAGE_TEST_ALLOW=1 .venv/bin/python -m unittest tests.test_html_cache_http -v
```

PHP 모드 (`WEACT_TEST_MODE`):
- `setup` — run-scoped operator + published animal + marker
- `update` — name/personality v2 (slug + name∈{v1,v2})
- `hide` — publication hidden
- `cleanup` — animal FK(link만; media_assets 미삭제) + 본인 operator 삭제
- `probe` — gate/tag 확인

setup 실패(marker 전): animal+operator best-effort cleanup.
marker 출력 후 cleanup은 HTTP tearDown 책임. DB 오류 generic.

## 결과

### 2026-10-09

배정 확인(Plane #19) 후 HTTP 스위트 작성·실행.
root cache 헤더가 stage에 이미 연결되어 **첫 실질 통과는 GREEN**.

`WEACT_STAGE_TEST_ALLOW=1 .venv/bin/python -m unittest tests.test_html_cache_http -v`  
→ **`Ran 11 tests in 79.929s — OK`** (TTL~61s + login private + helper 보강)

| 케이스 | 결과 |
|---|---|
| MISS→HIT + no-store | OK |
| Cookie/Authorization BYPASS 후 익명 HIT 격리 | OK |
| preview / unknown query BYPASS | OK |
| q / page / per_page / lang key 분리 | OK |
| REST list no-store | OK |
| detail update → MISS + new marker | OK |
| hide / private UUID → 404 BYPASS | OK |
| 동일 query MISS→HIT → sleep61 → MISS | OK |
| WP_ADMIN login manage private 200+no-store → anon theme 404 | OK |

helper 보강: media_assets loop 제거(공유asset 위험); run UUID exact36;
name v1/v2 열거; DB delete false검사 + residue0; operator
exact login/email/role만 `wp_delete_user`(optional leave 금지);
setup 실패 시 user+animal cleanup; marker 출력 후 teardown은 테스트 소유.

서비스 restart 없음.

## 제약

- 서비스 재시작 금지.
- persistent seed/animals.json 수정 금지.
- 로그인 비밀이 필요하면 runtime 선택 키 parse만 (값 echo 금지).
- Cookie bypass는 유효 세션 없이도 `Cookie` 헤더 존재로 BYPASS 기대.
