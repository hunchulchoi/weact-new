# 상세·필터·모바일 브라우저 테스트 (WK158999-10/11/12)

작성 2026-10-09 · 담당 Devin c344. `tests/test_public_detail_browser.py` —
Playwright(sync) + 시스템 Chrome headless. stage 대상 읽기 전용 공개 GET만,
모든 브라우저 컨텍스트에 localhost 외 요청 차단 라우트 적용. 비밀 출력 없음.
honorary 탭 의미는 assert하지 않는다(root 구현 중).

## 실행

```sh
.venv/bin/python -m unittest discover -s tests -p 'test_public_detail_browser.py' -v
```

## 결과

### 2026-10-09 보강 후: `Ran 20 tests — OK (skipped=1)` (36.713s)

추가 검증(root #10 debounce/reset + 뷰포트 매트릭스):

- `test_q_input_debounce_fires_single_request`: q 입력(문자당 80ms) 후
  350ms debounce로 API 요청 정확히 1건, 최신 q와 URL 동기화.
- `test_submit_cancels_pending_debounce`: debounce 대기 중 submit →
  이후 700ms까지 요청 1건만(pending timer 취소, 중복 0).
- `test_reset_clears_filters_keeps_tab`: `#filter-reset`이 7개 필터 값과
  URL 키를 모두 비우고 현재 탭(`adopted`)은 유지, API 요청 `offset=0`·
  필터 파라미터 없음.
- `test_viewports_no_overflow_and_screenshots`: 375/768/1440 ×
  홈/목록/상세 수평 overflow 0, `artifacts/public-{home,adopt,detail}-{w}.png`
  9장 기록.
- `test_skip_link_keyboard_flow`: 첫 Tab이 `.skip` 링크에 포커스,
  Enter로 `#main` 이동.

### 2026-10-09 최초 GREEN: `Ran 15 tests — OK (skipped=1)` (23.493s)

root의 canonical/OG/반응형 상세 이미지 구현 완료로 expected RED 3건이
GREEN으로 전환됐다. 단 상세 미디어 테스트는 "960+1600 동시 존재" 대신
**API 계약 대조**로 변경했다 — 합성 32px 원본은 확대 금지라
`detail_960`/`detail_1600` 모두 32px이고, API의 `detail_srcset`은 실제
width로 dedup되어 `…detail_960.webp 32w` 한 엔트리만 낸다.
현재 테스트는 `src == detail_url`, `srcset == detail_srcset`,
`width/height == detail_width/height`, width descriptor 중복 0을 검증한다.
큰 원본(960/1600 실제 별도 variant)의 순수 테스트는 root 소유로 이관.

### 이전 기록 (2026-10-09): `FAILED (failures=3, skipped=1)`

### GREEN (11)

- 카드 클릭 → `?animal=<uuid>` 상세 이동, h1이 카드 이름과 일치
- 대표 이미지: `.detail-image img`가 `/weact/v1/media/` 게이트웨이 `.webp`,
  실제 GET 200 + `Content-Type: image/webp`
- unknown 값: `sex=unknown`/`weight_kg=null` 개체 상세에서 "정보 확인 중" 표기
- 입양 완료/신청 불가 개체 상세에 `#apply-adoption` 링크 없음(공유 버튼은 유지)
- `#share-animal`은 `<button>` + 접근 이름 + 클릭 시 `role=status` 영역 갱신
- 필터 조합(q+species+sex+min/max_age+min/max_weight) submit → URL·결과 반영
- 빈 결과("없어요")→필터 초기화 후 목록 복구
- API 실패 시 오류 메시지+"다시 불러오기" 버튼 → 클릭 후 정상 복구
- 모바일(390, is_mobile): 홈·입양 뷰 수평 overflow 0, 메뉴 토글
  `aria-expanded`+`is-open` 동작, Tab 키 포커스 이동

### expected RED → GREEN (3) — root가 해소

- `test_detail_canonical_link`: `link[rel=canonical]`에 `?animal=<public_id>` — ok
- `test_detail_og_url_and_image`: `og:url`/`og:image`(절대 webp) — ok
- `test_detail_media_variants_srcset_and_size`: API 계약 대조로 전환 후 ok

### 이전 test-side ERROR 조정 (보고용)

- gallery/unknown 테스트의 `AttributeError`는 내 테스트의 dict 인덱싱
  버그(`items` 전체가 아닌 `items["items"]`를 순회해야 함)였으며 앱 결함이
  아니다 — 수정 후 ok. 추가로 나이/체중 입력은 `<details>` 안에 있어
  summary를 먼저 여는 조정을 했다.

### skip (1)

- `test_detail_gallery_images_webp_and_lazy`: 현재 seed 개체의 gallery가
  모두 1장이라 skip. 다중 사진 개체의 상세 갤러리 검증은 root의 관리자
  공개 10사진 Chrome 시나리오에서 통과했으므로 이 suite는 조건 유지 skip만
  둔다(단정적 seed 상태 언급 없음).

## 제약·메모

- 상세는 서버 렌더이므로 DOM/네트워크는 읽기만 수행한다.
- 연령/체중 입력은 `<details>` 안에 있어 테스트가 summary를 먼저 연다.
- site.js·테마 PHP·환경 파일 변경 없음 — RED 항목은 root에 보고한다.
