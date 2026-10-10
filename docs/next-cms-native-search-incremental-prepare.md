# CP215: current-source incremental index preparation in memory

`NativeSearchIncrementalPrepare` connects the existing native SELECT readers,
current candidate projector, Nori token plans, index records and memory snapshot
store. It consumes identity notifications and atomically prepares a new memory
generation. It does not register a route, persist events or records, change an
index alias, enable search, bootstrap WordPress or write customer data/DDL/S3.

## API and trusted inputs

```php
$prepare = new Weact\NativeSearchIncrementalPrepare(
    $memoryIndex,
    [$trustedContentsSource, 'current'],
    [$trustedPagesSource, 'documents'],
    $trustedAnalyzerFactory, // no arguments; returns an existing Nori instance
);
$snapshot = $prepare->prepare($stableIds, $optionalUtcClock);
```

The result is CP207's exact snapshot: `generation`, `recordCount`, `totalBytes`
and complete `records`. Notifications are a list of at most 100 unique stable
IDs: `content:<lowercase generic UUID>` or
`page:about|volunteer|donate|stories`. Empty input returns the current snapshot
without source or analyzer calls. Event text, timestamps, digests, epochs and
versions are not accepted. The trusted analyzer factory configures the existing
Nori/transport outside this module; caller IDs cannot select a network origin.

## Preparation and atomicity

1. Capture the complete baseline memory generation and one UTC clock.
2. Read every requested content UUID, including identities previously missing.
   When a page is requested, read all current canonical fixed pages. Validate
   these complete receipts through CP202, using closures containing only this
   actual source read. Event payloads and cached index records cannot supply
   authority. Underlying native sources retain their own two-raw-read fences.
3. Preserve an existing validated token record only when its entire current
   document strictly equals the stored document. Otherwise prepare a new Nori
   plan and reconstruct the actual CP203 record. The analyzer is released after
   each document.
4. Read the same current sources again. All selected documents, missing states
   and the whole fixed-page receipt must remain strictly equal. A document
   reappearing after an initial absence also fails; it cannot be removed using
   a stale missing receipt. Even unrequested page drift fails when the page
   source is part of the operation.
5. Verify that the shared local index still equals the captured baseline. Build
   the union with requested absent IDs removed and current records upserted.
   Apply one atomic `NativeSearchIndexSnapshot::replace`, which reconstructs all
   records and verifies final corpus/byte limits before assigning the generation.

Missing or withdrawn documents on both reads remove only their notified IDs.
No other stored identity is discarded. Source, analyzer, malformed receipt,
drift, corpus or byte failures throw the fixed `RuntimeException` message
`Search incremental preparation unavailable` without an attached raw cause or
partial result. The preparation does not commit a partial removal/update.

A callback that independently changes the shared memory index is detected;
that external generation is retained, rather than overwritten or compensated.
This is a local reentrancy guard, not a native or distributed CAS protocol.

## Retry, bounds and time

Identical notification retries still read and recheck the current source, but
reuse unchanged validated records without requiring Nori. Repeated absent IDs
are deterministic no-ops. Out-of-order notifications can only retrieve the
latest current document; an old event contains no text that could overwrite it.
Analyzer policy changes require a separate full preparation/rebuild: this API
does not invent an analyzer epoch to invalidate otherwise unchanged records.

Each current read has a conservative combined 8 MiB encoded receipt budget.
Content and page receipts are validated separately so a 100-ID notification
with 99 contents and one page can accept the page source's four-owner receipt;
the combined byte budget still applies. Source ordering, individual document
limits, complete DTO fields, unknown publication dates, source board/index and
original IDs are preserved. The final store permits at most 1000 records and
16 MiB, with no silent truncation. The pinned default PHP heap remains 128 MiB;
these logical bounds do not guarantee arbitrary caller-retained snapshots or
unrelated allocations fit that heap.

There is a fixed **300-second monotonic cooperative deadline**. Checks bracket
source calls, receipt validation, analyzer creation, token planning and record
construction, and run immediately before the terminal atomic replacement.
Expiry observed before commit fails with the prior generation unchanged.
Synchronous callbacks, token planning and the final replacement cannot be hard
preempted. In particular, no timeout exception is thrown after a successful
replacement, because that would falsely report a preserved prior generation.
The trusted native PDO source's five-second SQL limit and each Nori transport
request's three-second deadline remain separate requirements, not a hard
five-minute guarantee for arbitrary injected callbacks.

## Freshness and scope

One clock and repeated receipts do not make all native reads a global immutable
snapshot. This module does not open a transaction or assign an event sequence.
Withdrawal after its final read, or changes to unnotified stored documents,
require the CP202 current-authority check before serving candidates. Consumers
must never use this memory generation alone as publication permission. Actual
event delivery, persistence, concurrent processes, analyzer deployment, runtime
search/autocomplete and cutover remain separate work.

## Offline qualification

The PHP harness runs with a read-only repository bind, `--network none`, no
database, WordPress bootstrap or persistent index, and the unchanged default
heap. Genuine missing-module RED, the mixed 100-ID/four-page boundary RED and
the missing cooperative deadline RED are retained in CP215 artifacts.

Coverage includes actual native source/projector/plan/record/store composition;
updates plus removals; complete current receipts; idempotent and out-of-order
notifications; final withdrawal/reappearance/drift; malformed and duplicate
input; source/analyzer failure; local reentrancy; 100-ID and 8 MiB boundaries;
1000-record overflow with removal conservation; and the fixed monotonic expired
guard without waiting five minutes or adding a public timer injection. This is
memory preparation qualification, not actual persistent incremental indexing or
an authenticated/anonymous HTTP search acceptance proof.
