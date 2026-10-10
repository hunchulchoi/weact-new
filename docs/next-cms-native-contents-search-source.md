# CP182: SELECT-only native-owned search source

`NativeContentsSearchSource` fills the source gap left by CP108's deliberate
exclusion of all `wp:*` projections. It reads existing WordPress tables and the
custom content/category projection through an injected trusted reader. It does
not bootstrap WordPress, call WordPress functions, instantiate WP_Post, execute
shortcodes or render blocks. It remains dependent on the persisted native schema
and is not a complete removal of WordPress data ownership.

## API and identities

```php
$source = new Weact\NativeContentsSearchSource('weactnew_', $trustedReader);
$batch = $source->batch($afterDomainId, $limit, $asOfUtc);
```

The reader receives generated SQL and exact named parameters and must return
associative rows or throw on database errors. Prefixes are strictly validated.
There is no caller-supplied SQL endpoint. Queries are SELECT-only, with an
ascending content/domain ID cursor and a limit of 1–100. `nextCursor` is transport
state, not an exposed WordPress owner ID, timestamp, count or public version.
A supplied clock is trusted internal snapshot input, not a public query option.
Reader connection timeouts and read-only SQL privileges belong to the future
connection adapter.

Each document contains `id: content:UUID`, `publicId`, `projectionVersion`, `kind`,
`category`, `label`, `title`, `summary`, `bodyText`, the fixed relative URL
`/?content=UUID`, `publishedAt`, `modifiedAt`, `sourceIdentity`, `snapshotDigest`
and `digest`. Native IDs, authors, raw HTML, metadata and original source URLs
are excluded. Unknown imported publication dates stay null rather than becoming
an import/created timestamp. Source board/idx values retain their original
identity and do not become a synthetic chronology. The ascending transport
cursor does not change those facts.

`projectionVersion` is the numeric custom content-row version. It is **not** the
native CMS SHA256 CAS version. `snapshotDigest` hashes the complete current raw
owner/domain/metadata read receipt, including all bounded metadata. `digest`
hashes the emitted search document. Neither digest is a WordPress write token,
permission grant or proof that publication will remain unchanged later.

## Current public intersection

Both the custom projection and native post must currently be public: published
story/notice/report, no deleted projection, no future projection authority date,
native weact_story/publish, no password, and a valid nonfuture native publication
date. The author must equal the exact persisted `wp:post_author` value. The native
public UUID metadata must be unique both for that owner and across owners.

Classification follows the existing persisted CmsCategory precedence: explicit
board, original import reference, current source reference, then existing kind
fallback. Kind must agree with the projection. Editable provenance follows the
native branch of Contents::sourceColumns: current `_weact_source_url`; a cleared
or absent current source is null. Independent source_records are not promoted to
native authority or used to refill a cleared native reference. A present source
must match the existing board identity grammar. Native publication import flags
and dates are read without inventing WordPress hook/default behavior. Unknown
serialized critical values and ambiguous duplicate critical metadata fail safely.

The same selected owners and all raw receipt fields are read again before any
batch is returned. Withdrawal, deletion, identity drift, changed bodies, versions,
source references or even unused metadata abort the batch. Callers must recheck
publication again before a later index write or result publication.

## Bounds and plain text

SQL uses a bounded candidate window and outer CASE checks before transferring
body text or metadata JSON. The conservative entire-batch transfer budget is
8 MiB, including sixfold text and twelvefold metadata escape allowance plus
bounded row/metadata overhead. Metadata count, total bytes and largest value are
checked before JSON aggregation: 1,000 rows and 256 KiB raw metadata per owner.
Raw title/excerpt/body caps are 1,200 bytes, 64 KiB and 1 MiB. Raw domain text is
represented by SHA256 fingerprints, with the same length guards. The port also
rejects a returned serialized batch above 8 MiB. These are operational limits;
oversized data is refused rather than silently truncated or partially indexed.

Plain text reuses Contents projection after removing scripts/styles and shortcode
markers and preserving table-cell spacing. Titles, summaries and body text total
at most 256 KiB per search document. URL/image attributes are never converted into
network requests or grants. All readers use exact row schemas and strict UTF-8.

The SQL uses MariaDB JSON_ARRAYAGG with ordered metadata and window SUM. The
existing CP111 PDO reader deliberately validates only CP108-generated SQL and
will reject this new shape. This source is not wired to that reader, its CLI,
public search, a new index, alias, worker or deployment. A separately qualified
SELECT-only connection port is required before actual database use. SQL JSON
aggregation truncation or database errors must be propagated as safe failures.

## Qualification

Missing-module RED precedes the WP-free implementation. Pinned PHP/network-none
unit tests cover current public intersection, exact ownership, source identity,
unknown dates, bound/parameter guards, plaintext extraction, cursor order,
metadata and owner drift, full batch refusal and secret-free errors. They prove
no WordPress runtime is needed for this module. No actual database connection,
customer writes, storage calls, index writes, alias changes or cutover occurred
in this checkpoint. Real persisted-corpus qualification remains separate.
