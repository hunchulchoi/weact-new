# 공개 image-proxy 캐시 HTTP 수용 테스트 · WK158999-15

작성 2026-10-09. Cursor pane 소유 **NEW 2파일만**:
`tests/test_image_cache_http.py`, `docs/image-cache-http-tests.md`.

금지: 기존 cache/gallery helper·core·theme·서비스·commit·Plane·다른 tests 수정.
fixture는 기존 `tests/php/html-cache-gallery.php`를 **재사용만**
(`setup` / `adopt` / `revoke` / `cleanup`). runner는
`importlib.import_module("tests.test_html_cache_gallery")` —
TestCase 직접 subclass 금지(unittest 중복 수집).

## CDN이 아님 · private WordPress file-proxy

이 수용은 **실제 CDN hit가 아니다**. WordPress REST
`Media::serve`가 S3 derivative를 읽어 응답하는 **private file-proxy**.

| 구분 | 의미 |
|---|---|
| `X-Weact-Media-Cache` | 앱 내부 private `ImageCache`(filesystem, TTL≤60s) 상태 |
| **HIT** | 같은 요청이 **proxy 내부 byte cache**에서 동일 WebP bytes 재사용 |
| **MISS** | storage에서 읽어 cache 기록(또는 첫 조회) |
| **BYPASS / FALLBACK** | Cookie·Auth·nonce 등 또는 실패 시 cache 경로 회피 |
| 외부 `Cache-Control: no-store` | 브라우저/중간 CDN에 맡기지 않음 — 헤더 HIT≠CDN HIT |

poison 예방: variant sha(DB 메타) + content hash + scope key + body
`RIFF`/`WEBP` + `hash(bytes)` 일치. **ETag = sha256(body)**.

## URL 형태 (root #15 설계)

새 gallery 공개 URL (digest segment):

```
/weact/v1/media/animal/{owner}/{revision}/{asset}/v{asset_version}/{sha25664}/{variant}.webp
```

- `sha25664` = 해당 variant의 **현재 DB 메타데이터** 출처 digest
- **legacy optional no-digest** URI (`.../v{asset_version}/{variant}.webp`)는 계속 호환
- digest 있는 URL에서 **mismatch → 404 before cache** (HIT/poison 금지)

공개 URL은 **현재 gallery JSON / detail OG**에서만 조회 — 테스트가 URL을
조립하지 않음(기존 discovery 형태 유지). digest가 JSON에 있으면 그대로 사용.

## root 구현 계약(테스트 기대)

`Media::serve`: public/권리/association/revision/asset-version(/digest) 검사 뒤
private `ImageCache` TTL≤60초.

| 항목 | 기대 |
|---|---|
| 헤더 | `X-Weact-Media-Cache: MISS\|HIT\|BYPASS\|FALLBACK` |
| ETag | `sha256(body)` (따옴표 허용) |
| Cache-Control | 외부 `no-store` 유지 |
| body | 실제 WebP (`RIFF…WEBP`) |
| Cookie / Authorization | **BYPASS** (200) |
| random `_wpnonce` | WP가 403 가능 — **HIT 금지** + 가능 시 no-store; 200이면 BYPASS |
| 유효 nonce+세션 (`WP_ADMIN_*`) | public media **200 BYPASS** (값 echo 금지) |
| warm/cold | 동일 bytes; stdout JSON: `variant`/`status`/`len`/`sha256`만 |
| digest mismatch | **404 before cache** (WebP body 없음, HIT 금지) |
| 권리 취소 (`revoke`) | public URL → **404** |
| 입양 (`adopt` → revision) | stale revision URL → **404** |
| 로그인 private preview | `WP_ADMIN_*`; public Media-Cache **HIT 금지** |
| 브라우저 | local-only; `currentSrc` digest64+whitelist variant; srcset candidate/`Nw` 일치; print viewport/variant/srcset_w/naturalWidth만 |
| cleanup | helper — run UUID 본인 1photo/4variants만 |

