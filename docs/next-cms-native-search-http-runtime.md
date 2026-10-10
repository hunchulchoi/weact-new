# CP237: independent HTTP request lifecycle

`Weact\NativeSearchHttpRuntime::handle(method, encodedPairs, trustedEnv,
trustedPdoFactory, trustedAnalyzerFactory = null, trustedCancel = null)` returns
exactly the controller's `{status, headers, body}` response. It does not register
an endpoint, start a listener, activate an index, or replace Relevanssi. This
checkpoint qualifies offline composition; it is not actual HTTP acceptance.

## Request and ownership boundaries

`NativeSearchHttpController::preflight()` shares the existing raw encoded-pair
parser. Only GET is accepted; HEAD returns 405 with no body, and malformed,
duplicate, unknown or noncanonical parameters return 400 before environment,
PDO, analyzer, cancellation callback or file access. The valid parsed shape is
`{query, page, mode}`; default mode remains `suggest`. `complete()` shares the
strict native five-field public receipt and safe highlighting validation.
Existing controller behavior is unchanged.

Only embedding code supplies environment, factories and cancellation. Public
query parameters cannot select an endpoint, SQL, credentials, scope or path.
The config library is loaded only from a fixed repository-relative scripts
location or `/workspace/scripts/search/native-contents-source-dry-run.php`;
missing installed dependencies are not resolved through environment paths.
A valid request requires `WEACT_SEARCH_HTTP_RUNTIME_ALLOW=1`, the existing
`WEACT_SEARCH_SOURCE_DRY_RUN_ALLOW=1`, staging environment, data scope
`weact-new`, table prefix `weactnew_`, and exactly one explicit database mode:
remote `stage.devfor.link` or internal `mariadb:3306`. Existing source config
validates database name, port and credentials. The analyzer is exactly
`WEACT_SEARCH_ENDPOINT=http://opensearch-nori:9200` with
`WEACT_ALLOW_STAGE_HTTP=1`. `WEACT_SEARCH_SNAPSHOT_DIRECTORY` is a trusted
operator setting, never a request input. No environment/DSN/cause is returned.

## Actual composition and cleanup

The runtime uses `NativeSearchFileSnapshotStore::load()` with its existing
shared `rb` lock, actual native PDO contents/pages sources, the current-source
candidate projector, native index reader, Nori and search service. The private
snapshot and lock must already exist with their strict owner/permission checks.
Missing, corrupt or inaccessible files produce 503, never an invented empty
result, repaired file, mkdir, save or created lock. A deliberately stored valid
empty generation can yield a real empty response.

The private PDO is nonpersistent (readback must be boolean false or integer 0),
uses native prepares and UTF-8 source validation, and verifies READ COMMITTED,
READ ONLY and `max_statement_time=5` inside an owned transaction before and after
search. Statements close cursors with errors failing closed. Inherited
transactions are refused before session changes and are never rolled back.
An ambiguous begin failure which nevertheless opens a transaction is rolled
back. A disappeared transaction, rollback error, settings drift or cleanup
cancellation suppresses even a fully computed successful response with generic
503. The public receipt is completed only after rollback succeeds and
`inTransaction()` is false. Analyzer query-limit errors preserve the existing
400 contract after verified cleanup; backend failures remain 503.

All responses retain private/no-store, nosniff and noindex headers. HEAD has
neither content type nor body length. The source/raw index IDs, digests, SQL,
paths, cause messages and secrets are not added to public receipts.

## Timing and authority limits

The request has a 15-second monotonic cooperative budget checked before and
after major callbacks, source reads, analysis, storage, settings validation,
cleanup and response completion. Cancellation must return exactly false to
continue; errors and other values fail closed. The final boundary checks time
after cancellation too. PDO statements have their separate five-second bound;
Nori requests retain their separate three-second bound.

Synchronous third-party factories, PDO calls, filesystem operations and trusted
callbacks cannot be hard-preempted by this PHP module. They may block beyond
the request budget before control returns, at which point the result is
suppressed. This is not a universal 15-second wall-clock return guarantee.
Verified READ COMMITTED and a shared UTC clock are not a global source snapshot
or cross-system CAS. Each native source checks its current raw receipt twice;
current missing/digest-changed candidates are excluded by the projector. The
result can be revoked again after its final read. File integrity is not a
publication grant. No writes, DDL, WordPress bootstrap or runtime registration
are introduced.

## Offline evidence

The dedicated PHP fixture runs in the pinned PHP 8.2 image with network disabled,
using typed PDO ports, actual source/service/controller classes, real Nori
transport parsing and disposable synthetic private filesystem state. It covers
preflight priority, native connection options and bindings, source withdrawal,
raw-read races, initial/late settings errors, inherited/ambiguous transactions,
rollback failures, cancellation, a real elapsed 15-second final boundary,
missing/corrupt snapshots and conserved file bytes. Customer accounts, data,
remote databases, S3 and active indexes are not used.
