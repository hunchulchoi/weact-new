# CP225: standalone native search query dry-run

This unregistered CLI composes the private CP222 file snapshot store, CP224
native search service, CP223 ranker/reader, Nori query planner and current native
PDO contents/pages sources. It reads an existing generation and returns only
currently qualified public search items after verified transaction rollback.
It does not create/save a corpus, make a directory, bootstrap WordPress, enable
an API/search gate, change an index alias or write database/customer data/DDL/S3.

## Entry points

```text
php scripts/search/native-search-query-dry-run.php
```

Trusted embedding/tests define
`WEACT_NATIVE_SEARCH_QUERY_DRY_RUN_LIBRARY_ONLY=true` before requiring the file:

```php
NativeSearchQueryDryRun::execute(
    $privateEnvironment,
    $trustedPdoFactory,
    $optionalTrustedAnalyzerFactory,
    $optionalTrustedCancellationPredicate,
);
```

The PDO factory receives the private DSN, username, password and fixed PDO
options. The analyzer factory receives only the fixed configured endpoint and
must return an existing `Nori`. Defaults create real PDO and
`NativeNoriTransport`. These callbacks/cancellation seams are trusted internal
code, not CLI-supplied class names, source SQL or a public request API. Current
sources always use the actual native PDO adapters; there is no arbitrary source
reader factory or external query-selected storage path.

## Configuration guards

Required query-specific operator configuration:

- `WEACT_SEARCH_QUERY_DRY_RUN_ALLOW=1`
- `WEACT_SEARCH_ENDPOINT=http://opensearch-nori:9200` exactly
- `WEACT_ALLOW_STAGE_HTTP=1`
- `WEACT_SEARCH_QUERY`: raw query, validated and normalized by existing
  `SearchText::query` (at most 480 UTF-8 bytes/120 normalized scalars, no ASCII
  controls/DEL; native Unicode whitespace normalization)
- `WEACT_SEARCH_QUERY_PAGE`: canonical decimal `1..1000`, default `1` when absent
- `WEACT_SEARCH_QUERY_MODE`: exactly `results` or `suggest`, default `results`
- `WEACT_SEARCH_SNAPSHOT_DIRECTORY`: trusted operator-provisioned absolute
  private directory, subject to all CP222 ownership/permission/symlink guards

An explicitly empty page or mode is invalid. Query/page/mode validation runs
before PDO connection, Nori requests or file loading. The directory is not a
public query field. The tool never changes hostname configuration, accepts an
arbitrary analyzer origin or invents credentials/authentication headers.

The existing `NativeContentsSourceDryRun::config` scope guards remain in force:
explicit source dry-run allow, environment `staging`, data scope `weact-new`,
prefix `weactnew_`, exactly one explicit connection allow for remote
`stage.devfor.link` or internal `mariadb:3306`, and valid private credentials.
Its library-only constant is defined before requiring it, preventing its old
CLI main from running.

The complete additional source environment allowlist is
`WEACT_SEARCH_SOURCE_DRY_RUN_ALLOW`, `WEACT_SEARCH_SOURCE_REMOTE_ALLOW`,
`WEACT_SEARCH_SOURCE_INTERNAL_ALLOW`, `WEACT_SEARCH_SOURCE_ENVIRONMENT`,
`WEACT_DATA_SCOPE`, `WEACT_SEARCH_SOURCE_TABLE_PREFIX`,
`WEACT_SEARCH_SOURCE_DB_HOST`, `WEACT_SEARCH_SOURCE_DB_PORT`,
`WEACT_SEARCH_SOURCE_DB_NAME`, `WEACT_SEARCH_SOURCE_DB_USER`,
`WEACT_SEARCH_SOURCE_DB_PASSWORD`, `WEACT_SEARCH_SOURCE_LIMIT`,
`WEACT_SEARCH_SOURCE_MAX_BATCHES`, `WEACT_SEARCH_SOURCE_MAX_DOCUMENTS`.
The last three retain existing configuration validation but do not select query
SQL batches: the trusted reader/current source owns its existing query bounds.

## Read-only execution and output

1. Validate configuration/query and the CP222 trusted directory.
2. Create nonpersistent PDO with native prepares, exception mode, utf8mb4 and
   timeout 5. Verify nonpersistent readback (`false` or actual MySQL PDO `0`).
   Refuse an inherited transaction without rolling it back.
3. Set READ COMMITTED, READ ONLY and `max_statement_time=5`; begin the owned
   transaction. Read back active/read-only/isolation/deadline settings, exact
   row shape and cursor completion. If begin returns/throws ambiguously with
   an active transaction, attempt to roll back only that attempted owned one.