요청: **127.0.0.1**만 (`Host: localhost:{WEBPORT}`).

## Plane #15 검수 매핑

| 기준 | 테스트 |
|---|---|
| MISS→HIT + 동일 bytes (proxy HIT) | `test_public_webp_miss_then_hit_same_bytes` |
| Cookie/Auth/nonce 분리 | `test_cookie_authorization_nonce_bypass` |
| digest mismatch 404 | `test_digest_mismatch_404_before_cache` |
| 권리 취소 | `test_revoke_rights_makes_public_url_404` |
| revision stale | `test_adopt_revision_stale_url_404` |
| private preview nocache | `test_private_preview_not_public_media_cache_hit` (`WP_ADMIN_*`) |
| srcset 실선택 | `test_browser_srcset_current_src_at_375_and_1440` |

## 초기 RED 준비 시점의 보고

1. **helper `hide` mode 없음** — publication 숨김 404 HTTP는 root mode 추가 필요.
   현재 `adopt`+`revoke`로 판정. pane helper 수정 안 함.
2. 연결 전 Media/bootstrap/header 부재 → RED를 확인했다. CP21에서 연결한 뒤
   HTTP8 GREEN으로 검증했다. 숨김 상태의 마지막 DB gate는 root stage race 검수로 보완한다.

## 실행 (root 허가 후)

```sh
WEACT_STAGE_TEST_ALLOW=1 .venv/bin/python -m unittest tests.test_image_cache_http -v
```

## 결과

### Fixture 실측 (gallery helper → synthetic-001.png)

| 항목 | 값 |
|---|---|
| source PNG | `fixtures/images/synthetic-001.png` **32×32** RGB |
| manifest / decode physical WebP | **32×32px**, encoded710 bytes, digest64 |
| 한계 | 32px 소스 → **320/640/960/1600 실폭·대형 resize 증명 불가**(이 suite). 성능 주장 없음. |

브라우저 실측 stdout (URL 없음):

```json
{"viewport":375,"variant":"detail_960","srcset_w":32,"naturalWidth":345}
{"viewport":1440,"variant":"detail_960","srcset_w":32,"naturalWidth":792}
```

- `srcset_w=32` = declared candidate width(DB/meta) = physical encode 폭.
- `naturalWidth` 345/792 = WHATWG `HTMLImageElement.naturalWidth` —
  **density-corrected CSS pixels** (레이아웃), **encoded WebP 픽셀 차원 아님**.
  physical manifest/decode bytes 32×32와 별개.
- browser 테스트: local-only · digest64 · whitelist · srcset candidate 일치 + decode smoke.

**실폭 320/640/960/1600 + digest 교체/old404** 는 root 소유 stage
(생성 **1800×1200**, 20 assertions GREEN) — 이 pane HTTP suite 범위 밖.

### 2026-10-09 — stage GREEN (CP21 + browser 보강)

`WEACT_STAGE_TEST_ALLOW=1 .venv/bin/python -m unittest tests.test_image_cache_http -v`
→ **`Ran 8 tests in 33.862s — OK`** (freeze)
로그: `artifacts/image-cache-http-green.txt`

| 케이스 | 결과 |
|---|---|
| gallery helper exists | OK |
| MISS→HIT same bytes | OK |
| Cookie/Auth/nonce BYPASS | OK |
| digest mismatch 404 | OK |
| revoke / adopt stale 404 | OK |
| private preview no public HIT | OK |
| browser local-only + digest/srcset | OK |

테스트측: Host override 제거; preview digest strip; browser external abort +
digest64/whitelist/srcset candidate 계약. assertion 약화 없음. core 실패 없음.
restart/commit 없음. **동결** — full regression 대기.

### 2026-10-09 — stage RED (CP20 이후, CP21 전)

`Ran 8 · 36.880s · FAIL3/ERROR1` — `X-Weact-Media-Cache` 부재 + digest 미연결.
증거: `artifacts/image-cache-http-red.txt`.
