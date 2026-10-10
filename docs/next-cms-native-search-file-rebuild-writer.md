# CP232: complete current-source private file rebuild

`NativeSearchFileRebuildWriter` builds an initial/full native public corpus in
operation-private memory, rechecks it and commits one actual private snapshot
file generation. It composes existing source, Nori, token plan, index record,
candidate projector, memory snapshot and file store modules. It is unregistered
and accepts no public request path, SQL, document payload, analyzer origin,
epoch, fake native CAS or index alias.

## API

```php
$writer = new Weact\NativeSearchFileRebuildWriter(
    $trustedFileStore,
    [$trustedContentsSource, 'batch'],
    [$trustedContentsSource, 'current'],
    [$trustedPagesSource, 'documents'],
    $trustedAnalyzerFactory, // zero arguments, returns existing trusted Nori
);
$snapshot = $writer->rebuild(
    $expectedPreviousGeneration, // null for initial create only; otherwise SHA
    $optionalUtcClock,
    $optionalIsCancelled,       // zero arguments, exact bool
);
```

The store is an actual `NativeSearchFileSnapshotStore`, configured in trusted
code with its existing ownership/permissions/namespace boundary. Sources must
be trusted current native adapters, not saved index receipts or event content.
The factory configures Nori/its bounded transport externally. The output is
CP207's exact `generation`, `recordCount`, `totalBytes`, `records` snapshot.

## Baseline, stream and fresh receipt fences

For a nonnull expected lowercase 64-hex generation, the writer strictly loads
and checks the existing complete file **before any source/analysis activity**.
Missing/corrupt/noncanonical baselines are failures, never invented empty
generations. `null` means initial creation only: the actual store's terminal
CAS refuses any existing snapshot, including corrupt files. Without exposing a
private store path or inventing a missing-file fallback, this null case may
prepare in RAM before discovering a file at the terminal CAS; it cannot replace
that file.

The writer reads native content batches with fixed limit **20**, at most **100
batches**, starting at cursor zero. Every batch has exact `documents` and
`nextCursor` keys. A continuing cursor must be a positive safe integer strictly
greater than its predecessor. Zero-progress, string/unsafe cursor, malformed
batch and nonterminating streams fail. A batch with no public documents can
legitimately advance over hidden native owners; it is not silently treated as
end-of-stream. A final null cursor is required. Zero public content/pages is a
valid source state when honestly returned by the trusted source.

Every complete document is validated through actual `NativeSearchTokenPlan` and
`NativeSearchIndexRecord`. Stable identity is unique across the full stream;
unknown fields/private metadata/forged digest/document and duplicate owners
fail. Per-document analyzer lifetime is released after planning. Each prepared
batch is immediately qualified through the actual current candidate projector
and must strictly equal the original full document list before it enters the
private RAM snapshot. Fixed pages are read/prepared with their original IDs,
null dates and complete receipt, without fake page UUIDs or native versions.

After **all analysis**, every content candidate is read again in windows of at
most 20 and must still match its full original canonical receipt. This includes
earlier batches, rather than checking only the last batch. The entire canonical
fixed-page receipt is reread and compared, including previously missing or
unrequested pages; new page appearance or withdrawal is a failure. Underlying
native source raw two-read fences remain in effect for each actual lookup.
One normalized UTC instant is shared across source calls; existing source/
projector normalization may return distinct immutable clock objects representing
that same instant.

Only after cursor completion, full canonical validation, all current receipt
comparisons and cancellation/deadline checks does the writer call
`store.save(snapshot, expectedPreviousGeneration)`. This is the sole persistent
write/terminal commit. The module does not open a native database transaction;
trusted PDO callers own read-only connection/session/rollback qualification.

## Full replacement, conflicts and failures

A successful rebuild replaces the full corpus, removing prior stored IDs that
are absent from the completed current source. An identical corpus has an
identical generation, though a full retry reanalyzes every document and may
replace the physical file inode. This is content/generation idempotence, not an
analysis cache or zero-filesystem-write promise.

If another actual store commits during preparation, the terminal generation
CAS rejects the losing rebuild and preserves the winner exactly. The loser
does not restore an old baseline or merge stale work into the winning file.
A caller retry must supply/load the latest generation and rebuild the current
full corpus anew. Unlike incremental preparation, full replacement does not
retain old unreported IDs outside that current corpus.

Source/analyzer/cancellation/validation/current drift, record/corpus budget and
precommit file write/rename failures return no partial snapshot and do not
overwrite the original file. They expose only
`RuntimeException('Search file rebuild unavailable')`, without a previous cause,
SQL, private paths, credentials, raw data or operation output. Independent
winner writes remain independent; there is no compensating rollback of them.

## Bounds and terminal cancellation semantics

The actual store/memory contracts retain **1000 records and 16 MiB** record
bytes, with the separate small file-framing allowance. Source/document/token/
current projector limits and 8 MiB receipt windows are unchanged. Overflow
fails, never truncates or returns partial success. Fixed batch limits are
operational bounds, not a guarantee every possible native corpus completes
within them. The pinned default 128 MiB PHP heap is unchanged; encoded limits
do not promise arbitrary caller-retained allocations fit that heap.

There is a fixed **300-second monotonic cooperative budget**. Cancellation must
return exactly `false` to continue. Checks bracket baseline load, source reads,
analyzer creation, token/record preparation, RAM upsert, final receipt checks
and entry into the terminal store save. Synchronous callbacks/Nori work, source
calls and file serialization/rename cannot be hard-preempted here. Trusted PDO
five-second SQL and Nori three-second request deadlines remain separate.

No deadline/cancellation check throws after terminal save: cancellation first
raised inside a successful file write can be too late, and the committed
snapshot is returned accurately. There is no false unchanged-baseline claim or
postcommit compensation. File store atomic rename/durability and trusted
same-UID/ancestor namespace limitations remain exactly those documented by
CP222/CP228.

## Publication and qualification limits

A shared clock and repeated individual reads do not provide a source-global
immutable snapshot or native CAS. New content appearing after an earlier cursor
window, or withdrawal after a final candidate lookup, is outside such a
guarantee. Reader current-authority projection is mandatory before serving any
persisted candidate. This writer does not activate serving/search, register
events, alter a WordPress gate or cut over Relevanssi/OpenSearch.

Offline tests run the pinned PHP image with network disabled, a read-only source
bind and the unchanged heap. Only randomly owned private disposable `/tmp`
synthetic snapshot/lock files are saved; cleanup runs in `finally`. Tests compose
actual native SELECT source/parser, token plan, record, projector, memory store
and file CAS. They cover initial/full/empty rebuilds, full deletion, invalid
baseline zero activity, whole-corpus final withdrawal/drift, page appearance/
withdrawal, malformed/duplicate/cursor/stream failures, 1000/1001 records,
16 MiB overflow, competing winner/loser/fresh retry, cancellation before commit
and too-late terminal cancellation, real store write/rename failures, temporary
cleanup and missing/corrupt files. Genuine missing product module RED is retained.

There is no actual stage run, customer data/database/DDL/S3 write, new persistent
service, alias mutation or production full rebuild acceptance claim here.