4. Use one UTC whole-second clock. CP224 prepares Nori query terms, invokes a
   zero-argument CP222 loader, validates/ranks the complete snapshot through
   CP223, and qualifies candidates with actual native current PDO sources.
   File corruption/missing files are failures, never fake empty generations.
   A deliberately stored valid empty generation legitimately returns no items.
5. Current missing, withdrawn or changed receipts are omitted before paging and
   `has_more` computation. Source/reader/analyzer failures produce no partial
   result. Stored document text never bypasses the current public projector.
6. Re-verify transaction settings, roll back, verify closure, then return.
   There is no COMMIT. No success receipt is returned if cleanup fails.

Success stdout is one JSON envelope with exact keys `summary` and `receipt`.
Summary contains fixed checkpoint/source/result labels, dry-run/zero-write and
WordPress-bootstrap flags, loaded record count, returned item count, term count
and `transactionClosed:true`. It does not contain source/index IDs, digest,
DSN, credentials, raw analyzer token payload or document data.

Receipt preserves the existing native five-key search contract:
`query`, `items`, `page`, `has_more`, `terms`. Each public item has only
`title`, `excerpt`, `label`, canonical local `url`, escaped `title_html` and
`excerpt_html`. Public query terms and UUIDs inherent in canonical result URLs
are part of that public contract; internal stable IDs, owner metadata, source
URLs, digests and raw token transport payloads are not emitted. Highlights use
the existing escaped `<mark>` grammar. This tool is a trusted diagnostic, not a
new public HTML endpoint.

Failure stdout is only `{"result":"FAIL","phase":"<fixed phase>"}` and exit
1. Phases are configuration, connection, transaction, analysis, storage,
recheck or cleanup. Handled exceptions become `Search query dry-run unavailable`
with no previous/raw cause. No partly prepared receipt, SQL, path or credentials
are printed on failure. Existing Nori and bounded snapshot/source/reader
response limits remain unchanged, including the reader's 512 KiB receipt cap.

## Limits and qualification boundary

The module uses a fixed 300-second monotonic cooperative budget around
connection, settings, analysis/service, snapshot loading, current sources and
final cleanup. A trusted cancellation predicate must return exactly `false`
to continue. The CLI installs SIGINT/SIGTERM handlers only when the runtime
supports PCNTL; the pinned PHP image does not provide it. Synchronous service
and filesystem calls cannot be hard-preempted by these checkpoints. Existing
per-SQL five-second and Nori per-request three-second limits remain separate.
Blocked injected callbacks, OS I/O or rollback are not a hard bounded-runtime
guarantee. No receipt is returned after observed cancellation/expiry.

Read-only query execution requires an existing operator-provisioned private
snapshot **and permanent private lock**. The shared store path opens that lock
for reading and refuses a missing lock; it does not create a lock or rewrite a
snapshot. The store's separate exclusive save path is never called by this CLI.
OS-managed read-access timestamps are not application index writes. The
directory remains subject to CP222's trusted same-UID/ancestor namespace and
filesystem durability limits; actual read-only mount qualification is the
separate CP228 store checkpoint.

READ COMMITTED plus one clock is not a global immutable corpus snapshot.
Native source two-read fences apply to each lookup; withdrawal after a final
lookup still requires current authorization when a later request is served.
CP223 implements the documented pinned ranking subset and stable original-ID
ties, not universal Relevanssi equivalence or a new event/version/CAS protocol.
This checkpoint does not switch current CMS search, prove HTTP acceptance or
activate an independent persistent search service.

## Offline evidence

The pinned PHP 8.2 qualification runs with `--network none`, read-only source
bind and the default heap. It reuses the typed PDO fixture but composes actual
current native sources, trusted Nori transport, token plans/records, file
snapshot store, service and ranker/reader. Synthetic files live in a private
temporary directory cleaned in `finally`; no remote credentials/data are used.

Tests include genuine missing-module RED; invalid query/configuration priority
with zero connection/analyzer/lock activity; mixed content/page results;
withdrawn/stale omission; canonical typed bindings and a shared clock;
results/suggest/paging/defaults; safe output shape; unchanged snapshot bytes;
valid empty versus corrupt/deleted files; analyzer/cancellation failures;
inherited and ambiguous owned transactions; initial/late read-only/deadline
settings; PDO source failure and rollback failure with no partial output; and
the expired monotonic guard without a five-minute sleep.
