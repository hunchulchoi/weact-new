# CP213: independent current-projected search reads

`NativeSearchIndexReader` reads a validated memory index through the existing
`NativeSearchCandidateProjector`. This is an actual independent read pipeline,
not a new serving route. It is not registered in WordPress and does not change
public search, writes, index persistence or a migration gate. MVP #61 remains
incomplete until ranking/fuzzy parity and a separately authorized serving path
are qualified.

## API and trusted inputs

```php
$reader = new Weact\NativeSearchIndexReader(
    new Weact\NativeSearchCandidateProjector(
        [$contentsSource, 'current'],
        [$pagesSource, 'documents'],
    ),
);
$result = $reader->search($memorySnapshot, $preparedQuery, $asOf);
```

Sources are trusted existing native/PDO source adapters; callers cannot select
SQL, a remote analyzer, arbitrary source callbacks or a serving URL through a
public request. `NativeSearchQueryPlan::prepare` supplies the prepared query.
Index construction uses `NativeSearchTokenPlan`, `NativeSearchIndexRecord` and
`NativeSearchIndexSnapshot`. Their SHA256 digests verify receipt consistency,
not a cryptographic publication grant.

The snapshot must have exact canonical keys, complete record equality, canonical
ID order, count, encoded bytes and generation. Every record is reconstructed by
`NativeSearchIndexSnapshot::replace` before matching, including nonmatching
records and an empty-terms query. Partial/truncated/corrupted corpora fail closed.
There is no second analyzer call during reading.

The prepared query has exact ordered keys `query,terms,mode,page,limit,offset`:

- Already normalized `SearchText::query`: up to 120 Unicode characters/480 UTF-8
  bytes; the reader does not normalize a different submitted value.
- Up to 32 distinct terms, each at least two Unicode characters and at most 320
  UTF-8 bytes; no whitespace, ASCII controls or DEL. Numeric strings remain
  distinct (`12` versus `012`). Terms and their original order are preserved.
- Mode `results` uses limit 24 and offset `(page - 1) * 24`.
- Mode `suggest` uses limit 6 and offset zero, preserving the requested page field.
- Pages are integers 1..1000. Limit and offset must exactly match the mode.

CP218 bounds the planner's empty-analyzer last-word fallback at the same 320
bytes. A valid 120-character Korean query containing 360 bytes can therefore
produce empty terms and a valid empty receipt. This is not token truncation or
an analyzer failure fallback.

## Matching, rank and current authority

Results require every prepared term to occur exactly in at least one indexed
field. Suggestions require every prepared term to match a token prefix in at
least one field. Suffixes/substrings do not match. Terms may match different
fields; matching does not depend on source dates or import order.

The implemented score is the sum of matched occurrence counts, with title
weight 6, summary weight 1 and body weight 1. Title weight 6 comes from
`CmsSearch::options()['relevanssi_title_boost']`; `relevanssi_index_excerpt` and
the body remain enabled. `NativeSearchTokenPlan` includes the category label in
body tokens, as the current `CmsSearch::index` path does. Equal scores use stable
original identity byte order, independent of snapshot insertion order.

**This score is not Relevanssi rank equivalence.** Corpus document frequency,
TF-IDF/IDF calculation, vendor hooks, native ID tie behavior, SQL collation and
vendor fuzzy `sometimes` fallback are not implemented. Exact byte token AND
and prefix AND are the demonstrated matching subset. No fuzzy match is invented
when exact results are empty. A fuzzy/ranking compatibility checkpoint is still
needed before replacing the current Relevanssi+Nori runtime.

After ranking, the entire matching set is passed through the current projector
in batches of at most 100 candidates and at most 8 MiB of default-escaped source
receipt JSON. Only identity and source digest are passed; indexed document text
and scores do not enter the output path. The projector reads native current
receipts, rechecks publication/source snapshots and omits missing/withdrawn or
changed-digest candidates. Source failures produce no partial output.

Only after all current candidates are projected does the reader calculate
pagination and `has_more`. Thus a revoked highest-ranked candidate does not take
a page slot or inflate autocomplete/pagination counts. Output title, excerpt,
label and URL come from current receipts; `SearchText::excerpt/highlight` generate
escaped text with `<mark>` spans. The response has exactly the existing five
keys `query,items,page,has_more,terms`; each item has the existing six keys
`title,excerpt,label,url,title_html,excerpt_html`. No raw body, index terms,
source IDs, digests, scores or count field is returned.

Current source fences are per adapter batch, using one UTC `asOf` clock. This
does not invent a database-wide transaction or promise that all batches share
an atomic publication snapshot. A later writer or future serving path requires
its own authority and migration proof.

## Bounds and errors

Existing snapshot limits are reused: 1000 complete records, 16 MiB canonical
encoded record bytes, 4 MiB per record, 1 MiB total token strings per record and
50,000 distinct field entries per record. The reader adds a total budget of
4,000,000 field-term comparisons, current-projector batches of 100/8 MiB and a
512 KiB default-escaped JSON response cap. Overflow refuses the complete read;
it never silently returns fewer candidates or truncates index content.

Encoded byte limits are not a worst-case PHP heap or runtime guarantee. The
synthetic complete 1000-record corpus and escaped large-body batches were run
with the pinned PHP default 128 MiB heap. Production corpus latency, concurrent
load and a persistent index have not been qualified here.

All invalid inputs, budgets and source errors return the fixed
`RuntimeException('Search index reader unavailable')` without a previous exception
or private SQL/content details. The module has no WP/bootstrap/DB/index writes.

## TDD evidence

- Initial missing reader module: genuine pinned PHP/Python RED in
  `artifacts/next-cms-cp213-index-reader-red.log`.
- Prepared term 321-byte rejection: genuine RED before changing the reader's
  prior 480-byte allowance, in `artifacts/next-cms-cp213-term-cap-red.log`.
- Final pinned offline PHP: **140 assertions passed** in
  `artifacts/next-cms-cp213-index-reader-assertions.log`.
- Reader, snapshot, record, projector, query planner/fallback, token preparation,
  native contents and pages source regression: **9 Python tests passed** in
  `artifacts/next-cms-cp213-index-reader-related.log`.

Tests include the actual query→token→record→snapshot→reader→projector pipeline,
SELECT-only native contents adapters with a current second-read fence, changed
and withdrawn ranked-first candidates, complete 1000-record pagination,
prefix/exact cross-field AND, weights/ties/numeric tokens, malformed full
corpora/plans, 320/321-byte terms, smaller escaped-byte batches, comparison
budget and failure after a previously successful batch. SQL is captured only in
memory for assertions; logs contain sanitized assertion counts/errors. There is
no real database, remote analyzer, HTTP route, customer corpus, index mutation
or serving activation in this checkpoint.
