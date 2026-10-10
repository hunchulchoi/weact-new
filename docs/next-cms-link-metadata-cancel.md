# Link metadata lookup cancellation (CP244, MVP #47)

## Actual product gap and implementation

The current Plane #47 scope requires safe URL-card loading, failure fallback,
retry and preservation of concurrent manual input. The editor already supports
automatic single-URL paste, failed lookup retry, title preservation, and automatic
aborts on URL/owner/authority changes. It lacked a way to stop an in-flight lookup
while retaining the card or keeping the insertion form open. The existing form
cancel closes insertion, and changing selection alone need not stop a request.

During metadata loading the existing status area now offers `링크 조회 취소`.
It aborts that current metadata controller, advances its local sequence, and
immediately leaves the loading state without waiting for callback settlement.
The status reads `링크 정보 조회를 취소했습니다. 주소와 제목은 그대로 유지됩니다.`.
No editor transaction, save, new fetch or source metadata mutation occurs.
Focus moves to the retained status instead of disappearing with the removed
cancel button. On an unselected pasted card, ordinary Tab then reaches its retry
control without a focus trap; form/selected-card controls retain normal DOM order.

- Pasted/static cards remain saveable byte-for-byte. Existing v2 descriptions
  and fetched timestamps are preserved.
- Form URL, manual title, existing metadata and form visibility are preserved.
  The user can insert a static card or explicitly fetch metadata again.
- Retry is the existing safe lookup path with a fresh controller/current owner
  version. A canceled receipt cannot apply after retry starts.
- An unselected canceled card offers retry. Its immutable node is located again
  in the current document, requiring exactly one matching position. Prefix
  edits can move it; deletion/replacement cannot resurrect it or update another
  card. Existing selected-card retry remains available.
- Explicit metadata cancellation does not abort a separately requested thumbnail.
  Existing automatic owner/IME/inert cancellation still clears both requests.

The controller captures source object and owner ID/resource/version. The cancel
handler rechecks these, current editable authority, actual target/form identity,
composition, busy and inert gates. It nulls the active request before aborting,
so duplicate presses cancel once. Existing source/owner/version/permission reset
continues to discard status and late response effects. Generic safe errors and
current server authorization remain unchanged.

## Boundaries

No server trust, URL grammar, SSRF/DNS policy, metadata cache/TTL, transport
deadline, thumbnail receipt, body wire schema or write authority is changed.
Cancellation prevents local application and signals the request abort; it does
not claim the server never contacted the upstream page or undo server cache work.
It adds no arbitrary external requests or fake metadata. Selected address-change
workflow and gallery/photo modules are untouched.

The existing status area sits outside the sticky formatting toolbar and reuses
its styles. This checkpoint does not requalify real OS IME/mobile geometry or
claim all #47 acceptance is complete.

## TDD evidence

Owned files: `apps/cms/src/components/blog-editor.tsx`, new
`apps/cms/tests/link-metadata-cancel-editor.test.tsx`, and this document.

Genuine baseline missing-feature RED: seven failures in
`artifacts/next-cms-cp244-link-metadata-cancel-red.log`. A separate keyboard focus
RED (one failure/twelve passes) is retained in
`artifacts/next-cms-cp244-link-metadata-cancel-focus-red.log`. Thirteen final new tests use
the actual Tiptap/ProseMirror editor, callback promises/signals and safe synthetic
documents. They cover cancellation, duplicate presses, save with ignored abort,
retry racing old receipt, form/manual title, existing v2 preservation, moved and
deleted immutable node, owner/authority/version/IME/inert invalidation and
independent thumbnail preservation.

The initial implementation run caught two test assumptions, not product bugs:
manual form insertion occurs after its paragraph rather than necessarily at node
0, and a read-only editor deliberately clears its mutable engine. These were
aligned with existing contracts; the initial run remains in
`next-cms-cp244-link-metadata-cancel-first.log`.

Final targeted/related logs:
`artifacts/next-cms-cp244-link-metadata-cancel-green.log`,
`artifacts/next-cms-cp244-link-metadata-cancel-typescript.log`.
Thirteen new tests and ten related suites (120 tests total) pass under pinned
Node 24.21.0; whole TypeScript check exits 0. An earlier unrelated parallel search
test typing diagnostic remains separately in the `typescript-before-search.log`
artifact; its product/test files were not changed here.
Only synthetic local React fixtures execute. No Git/Plane/stage/customer DB/S3,
native route, index, runtime gate or external write is modified.
