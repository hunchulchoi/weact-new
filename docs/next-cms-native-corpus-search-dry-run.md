# CP194: summary-only native public corpus dry-run

`scripts/search/native-corpus-source-dry-run.php` reads the native public
story/notice/report intersection and the four canonical native 안내 pages using
one private, nonpersistent PDO connection and one read-only transaction. It
requires the existing tool's library-only guard before importing its public
configuration validator; the original dry-run CLI and all source modules remain
unchanged.

It does not bootstrap WordPress, run a public API, populate an index, change an
alias or perform customer/DDL/storage writes. It emits counts and a digest,
never document payloads, titles, IDs, native rows, URLs, DSNs or credentials.

## Configuration and invocation

Use the existing search tool image containing `pdo_mysql`, read-only source
mounts and nonroot execution. The environment contract is unchanged:

- `WEACT_SEARCH_SOURCE_DRY_RUN_ALLOW=1`
- `WEACT_SEARCH_SOURCE_ENVIRONMENT=staging`
- `WEACT_DATA_SCOPE=weact-new`
- `WEACT_SEARCH_SOURCE_TABLE_PREFIX=weactnew_`
- exactly one of `WEACT_SEARCH_SOURCE_REMOTE_ALLOW=1` or
  `WEACT_SEARCH_SOURCE_INTERNAL_ALLOW=1`
- remote host exactly `stage.devfor.link`, or explicitly approved internal host
  exactly `mariadb` on port 3306
- existing `WEACT_SEARCH_SOURCE_DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD`
- optional existing `WEACT_SEARCH_SOURCE_LIMIT`, `MAX_BATCHES`, `MAX_DOCUMENTS`

The last three connection names also carry the full `WEACT_SEARCH_SOURCE_`
prefix. `MAX_DOCUMENTS` bounds the combined contents and pages count, not only
contents. Connection values stay in process memory; callers must supply them
through their private environment transport and must not record them in logs.
Root owns real credentials and actual stage execution.

The public test seam is
`NativeCorpusSourceDryRun::execute($env, $trustedPdoFactory): array`.
Define `WEACT_NATIVE_CORPUS_SEARCH_DRY_RUN_LIBRARY_ONLY` before importing the new
script to use that seam without running its CLI. It is not a network endpoint
and does not expose a raw SQL API.

## Transaction and source flow

The PDO constructor receives nonpersistent/exception/native-prepare options,
UTF-8 MB4 and a five-second connection timeout. Nonpersistent mode is verified
with the actual PDO boolean/integer representation. A preexisting transaction
is refused without rolling back somebody else's transaction.

The tool sets READ COMMITTED, transaction READ ONLY, and
`max_statement_time=5`, begins its own transaction, then checks actual active,
read-only, isolation and statement-limit session state. It creates one trusted
UTC whole-second clock. Contents are consumed in bounded cursor batches through
`NativePdoContentsSearchSource`; then `NativePdoPagesSearchSource::documents`
receives the same clock and PDO connection. Both sources retain their existing
public-owner and full-raw current receipt checks.

The final session state is checked again. Every owned success/failure path
attempts rollback and verifies the transaction is closed. A failed source,
session read, cursor cleanup or rollback discards the summary and fails closed.
There is no COMMIT. Per-statement five-second limits are not a five-second
whole-corpus deadline; batch/document limits bound the complete iteration.

READ COMMITTED does not produce a single immutable database snapshot across the
whole corpus. The shared transaction/clock and individual source fences must not
be presented as global atomic publication authority or later index-write
permission. `complete:true` means all bounded iterations finished, not that the
corpus remained unchanged after every completed read.
Withdrawal of an already processed earlier batch is outside that batch's final
read fence. An index writer or serving path must revalidate current publication
authority before writing or exposing those documents.

## Summary contract

On success, stdout is one JSON object with checkpoint/source/result, dry-run and
completion flags, `wordPressBootstrap:false`, zero `indexWrites`,
`customerWrites`, `ddlWrites`, and:

- `contentsCount`, `pagesCount`, combined `documentCount`
- `unknownDateCounts: {contents, pages, total}`
- `sourceIdentityCount` from content provenance only
- `batches` for the content cursor loop, including a terminal empty batch when
  the previous batch filled its limit exactly
- `aggregateDigest`, a lowercase SHA-256
- `transactionClosed:true`

The digest consumes `content<TAB><document digest><LF>` for each content and
`page<TAB><document digest><LF>` for each canonical page. Stable page identities
stay `page:<slug>` inside their source; the tool creates no fake UUID or CAS
version. Document payloads are released between content batches.

A zero content or page count is legitimate when its public source is empty or
private. The tool does not force synthetic documents or require four public
pages. For an entirely empty corpus, the aggregate is SHA-256 of the empty
string.

On failure, stdout contains only `{"result":"FAIL","phase":"<fixed phase>"}`
and exits 1. The phase is one of configuration, connection, transaction,
contents, pages or cleanup; original exception messages are never emitted.

## Offline qualification

Pinned PHP 8.2 network-none tests use typed PDO/statement subclasses while
executing both real source adapters and their actual generated SELECTs. They
cover combined/one-sided/empty sources, current raw receipt changes, namespace
aggregation, identical source clock, binding types, private output, source and
session errors, initial/final READ ONLY and statement-limit checks, refusal of
persistent/foreign transactions, limits and rollback failures. CLI tests prove
configuration-denied sanitized output, including supplied synthetic secrets.

Actual MariaDB, stage corpus counts, read-only session behavior and driver
representation remain separate Root-run qualifications. Offline passing results
are not a claim of deployed search coverage or index population.
