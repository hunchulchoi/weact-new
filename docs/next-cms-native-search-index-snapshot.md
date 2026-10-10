# CP207: bounded native index snapshots in memory

`NativeSearchIndexSnapshot` implements a storage contract for validated native
search records. It stores one current generation in process memory. It does not
write to a database, persistent search service, index alias, bucket or disk, and
does not register a WordPress runtime route or change a search gate.

## API

```php
$index = new Weact\NativeSearchIndexSnapshot();
$generation = $index->replace($records); // complete corpus replacement
$generation = $index->upsert($changedRecords); // replace matching IDs/add new IDs
$generation = $index->remove($withdrawnIds); // remove only named IDs
$generation = $index->snapshot();
```

All four methods return the exact shape:

```text
{generation: lowercase SHA256, recordCount: integer,
 totalBytes: integer, records: list of complete CP203 records}
```

Records are sorted by their original stable ID using byte string order. IDs
remain `content:<lowercase generic UUID>` and `page:about|volunteer|donate|stories`.
No title, source identity, token, term count, document field or null date is
discarded or fabricated. Pages do not gain fake UUIDs or versions. The domain
`projectionVersion` in a content document remains distinct from native CAS.

The generation is SHA256 over `native-search-memory-v1\n`, then each sorted ID,
a NUL separator, its validated `recordDigest`, and a newline. Consequently the
same corpus has the same generation regardless of replacement/input order.
The empty corpus also has a deterministic generation.

## Validation and atomic changes

Every incoming record has the exact CP203 keys in canonical order. Its original
plan is reconstructed from `document`, source/snapshot digests, token strings
and plan digest, and passed through `NativeSearchIndexRecord::fromPlan` again.
The entire reconstructed record must be strictly equal to the submitted record,
including ID, raw document, tokens, term multiplicity/order and record digest.
Re-signing a tampered record alone cannot bypass this check.

Input lists reject duplicate IDs, including identical duplicates. Removal lists
reject duplicates and malformed IDs as well. Invalid input, malformed records,
corpus overflow and byte overflow throw the fixed `RuntimeException` message
`Search index snapshot unavailable`, without attaching the original cause.
The previous complete generation remains unchanged. There is no partial update
or silent truncation. A valid empty replacement clears the corpus. Empty
upsert/remove operations are no-ops; removing an absent valid ID is a no-op.

An identical retry of replace/upsert/remove returns the same generation. This
is deterministic local idempotence, not a distributed mutation receipt or CAS
protocol. A changed record at the same ID is an actual replacement and changes
the generation.

## Value isolation and bounds

The current corpus permits at most **1000 records and 16 MiB**. `totalBytes` is
the sum of complete records encoded with JSON_UNESCAPED_UNICODE and
JSON_UNESCAPED_SLASHES, matching CP203 serialization. CP203's individual record,
document, token and term bounds also remain in force. Both the incoming batch
and the final upsert union must fit. Removal input is also bounded to 1000 IDs.

Verified records are detached through a bounded canonical JSON round trip before
storage. PHP arrays can contain nested references; a simple array assignment
would retain such references and let a caller alter the stored generation.
Detachment preserves all canonical scalar values, integer types and key order
while preventing that aliasing. Snapshots are returned by value. Previously
returned arrays remain unchanged after a later operation; callers can keep them
without the module maintaining unbounded internal generation history.

The original 64 MiB logical proposal exhausted the pinned PHP runtime's default
128 MiB heap during a near-cap replacement with retained generations. The actual
OOM evidence is retained. The product bound was reduced to 16 MiB, and boundary
tests now retain two distinct near-cap generations plus caller inputs under the
unchanged default 128 MiB heap. The runner does not increase `memory_limit`.
This is an encoded corpus bound, not an exact PHP heap allocation guarantee.
Arbitrarily many caller-retained snapshots, unrelated process allocations or
resource exhaustion are not covered by atomic-input failure guarantees. The
actual 659-document corpus/token byte size still requires separate measurement;
this checkpoint does not assert that any corpus fits without measuring it.

## Current visibility remains separate

Stored records are immutable receipts of previously read source data, not
publication permission. Before serving any candidate, compose the current
source callbacks through `NativeSearchCandidateProjector` (CP202), using stable
IDs and the document's source digest. Missing or changed current documents must
not be served from this snapshot. This module neither performs that online
check nor connects to production search/autocomplete.

This checkpoint implements memory storage only. Persistent full replacement,
incremental indexing, aliases, concurrency between processes and production
cutover remain separate work. There are no database/index/customer/DDL/storage
writes in the qualification.

## Offline qualification

`tests/test_native_search_index_snapshot.py` executes the native PHP harness in
the pinned PHP 8.2 image, with `--network none` and a read-only repository bind.
Tests cover actual missing-module RED, the reproduced 64 MiB/default-heap OOM,
16 MiB rejection RED, real CP203 record reconstruction, full replacement,
upsert/remove/idempotent retries, duplicate and forged records, prior-generation
conservation, nested input/output references, canonical order, 1000/1001 records,
union/byte overflow and two retained near-cap generations at the default heap.
No analyzer, WordPress bootstrap, credentials, database or persistent index is
used.
