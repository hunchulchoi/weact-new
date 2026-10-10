# CP224: unregistered native search orchestration

`NativeSearchService` connects the existing independent query, snapshot, ranker,
reader and current-source modules in an actual search flow. It adds no WordPress
registration, REST route, public runtime switch, index alias or permission.
Current Relevanssi+Nori serving remains unchanged. The ranker's documented parity
limitations remain; this orchestration alone does not complete MVP #61.

## API

```php
$service = new Weact\NativeSearchService(
    [$trustedPrivateFileStore, 'load'], // or a trusted memory-generation loader
    $trustedNori,
    new Weact\NativeSearchIndexReader($trustedCurrentProjector),
);
$result = $service->search($rawQuery, $page, $mode, $asOf);
```

The constructor receives server-trusted dependencies only: a snapshot-loading
callable, an existing `Nori`, and the actual `NativeSearchIndexReader`. It wraps
the loader in a closure and calls it with **zero arguments** on every valid
search. A query cannot choose a filename, endpoint, native table prefix, SQL
body, source adapter or result limit. `asOf` is an optional trusted
`DateTimeImmutable`, not a public request field. File-store setup and analyzer
transport remain outside this service; no fake snapshot/default corpus is built.

The returned response is the native exact five-field receipt
`{query,items,page,has_more,terms}`, with each item's existing six fields
`{title,excerpt,label,url,title_html,excerpt_html}`. There is no new count,
score, raw indexed document, body, source digest or token-frequency output.

## Execution and error priority

1. `SearchText::query` validates the raw string before any collaborator runs.
   Its existing rules remain: UTF-8, raw up to480bytes, no ASCII controls/DEL,
   normalized whitespace, nonempty and up to120Unicode characters. Query errors
   remain that helper's safe `DomainException`; no query text is interpolated
   into an error.
2. Page must be an integer1..1000 and mode must be exactly `results` or `suggest`.
   Invalid page/mode is `DomainException('Invalid search page')`. This check also
   precedes analyzer/loader activity. There is no caller-supplied limit; the query
   planner fixes results24/suggest6 and their existing offsets.
3. The actual `NativeSearchQueryPlan` prepares terms using the trusted Nori.
   Tokens stay in native order with the existing320-byte and32-distinct-term
   limits. Its 32-term overflow is returned as safe
   `DomainException('Search query limit')`. Analyzer input/result/network failure
   becomes `RuntimeException('Search service unavailable')`; the loader does not
   run after failed planning, and a partly prepared query is not searched.
4. The loader supplies one complete generation. A missing/nonarray/corrupt
   generation or any loader exception becomes the same fixed service error.
   There is no stale previous-generation cache or empty-result fallback.
5. The actual reader validates the complete snapshot via the existing snapshot
   contract, calls the CP223-connected `NativeSearchRanker`, current-projects all
   ranked matches, calculates pagination and produces safe excerpts/highlights.
   Any ranking, generation, bound or current-source failure becomes the fixed
   service error with no previous exception/private diagnostics.

A valid empty term plan **still loads and validates the generation**. It produces
an empty receipt, never a full corpus query. CP218's valid120-character Korean
query containing360bytes with no analyzer tokens stays unchanged in the receipt
and has empty terms; its long last-word fallback is not silently truncated.
Valid empty corpora also produce empty receipts. Missing/withdrawn current
candidates are omitted by the projector before counts/page slots; a failed or
changed source read refuses the whole request. These are distinct cases.

The source error priority is deliberate: invalid request first, then plan
preparation, then loading/current reading. For example, on an otherwise valid
request where both analyzer and loader would fail, planning fails and the loader
is never called. Exceptions from a trusted loader, including `DomainException`,
are operational errors, not exposed as user query errors.

## Current authority and operational boundaries

Each call loads a fresh generation even when `Nori` legitimately memoizes an
identical analysis. The snapshot is a candidate set, not a publication grant.
Every matching candidate goes through the actual current projector before
pagination. The original ranker's DF/throttle/tie/option limitations are not
removed by adding this service. Per-source fresh fences are not a newly invented
cross-corpus database transaction or authorization lease.

No algorithm is reimplemented here. Query normalization/terms, full generation
validation, rank calculation, source authority, matching and highlight behavior
remain owned by their actual modules. Their1000-record/16MiB snapshot,
320-byte/32-term, comparison, current-batch and512KiB response bounds still apply.
The service returns no partial page if a later current-source batch fails.

The service does not introduce an asynchronous cancellation API or global
operation deadline. A trusted analyzer may use `NativeNoriTransport`; trusted
file loading uses its existing nonblocking coordination locks and bounded load.
Transport deadlines and a future runtime request boundary are separate policies.
No raw request selects or weakens those collaborators. No real endpoint, native
index or database writes were performed to qualify this checkpoint.

## TDD and integration evidence

- Actual absent-module RED:
  `artifacts/next-cms-cp224-service-red.log`.
- Final actual pipeline: **210 PHP assertions passed** in
  `artifacts/next-cms-cp224-ranker-integration-green.log`.
- The ranker-integration test's first run already used Root's completed CP223
  reader change and was GREEN; it is not misrepresented as a new RED.
- Final module/reader/ranker/file-store/snapshot/record/projector/planner/fallback/
  token/native-content/native-page regression: **12 Python tests passed**; syntax
  check passed. Evidence:
  `artifacts/next-cms-cp224-service-related.log` and
  `artifacts/next-cms-cp224-service-lint.log`.
- Initial integrated regression had two earlier TF/error-message expectations
  incompatible with CP223. Root narrowly updated those owned expectations; the
  executed prior failure is retained in
  `artifacts/next-cms-cp224-service-related-before-cp223.log`.

The pinned PHP container mounts the checkout read-only and has network disabled.
Tests run the actual classes, not a mocked search algorithm. The native contents
and native pages source adapters execute generated bounded SELECTs against
in-memory row ports, including their before/after source fences. Real Nori token
plans become real index records/snapshots, then pass through service→query
planner→reader→ranker→current projector→highlight. Assertions include query and
page validation-before-call, input120/480 and token320 boundaries, failure
priority, current withdrawal, late second-read change, later-batch failure,
IDF-driven rank reversal, results conditional fuzzy/partial-exact AND0 behavior,
suggestions prefix-only behavior, pagination and fresh generations.

A private own-temporary file fixture exercises the actual
`NativeSearchFileSnapshotStore::load` callback. The test creates canonical fixture
bytes and a private coordination lock under a random container `/tmp` directory;
it never calls the store's save API or a customer/index writer. The source file's
hash is unchanged after successful reads, malformed/missing files fail closed,
and all own fixture files are cleaned. No customer data or real search traffic,
remote Nori/database, WordPress boot, runtime activation, persistent index update
or full public-search equivalence is claimed.
