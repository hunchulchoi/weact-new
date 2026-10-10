# CP210: native corpus index preparation dry-run

This standalone tool connects the existing native SELECT sources, Nori token
plans, validated index records, current candidate qualification and memory index
snapshots. It prepares a generation in RAM and prints a summary after verified
rollback. It does not persist an index, change an alias, bootstrap WordPress,
write files/customer data/DDL, or enable production search or indexing.

## Entry points and guards

CLI: `php scripts/search/native-index-prepare-dry-run.php`.

For trusted embedding/tests, first define
`WEACT_NATIVE_INDEX_PREPARE_DRY_RUN_LIBRARY_ONLY=true`, then require the file and
call:

```php
NativeIndexPrepareDryRun::execute(
    $privateEnvironment,
    $trustedPdoFactory,
    $trustedSourceFactoryOrNull,
    $trustedAnalyzerFactoryOrNull,
    $trustedShouldStopOrNull,
);
```

The PDO factory receives the private DSN, username, password and fixed PDO
options. The source factory receives the owned PDO and validated table prefix,
and returns exactly the trusted callbacks `contentsBatch`, `contentsCurrent`,
`pagesDocuments`. Defaults construct the existing `NativePdoContentsSearchSource`
and `NativePdoPagesSearchSource`; the current callback feeds CP202. The analyzer
factory receives the fixed endpoint and must return an existing `Nori` instance.
Defaults use `NativeNoriTransport`. Factories and the boolean cancellation
predicate are internal test/embedding seams, not environment-supplied classes,
SQL, URLs, document inputs or analyzer configuration.

The existing `NativeContentsSourceDryRun::config` guards remain in force. Its
library-only constant is defined before loading it, so its old CLI cannot run.
Required preparation configuration is:

- `WEACT_SEARCH_INDEX_PREPARE_DRY_RUN_ALLOW=1`
- `WEACT_SEARCH_ENDPOINT=http://opensearch-nori:9200` exactly, without a trailing
  slash, credentials, extra path/query, or an arbitrary replacement origin
- `WEACT_ALLOW_STAGE_HTTP=1`
- Existing source dry-run allow, environment `staging`, data scope `weact-new`,
  table prefix `weactnew_`, and exactly one source connection opt-in: remote
  `stage.devfor.link` or internal `mariadb` on port 3306

The complete source environment allowlist remains:
`WEACT_SEARCH_SOURCE_DRY_RUN_ALLOW`, `WEACT_SEARCH_SOURCE_REMOTE_ALLOW`,
`WEACT_SEARCH_SOURCE_INTERNAL_ALLOW`, `WEACT_SEARCH_SOURCE_ENVIRONMENT`,
`WEACT_DATA_SCOPE`, `WEACT_SEARCH_SOURCE_TABLE_PREFIX`,
`WEACT_SEARCH_SOURCE_DB_HOST`, `WEACT_SEARCH_SOURCE_DB_PORT`,
`WEACT_SEARCH_SOURCE_DB_NAME`, `WEACT_SEARCH_SOURCE_DB_USER`,
`WEACT_SEARCH_SOURCE_DB_PASSWORD`, `WEACT_SEARCH_SOURCE_LIMIT`,
`WEACT_SEARCH_SOURCE_MAX_BATCHES`, `WEACT_SEARCH_SOURCE_MAX_DOCUMENTS`.
Connection information stays private and is never returned. The tool does not
invent credentials or analyzer authentication headers. Invalid configuration
fails before connecting.

## Execution

1. Create nonpersistent PDO with native prepares, exception mode, utf8mb4 and
   timeout 5. Verify nonpersistent readback (`false` or actual PDO mysql `0`).
2. Refuse an inherited transaction. Set READ COMMITTED, READ ONLY and session
   `max_statement_time=5`, begin the owned transaction, and read back all settings,
   including active transaction and the exact five-second statement limit.
3. Fix one UTC whole-second clock. Stream native content batches using the
   existing source cursor; read the canonical fixed-page subset with the same
   clock. Zero public content/pages are legitimate, not replaced by fake data.
