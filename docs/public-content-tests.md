# 공개 콘텐츠 테스트 (WK158999-11 후기 / #12 홈 최신 소식)

작성 2026-10-09 · 담당 Devin c344. 소유:
`tests/test_public_contents.py`, `tests/php/public-contents-integration.php`,
본 문서. `Weact\Contents` + `contents`/`animal_content` 테이블 계약 검증.
stage 대상 `WEACT_STAGE_TEST_ALLOW=1` + `weactnew_` + run-uuid 합성 row,
FK 순서 정리(animal_content → contents → animals). 외부 요청은 전부 abort.

## 실행

```sh
WEACT_STAGE_TEST_ALLOW=1 .venv/bin/python -m unittest discover -s tests -p 'test_public_contents.py' -v
```

PHP 모드: `full`(기본) / `setup`(fixture 생성+publish, uuid 출력,
성공 시에만 cleanup 유예 — 실패는 finally cleanup) / `hide`(run 소유
slug 검증 후 hidden 전환) / `cleanup`(slug prefix로 삭제 후
잔여 row 0 검증, 미달 시 실패).

## 계약

- `Contents::publicList(int 1..6)` → `{items}` — `story`/`notice`/`report`만,
  `COALESCE(source_published_at, created_at)` 내림차순, 미래 날짜·draft·
  hidden·삭제·page/faq 제외. 범위 밖 limit은 `DomainException`(클래스) /
  422(REST) — 조용한 cap 없음.
- `publicGet(uuid)` → projection 또는 null(draft/hidden/없음).
- `related(animal)` → 공개 story 최대 6 + `relation`; 인자 상태와
  **현재 DB 상태**를 둘 다 재확인(stale 공개 배열 + hidden DB → []).
- projection 키는 정확히 `public_id/kind/title/summary/body_text/
  published_at` — DB id/author_ref/body_html 원문/version 불포함,
  `body_text`는 script/style 제거된 plain text.
- REST: `GET /weact/v1/contents?limit=3` → 200 items, `/contents/{uuid}` →
  200/404, `limit=99` → 422.
- 테마: `?content=<uuid>` published 200 / 비공개·없음 404; 상세
  `.related-contents`는 `?content=` 링크; 홈 `.latest-news .news-row` 최대
  3개(섹션 CTA '더보기' 링크와 별개). 제목/요약은 escape되어 마크업이
  리터럴로 표시.
- hidden 전환 시 즉시 미노출 + 응답 `Cache-Control: private, no-store`.
  `rest_do_request`는 `rest_post_dispatch` 필터를 실행하지 않으므로
  헤더는 반드시 HTTP 계층에서 검증한다 — hidden 후 `?content=` 404,
  REST `/contents/{uuid}` 404, `/contents?limit=3` 200 모두 실제
  `Cache-Control` 헤더에 `no-store` 포함을 확인한다.

## 결과

- **2026-10-09 최신: `Ran 6 tests — OK` (23.394s)** — root 구현 완료 후 전부 GREEN.
- TDD 이력: 최초 실행 `FAILED (failures=4, errors 등)` — Contents 클래스 부재
  RED → root 순수 단위 GREEN 후 stage 연결. pane 측 이슈 2건이 섞여 있었다:
  (1) setup이 try 안 return이라 finally cleanup이 fixture를 즉시 삭제 →
  `$setupDone` 플래그로 성공 시에만 유예; (2) Host 헤더에 포트 누락으로
  WP canonical 301 → `Host: localhost:<port>`로 교정.

## 제약·메모

- 전역 목록 top 순서에 의존하지 않는다 — run 태그로 필터한 부분집합의
  `published_at` 내림차순만 검증(root 별도 seed와 무관).
- 브라우저는 setup 프로비저닝 후 읽기만; 외부 호스트는 전부 abort.
- 정확한 본인 uuid 조회 + run 태그 slug 소유 확인 후에만 hide/cleanup.
- 비밀 값은 출력하지 않는다.

## root 최종 보강

- cleanup은 animal의 정확한 run slug/name, content의 run author를 확인하고
  개별 DB 삭제 실패와 Python cleanup/hide 반환값을 검사한다.
- 공개 animal 배열을 유지한 채 DB를 hidden으로 바꾼 경우 관련 소식 조회0을 검증했다.
- focused6 GREEN(20.823s); 전체 stage133 GREEN(270.910s, skipped1).
