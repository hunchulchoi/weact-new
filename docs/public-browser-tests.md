# 공개 브라우저 테스트 (WK158999-9)

작성 2026-10-08 · 담당 Devin c344. `tests/test_public_browser.py` —
Playwright(sync, Python) + 시스템 Chrome(`channel="chrome"`, headless)으로
입양하기 뷰의 클라이언트 동작을 검증한다. stage DB/S3 대상 읽기 전용
공개 GET만 사용하며 비밀 값은 출력하지 않는다.

## 대상 구현

`wp-content/themes/weact/assets/site.js` (내 소유). 기존 lazy load/더보기/
stale 응답 차단(abort + sequence)은 유지하고 다음을 추가했다.

- URL 상태 동기화: adopt 뷰에서 탭 선택·필터 submit 시 `tab`과
  `q/species/sex/min_age/max_age/min_weight/max_weight`를
  `history.pushState`로 주소창에 반영(빈 필터는 파라미터 제거, `view` 보존).
- 복원: 최초 로드와 `popstate`에서 URL 파라미터를 읽어 필터 값과 선택 탭
  (`aria-pressed`)을 복원하고 첫 페이지를 다시 요청한다. 탭 재선택·필터
  재적용은 항상 초기 24건으로 리셋.
- 홈 뷰는 URL 상태를 건드리지 않는다(기존 4건 미리보기 유지).

## 실행

```sh
.venv/bin/python -m unittest discover -s tests -p 'test_public_browser.py' -v
```

포트는 `docker compose --env-file .env --env-file .env.runtime port nginx 80`로
발견한다. `/weact/v1/animals` 요청을 브라우저 네트워크 이벤트로 캡처해
URL·응답 파라미터를 교차 검증한다.

## Red → Green (2026-10-08)

- Red: 구현 전 실행 `Ran 8 tests — FAILED (failures=5, errors=1)`.
  초기 24 캡·더보기는 기존 구현으로 ok였고, URL 반영/복원/popstate/stale
  관련 6건이 실패했다.
- Green: `Ran 8 tests in 15.835s — OK` (8/8).
  - 초기 로드 ≤24 + API `limit=24`, 더보기 append + `offset=24`(버튼 숨김
    시 total 일치 확인), 필터 submit→URL+요청 동기화, 탭 클릭→URL 반영+
    목록 리셋, URL 파라미터→필드·탭·요청 복원, reload 복원, popstate 복원,
    stale 응답이 최신 요청 결과를 덮지 않음(렌더된 total = 마지막 요청의 total).

## 검수 보강 (2026-10-09, #9 잔여 항목)

추가 5건을 포함해 `Ran 13 tests — OK` (연속 2회: 25.810s / 28.408s).

- `test_only_selected_tab_is_fetched`: 초기 로드/탭 전환 모두 선택 탭의
  `/weact/v1/animals` 요청이 정확히 1건만 발생.
- `test_inactive_tab_media_never_requested`: 초기 로드 시 image 리소스 요청이
  모두 렌더된 카드의 `src`/`currentSrc`/`srcset`에 속함을 증명 — 비활성 탭
  전용 미디어는 네트워크 요청 0. 카드 이미지는 `loading="lazy"` 유지.
- `test_pagination_uuids_disjoint_and_total_matches`: 더보기를 끝까지 눌러
  page1/page2+의 `public_id` 중복 0, 수집 UUID 수 = 선택 탭 `total` =
  렌더 카드 수.
- `test_delayed_first_response_does_not_overwrite_latest`: `page.route`로
  다음 API 응답을 의도적으로 0.9초 지연시키고 preparing→adopted를 연속 전환.
  늦게 도착한 첫 응답이 최신 adopted 상태를 덮지 않음(URL/aria-pressed/
  렌더 total 모두 최신 요청 기준).
- `test_capture_public_artifacts`: `artifacts/public-adopt.har`
  (로컬 공개 트래픽만), `public-adopt-desktop.png`(1440),
  `public-adopt-mobile-390.png`(390, is_mobile)를 기록한다.
- 모든 컨텍스트에 localhost 외 요청을 차단하는 라우트를 둔다 — CDN 폰트 등
  외부 요청이 HAR/스크린샷에 섞이지 않는다.
- flake 수정: 응답 payload 캡처가 abort와 경합해 빈 리스트가 되는 경우가
  있어 최신 요청의 기대 total은 `ctx.request.get`(읽기 전용 재요청)으로
  대조한다.

## 제약

- 합성 seed가 Cursor 진행 중이므로 정확한 총량·카드 내용 assertion은 없다
  (건수 상한·증가 방향·total 일관성만).
- 익명 공개 GET만 발생시키며 stage 데이터를 변경하지 않는다.
- theme PHP/CSS 변경은 필요 시 Codex에 요청한다(이번 변경은 site.js만으로
  충족).
- 나머지 환경 파일(compose/docker/test_environment.py)은 이번 작업에서
  변경하지 않았다.
