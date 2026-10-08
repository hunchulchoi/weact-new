# 접근성 도구 검수 · WK158999-12

작성 2026-10-09. Cursor pane 소유만:
`tests/test_accessibility.py`, `scripts/accessibility/`
(`fetch_axe.py`, `PROVENANCE.json`), `docs/accessibility-tests.md`.

디자인/CSS/`admin.js`/core 수정은 **root** (commit도 root).
앱 번들에 axe 추가 금지. runtime CDN inject 금지.
재시작 / 로컬 DB·MinIO / Git / Plane / 비소유 test 수정 금지.
권한·config 비밀(`.env` 값·로그인 인증정보) stdout 금지. HAR/screenshot/video 금지.
인증정보 외 관찰(outerHTML·aria 등) stdout/문서 허용.

## Tooling

| 항목 | 값 |
|---|---|
| Browser | Playwright + system Chrome `channel=chrome` |
| Engine | Deque **axe-core 4.14.0** (`axe.min.js`) |
| Source | npm registry primary tarball |
| Cache | `artifacts/accessibility/axe-core-4.14.0/` (gitignored) |
| Tags | `wcag2a`, `wcag2aa`, `wcag21a`, `wcag21aa` |
| Gate | serious + critical == 0 |
| Network | host=`localhost`만 (127.0.0.1·외부 차단) |
| Base | `http://localhost:{WEBPORT}` |

```sh
python3 scripts/accessibility/fetch_axe.py
.venv/bin/python -m unittest tests.test_accessibility -v
```

## 스코프 분리

| 테스트 | 스코프 | 의미 |
|---|---|---|
| public home/adopt/detail ×375/768/1440 | full public document | 제품 공개면 |
| `test_admin_product_scope_*` | `#weact-admin` only | 제품 관리 UI 게이트 |
| `test_admin_full_document_*` | full `wp-admin` document | WP chrome 포함 |
| `test_admin_collapse_toggle_*` | full document + collapse/expand | name 동기화 유지 |

Admin 로그인: `WP_ADMIN_*` parse(값 echo 없음) → request testcookie/POST →
`page=weact-animals`. 새 폼·collapse는 click-only(쓰기 금지).

## 폰트 / CDN (현재 상태)

- 공개 테마·관리 CSS: system Korean stack. Pretendard/jsDelivr **없음**.
- 테스트 외부 host abort 유지. CDN 재도입 금지.

## 결과 GREEN (2026-10-09, root collapse sync 후)

`Ran 7 tests` → **OK**. critical=0 serious=0.

| 면 | 결과 |
|---|---|
| public ×375/768/1440 | clean |
| admin product `#weact-admin` list/form | clean |
| admin full document | clean |
| admin collapse→expand 토글 후 full axe | clean · name match 유지 |

### `#collapse-button` (root `admin.js` sync + MutationObserver)

| phase | aria-expanded | visibleText = aria-label |
|---|---|---|
| initial | `true` | `Collapse Main menu` |
| after collapse click | `false` | `Expand Main menu` |
| after expand click | `true` | `Collapse Main menu` |

이전 RED: 가시 `Collapse Menu` ≠ aria `Collapse Main menu`.
현재: label 텍스트가 aria-label에 동기화되어 mismatch 해소.

## axe 한계 · 수동 검토

- 키보드 함정·초점 순서·라이브 영역·의미 구조는 수동.
- 스크린리더·줌·고대비 OS는 범위 밖.

## CP18 추가 검수

- root가 공개 소식 페이지와 입양 후기 연결 상세를 375/768/1440에서 추가 검사했다.
  실제 200 응답과 `.content-body`/`.related-contents` 존재도 확인하여 404 안내를
  정상 화면으로 오인하지 않는다. 홈 최신 소식 3행은 기존 home 전체 검사에 포함된다.
- seed 후 도구8 tests GREEN(27.095s), serious/critical0. 새 화면9종의
  overflow0 및 뉴스375/소식1440 캡처를 root가 시각적으로 확인했다.
- 키보드 skip/menu/filter/뒤로가기 대표 흐름은 기존 Chrome 회귀로 확인한다.
  이는 개발자 대리 검수이며 실제 스크린리더·OS 줌 검수는 별도이다.
