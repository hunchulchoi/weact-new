# Content grid selection scope and clearing (CP241)

## Actual product gap

Plane MVP #42, captured in `artifacts/next-cms-cp240-plane-issues.json`, requires
clear current selection scope, accurate filtered/paged choices, and no unintended
targets. Existing page/filter/sort URL and Back restoration already work and are
unchanged. Existing row selection is deliberately limited to editable, visible
draft/published rows of this resource on this page.

Previously the header checkbox said `현재 페이지 모두 선택` but some current
rows were ineligible, and a partly selected page had no one-action way to clear
selection. Clicking the indeterminate header adds the remaining eligible rows;
it does not clear that partial selection. Users had to uncheck rows individually
or select everything before unchecking everything.

## Completed behavior

- New `선택 해제` button clears the current local selection in one operation,
  without modifying titles/statuses or issuing a request.
- It is disabled with no selection, during confirmation and processing. The
  handler also checks the current lock before changing state.
- The bulk section shows `현재 페이지 선택 가능 N개 / 표시된 글 M개` and the
  actual rule `수정할 수 있는 초안·공개 글만 선택할 수 있습니다.`. The header
  checkbox references this description through `aria-describedby`.
- The independent `전체 T건 · P페이지` remains the authoritative server result
  total/page; selectable/current page counts do not pretend to be that total.
- Counts are not displayed from retained old results during loading/error.
- Clearing leaves search, status, sort, page, column choices and all permissions
  unchanged. Native buttons provide Enter/Space keyboard use and existing 44px
  controls/mobile flex wrapping without adding styles or modules.

Existing selection-key fencing remains unchanged: page/filter/sort/row version/
rights changes clear selection, and returning to an earlier scope does not restore
old selected IDs. No selected IDs are added to browser history or storage. Existing
confirmation locks, immutable target ID/version payloads, page bounds and server
permission checks continue to own actual bulk writes. This feature adds no write
authority and no bulk endpoint or runtime gate.

## Evidence and limits

Owned files only: `content-grid.tsx`, new `grid-selection-scope.test.tsx`, and this
document. Actual missing-feature RED: 9 failures/1 pass in
`artifacts/next-cms-cp241-grid-selection-scope-red.log`. New tests exercise partial
clearing, keyboard use, eligible mixed rows, counts/described-by, confirmation and
processing locks, no requests, filter/sort/page/version/rights roundtrip resetting,
loading/error suppression and absence without bulk support.

Final ten new tests plus eight related suites (87 tests total) pass under pinned
Node 24.21.0; full TypeScript check exits 0. An initial external gallery export
diagnostic is preserved in `next-cms-cp241-grid-selection-scope-typescript-before-gallery.log`;
that parallel product file was not edited in this checkpoint. Final logs:
`artifacts/next-cms-cp241-grid-selection-scope-green.log`,
`artifacts/next-cms-cp241-grid-selection-scope-typescript.log`.
Existing workspace URL/Back and immutable bulk-target tests are rerun rather than
rewritten. This checkpoint does not claim real customer bulk writes, OS IME, mobile
browser geometry, or full MVP #42 acceptance. Tests use only disposable synthetic
React data; Git/Plane/stage/API/customer storage remain untouched.
