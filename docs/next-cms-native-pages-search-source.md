# CP191: native fixed-page search documents without WordPress runtime

`NativePagesSearchSource` reads only the existing native `weact_page` owners for
`about`, `volunteer`, `donate` and `stories`. It complements the native
story/notice/report search adapter; it does not alter either existing adapter,
WordPress public APIs, an index or a search alias.

```php
$source = new Weact\NativePagesSearchSource($wordpressPrefix, $trustedReader);
$documents = $source->documents($asOf); // optional trusted internal UTC clock
```

The injected reader receives only the module's generated SELECT and named
bindings and must throw on SQL failures. It is not an arbitrary SQL endpoint.
No WordPress bootstrap, functions, `WP_Post`, credential access, PDO connection,
HTML rendering, shortcode execution, remote URL lookup or storage access occurs
inside the module. A dedicated PDO adapter is a separate checkpoint.

## Public read model

The source mirrors `PublicPageBridge`'s stored native owner rules: exact known
slug and `weact_page` type, `publish`, empty password, valid native GMT publication
date of year 1000 or later, and no future publication. Missing/private pages are
absent. Multiple currently public native owners of a canonical slug fail closed.
Normal indexed slug equality is paired with BINARY equality in both selection
and duplicate detection. Metadata is selected by exact indexed `post_id`, with
no metadata-key search or unrelated metadata scan.

The receipt includes all thirteen owner fields selected by `PublicPageBridge`
and all bounded raw metadata, including metadata unused in the display document.
It does not claim to fingerprint every column in `wp_posts`. A second public
SELECT rereads the selected native IDs and compares the entire ordered raw
receipt, including metadata and duplicate-owner count. Missing owners,
withdrawal, duplicate ownership or any raw change prevents emission. A completed
read is not authority for a later index write or future publication; no index
writer or cutover is implemented here.

Stored `_weact_cms_imported` accepts its known empty/`0`/`1` scalar forms. A marked
import with an absent/empty `_weact_source_published_at` retains `publishedAt:null`.
It does not use the import clock or modified date to fabricate publication time.
Non-imported pages use native GMT publication time. Invalid/ambiguous critical
metadata fails closed. Unknown serialized critical values, runtime metadata
filters and WordPress hooks are not emulated. UTC timestamps retain the existing
page bridge's second precision.

## Document contract

Each document has exactly:

- `id`: `page:<slug>`
- `page`: one of the four canonical slugs
- `label`: `위액트 안내`
- `title`, `summary`, `bodyText`: plain Korean-capable text
- `url`: generated `/?view=<slug>`
- `publishedAt`: original UTC timestamp or `null`
- `modifiedAt`: native UTC timestamp
- `snapshotDigest`: SHA-256 of the complete selected raw receipt
- `digest`: SHA-256 of the emitted document including `snapshotDigest`

There is no fabricated UUID, numeric projection version, native WordPress CAS
version, native post ID, author, raw HTML, metadata or external source URL field.
Results retain fixed slug order `about`, `volunteer`, `donate`, `stories`; the
order is a bounded transport contract, not publication chronology or relevance.

Text extraction removes script/style contents and shortcode markers, decodes
text entities, separates table cells/block boundaries and collapses whitespace.
Links and image attributes are not a navigation/media grant. Title transformation
retains the page bridge's rejection of multiline title output.

## Bounds and failures

Only a four-owner candidate window is selected. SQL measures sizes before
transferring text/metadata JSON, and CASE guards the entire batch using a
conservative JSON-escaping budget. Titles are at most 1,200 bytes, excerpts
64 KiB, raw bodies 1 MiB. Existing page metadata bounds remain 1,000 rows,
6 MiB combined key/value bytes, and 2 MiB per value. Metadata is aggregated in
native ID order and validated against its original count/bytes/largest value.
Invalid or truncated `JSON_ARRAYAGG` output fails; it is never silently repaired.

The returned raw batch is capped at 8 MiB, and each search document's combined
plain title/summary/body at 256 KiB. The conservative batch budget can reject an
otherwise valid page-bridge receipt, especially metadata with large escaped
values. This is an explicit operational bound, not a claim to accept every
possible native payload. No partial truncation is returned.

Unexpected row shapes, types, invalid UTF-8/dates/numbers, malformed metadata or
reader failures throw fixed `Search source unavailable`. A changed second
receipt throws fixed `Search source changed`; original SQL/error/credential or
customer payloads are not exposed.

## Qualification boundary

Pinned PHP 8.2 network-none tests run without WordPress or a database. They cover
all four slugs, public filtering, duplicate owners, exact original fields and
metadata rereads, future/unknown import dates, full raw drift, bounded SQL and
unique named bindings, plaintext extraction and failure safety. Actual MariaDB
query execution, PDO integration, index population and deployed search coverage
remain separate Root-owned qualifications. This checkpoint performs zero DB,
DDL, storage, customer or index writes.
