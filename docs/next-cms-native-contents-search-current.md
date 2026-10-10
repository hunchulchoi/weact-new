# CP199: current native public search receipts by UUID

The existing SELECT-only `NativeContentsSearchSource` and its private PDO wrapper
now expose `current(array $publicIds, ?DateTimeImmutable $asOf = null): array`.
The input is a list of 1–100 unique canonical lowercase public UUIDs. Invalid,
duplicate, non-list, uppercase or oversized requests are rejected before SQL.
The clock is a trusted internal read clock, not a caller-controlled publication
date from a public request.

The source uses indexed ordinary `c.public_id IN (...)` narrowing and a separate
BINARY exact check, with each UUID bound twice under unique placeholder names.
Nothing is interpolated from UUID input. SQL continues to select domain IDs in
ascending order, with the existing current native/domain public intersection,
metadata completeness, duplicate ownership, publication dates and before-transfer
byte budgets. CP190's indexed metadata-key equality plus BINARY checks remain
unchanged.

Initially missing/private documents are absent from the result. Eligible rows
are reread by their internal domain IDs using the existing full raw receipt
comparison. Changes, withdrawal or duplicate ownership during that read fence
prevent response emission; there is no stale-document fallback. Results then
follow the requested UUID order, with omitted candidates removed. Existing
`batch` cursor, SQL order and response envelope remain unchanged; `current`
returns a document list without a cursor.

The returned DTO and both digests are exactly the existing search projection.
No native ID, SQL API, new permission grant or fabricated WordPress CAS version
is introduced. `projectionVersion` remains the domain projection's numeric
version. `snapshotDigest` fingerprints the complete selected raw receipt and
`digest` includes that receipt in the document projection.

## Caller responsibility

This is a source module, not a search-serving route or index writer. A future
caller must compare the stored indexed receipt with this current receipt and
select only matching documents before serving indexed results. Missing or
changed receipts must not authorize old indexed titles, snippets or bodies.
There is no automatic rebase or rewrite of an indexed receipt here.

The final source read is not a permanent permission grant: later withdrawal and
cross-batch races still require writer/serving revalidation. Existing READ
COMMITTED and bounded query behavior do not create an immutable global snapshot.
The source does not create credentials, configure caller sessions or own the
caller's transaction.

## Bounds and offline proof

The private generated-query PDO transport now allows at most 211 bindings:
100 UUIDs under ordinary and exact names plus 10 policy/date fields and the
integer limit. A 212-binding private test probe is refused before prepare.
Existing batch inputs remain limited to 100 and unchanged 111-binding maximum
fresh reads. Private transport native prepares, typed bindings, unbuffered
fetches, cursor cleanup, 100-row limits and 8 MiB byte cap remain unchanged.
Individual body/search text and metadata guards remain in the source.

Pinned PHP 8.2 network-none tests cover missing-feature RED, typed PDO maximum
binding RED/GREEN, invalid input with zero SQL, missing/private candidates,
requested order, duplicate owners, full raw metadata/body drift, withdrawal,
byte limits and batch/cursor regressions. Actual MariaDB current lookup,
serving integration and index updates are separate Root qualifications. This
checkpoint performs no customer DB, DDL, storage, index or deployment writes.
