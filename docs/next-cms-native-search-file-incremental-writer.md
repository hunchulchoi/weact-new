# CP227: persistent current-source incremental file updates

`NativeSearchFileIncrementalWriter` connects the actual CP222 private file store
and CP215 current-source incremental preparation. It performs a persistent SHA
CAS update of a trusted private snapshot file. It is not registered in WordPress,
connected to a public request, triggered by an event hook or authorized to select
customer files. Runtime search, index aliases and deployment gates are unchanged.

## API and trusted configuration

```php
$writer = new Weact\NativeSearchFileIncrementalWriter(
    $trustedPrivateFileStore,
    [$trustedContentsSource, 'current'],
    [$trustedPagesSource, 'documents'],
    $trustedAnalyzerFactory,
);
$next = $writer->update($stableIds, $optionalUtcClock, $optionalIsCancelled);
```

The store is an actual `NativeSearchFileSnapshotStore`. Its private directory is
configured in trusted server code, not a notification/request. Source callbacks
must be the existing current native source adapters, not event payload or index
receipt caches. The zero-argument analyzer factory returns an existing trusted
`Nori`, with its fixed endpoint/transport already configured.

Input is only a list of at most100 unique stable identities:
`content:<lowercase generic UUID>` or `page:about|volunteer|donate|stories`.
Paths, raw event text, epochs, timestamps, digests or caller-supplied versions are
not notification fields. Invalid identities fail before store/source/analyzer
activity. Empty identity lists still load/check the complete file baseline and
perform the same terminal file-generation CAS; they make no source/analyzer call.
The cancellation callback is optional trusted operation control, takes no
arguments and must return an exact boolean. It is not a publication policy.

## Actual composition and terminal commit

1. Validate the notification list; capture a monotonic300-second cooperative
   deadline and check cancellation before loading.
2. Use actual `store.load()` to read and validate the complete baseline generation.
   Missing/corrupt/noncanonical files do not initialize an invented empty corpus.
3. Reconstruct a new operation-private `NativeSearchIndexSnapshot` from baseline
   records and require strict complete snapshot equality.
4. Use actual `NativeSearchIncrementalPrepare::prepare` on that private memory
   index. Current contents/fixed pages are read and validated twice. New/changed
   documents use actual Nori token plans and index records; exact unchanged
   documents reuse their validated records without an analyzer. Requested absent
   owners are removed, and unnotified records are retained. A requested page
   validates the whole returned fixed-page set, including unrequested page drift.
5. Check cooperative cancellation/deadline again before persistent commit.
6. Call actual `store.save(next, baseline.generation)`. Its SHA-generation CAS,
   lock, canonical validation, private temporary write and terminal atomic rename
   remain the sole persistent commit. This wrapper does not reimplement them.

After a failed source/analyzer/validation/cancellation or a precommit store write
failure, the current operation has not persisted its prepared memory snapshot.
The existing canonical file bytes remain unchanged unless an independent actor
has legitimately changed them. No partial upsert/removal is written. Retrying an
identity notification loads a fresh generation and reads the latest current
source, rather than replaying event content or an old prepared result.

## Concurrent writers and exact scope of CAS

Two actual store instances can load the same baseline. If another writer commits
a different generation while this operation prepares, terminal SHA CAS rejects
this operation. The winner's exact bytes remain untouched; the loser does not
restore its earlier baseline or overwrite unrelated winner records. A retry then
loads the winner generation and merges the notified current update correctly.

This is **file-content generation CAS**, not WordPress/native source global CAS,
a database transaction, event sequence number or monotonic revision counter.
Equal final contents have the same generation; no artificial epoch is invented.
A source can change after its last read, and unnotified source owners can change
without a new notification. Reader current projection is still mandatory before
serving a candidate. A persisted record or successful update never grants public
visibility. The existing file store's trusted directory/ancestor namespace and
same-UID filesystem assumptions remain unchanged.

Duplicate unchanged notifications fresh-read twice and skip analysis; they can
still atomically replace the file with identical canonical bytes to enforce the
terminal CAS. The API promises idempotent content/generation, not unchanged inode,
mtime or zero filesystem coordination.

## Cancellation, bounds and failure handling

Checks bracket loading, current source callbacks, analyzer-factory creation,
preparation and the terminal save boundary. CP215 retains its own cooperative
preparation deadline/bounds. A cancellation raised during token analysis is
observed before the next source read/persistent save, though the synchronous
analysis call itself cannot be hard-aborted by this wrapper. Source/analyzer
callbacks and filesystem serialization/rename cannot be hard-preempted here.

Once the terminal store write/rename begins, cancellation may arrive too late.
There is deliberately no postcommit cancellation/deadline exception or
compensating rollback: a successful committed generation is returned accurately.
The test raises cancellation inside the real file-write port and verifies this
behavior. This is not a guarantee of unchanged bytes for cancellation first
observed after commit.

Existing limits are preserved:100notifications, canonical current receipt bounds,
8MiB read validation budget,1000record/16MiB snapshots,320-byte tokens and the
store's bounded canonical file/permissions/lock checks. This module adds no
arbitrary new corpus field or unbounded parallelism. Logical encoded bounds are
not a guarantee that unrelated caller allocations fit any PHP heap.

All operational failures, including cancellation callback errors/invalid values,
throw `RuntimeException('Search file incremental update unavailable')`, with no
previous cause, private path, source SQL or analyzer details. No partial result,
fabricated empty generation or stale fallback is returned. There is no new
runtime entry point, request-selected file/body, customer data, schema, S3 or
native index write in this checkpoint.

## TDD evidence

- Missing product module actual RED:
  `artifacts/next-cms-cp227-writer-red.log`.
- Final pinned PHP: **143 assertions passed** in
  `artifacts/next-cms-cp227-writer-assertions.log`.
- Related incremental/file-store/service/reader/ranker/snapshot/record/projector/
  query/token/current-source regressions: **14 Python tests passed**:
  `artifacts/next-cms-cp227-writer-related.log`.
- Source syntax check: `artifacts/next-cms-cp227-writer-lint.log`.

The actual product store/load/save, incremental prepare, token/record/snapshot,
current receipt projector and native fixed-page raw two-read adapter are used.
Source row/analyzer/network ports use synthetic bounded fixtures; the algorithm
and file CAS are not mocked. Two independent real stores/writers exercise winner
commit during loser preparation, loser refusal preserving winner bytes, and
fresh retry retaining the unrelated winner record.

Tests cover duplicate/no-op updates, fresh source upsert/withdrawal/reappearance,
fixed page identities/null dates, invalid IDs, factory/analyzer/current-source
failure, changed/missing/reappearing late receipts, unrequested page drift,
three cancellation phases, callback errors, real file write/rename failure with
temporary cleanup, precommit deadline validation, postcommit cancellation
semantics, native source revocation and corrupt/missing files. Test-only file-I/O
failure ports remain confined to the PHP harness, not product APIs.

Tests run in the pinned PHP container with network disabled and the repository
mounted read-only. Only random owned private `/tmp` synthetic snapshot/lock files
are created, read, changed and removed; all temporary fixtures are cleaned.
There is no real customer index, remote database/analyzer, WP bootstrap, global
gate change, event registration, index alias or serving activation. The earlier
cancellation harness initially nested a reference closure inside an arrow-function
value capture; that test capture was corrected before final verification. It is
not presented as a product cancellation defect.