4. For each document, construct Nori/`NativeSearchTokenPlan`, prepare tokens,
   reconstruct a CP203 index record, and release the analyzer. A Nori memo lives
   only for that document, rather than growing across the corpus. Existing
   analyzer input/response bounds and three-second request deadline are retained.
5. After analyzing each batch, CP202 calls the current contents or page source.
   The entire returned current document list must strictly equal the original
   batch. Missing, withdrawn, changed or failed receipts fail the whole dry-run;
   no partly prepared summary is returned. Only then upsert the batch into CP207.
6. Re-verify transaction settings, produce a private summary, rollback, verify
   transaction closure, and return that summary. There is no COMMIT.

Stable original identities, all source fields, null original publication dates
and projection versions remain in validated memory records. No native CAS or
page UUID is invented. A duplicate identity across batches fails the whole run.
The effective document bound is `min(configured maxDocuments, 1000)`; exceeding
it fails instead of truncating. CP207's 16 MiB encoded record limit remains in
force, as do source batch/row and CP203 plan/record bounds. Existing maximum batch
count and 1–100 batch size configuration remain unchanged. The default pinned
128 MiB PHP heap is not increased. This is not a universal heap allocation
guarantee for arbitrary surrounding code or caller-retained data.

## Output and freshness limits

Success stdout is one JSON summary with fixed checkpoint/source/result labels,
dry-run/completeness and zero-write flags, content/page/document counts, unknown
date counts by namespace, source identity count, batches, token occurrences,
term-entry count, token bytes, complete record bytes, generation digest and
verified transaction closure. `termCount` sums per-document/per-field term
entries; it is not a global unique vocabulary count. No document IDs, titles,
body text, source/public URLs, raw records, SQL, DSN or credentials are emitted.
Failure stdout is only `{"result":"FAIL","phase":"<fixed phase>"}` with exit 1.
The library uses a fixed sanitized exception without the original cause and
prints nothing. No summary is emitted until cleanup succeeds.

READ COMMITTED plus a common clock is not an immutable snapshot of the entire
corpus. Each source retains its full raw two-read fence, and each analyzed batch
gets a subsequent current-source check. An earlier batch may change after that
check while later batches are processed. Before actual serving, CP202 current
qualification is still required. This tool is preparation only: a successful
generation is not publication authority or evidence of persistent/full or
incremental index cutover. The actual full 659-document preparation remains a
separate qualification; offline fixtures do not claim that corpus fits the
record or execution budget.

## Cancellation and time

A fixed monotonic 300-second execution budget is checked between connection,
source, analysis, recheck, storage and cleanup boundaries. SQL statements retain
their five-second server limit and cURL analyzer requests retain their existing
three-second limit. These checkpoints reject late completion; they do not
preempt an arbitrary trusted PHP callback or prove a hard 300-second process
exit while an operation/rollback is blocked. A trusted cooperative stop predicate
causes failure and rollback before any summary.

Where `pcntl_signal` and `pcntl_async_signals` are installed, CLI SIGINT/SIGTERM
set the cooperative stop flag. The pinned PHP image has neither function; no
signal-handler proof is claimed there. A hard process kill emits no PASS and
depends on database connection termination/server rollback, not a verified
program-level finally receipt. The caller must treat termination/missing output
as failure. This checkpoint does not modify the tool image or signal runtime.

## Offline qualification

The pinned native PHP/Python tests run with `--network none` and a read-only
repository bind. The existing typed corpus PDO fixture is reused privately;
native PDO source classes, Nori transport with a bounded private wire double,
token plan, record, projector and snapshot are real production classes. Tests
cover meaningful missing-module RED; expected generation/counts; zero corpus;
source cursor/native current separation; late contents/page withdrawal/change;
duplicate/unknown inputs; query/session/native-prepare/cursor/rollback failures;
cooperative cancellation; expired monotonic check; source/analyzer seam refusal;
1001 corpus and actual 16 MiB memory-store overflow; and strict configuration
failure stdout without supplied synthetic secrets. This is not actual network,
database, persistent indexing or search-serving qualification.
