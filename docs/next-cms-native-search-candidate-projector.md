# CP202: current native search candidate projection

`NativeSearchCandidateProjector` is a standalone, WordPress-runtime-free module
for qualifying an ordered list of indexed candidates against current sources.
It does not query an index, register an endpoint, change Relevanssi, publish
documents, grant permissions, or write to the database or storage.

## API

```php
$projector = new Weact\NativeSearchCandidateProjector(
    [$nativePdoContentsSource, 'current'],
    [$nativePdoPagesSource, 'documents'],
);
$visible = $projector->project([
    ['id' => 'content:abcdef12-1234-4234-8234-000000000001',
     'digest' => $storedContentDigest],
    ['id' => 'page:about', 'digest' => $storedPageDigest],
], $trustedUtcClock);
```

Each candidate has exactly `id` and `digest`; no cached title, excerpt, URL, body,
score, native owner ID or claimed publication grant is accepted. IDs are
`content:<lowercase generic UUID>` or `page:about|volunteer|donate|stories`.
The digest is 64 lowercase hexadecimal characters. The candidate list permits
0–100 unique identities; invalid input throws `DomainException` with the fixed
message `Invalid search candidates` before either callback runs. An empty list
returns an empty list without calling a source.

The callbacks are trusted server-side current sources. Contents receive the
requested UUIDs and a UTC `DateTimeImmutable`; pages receive the same clock and
return their current canonical four-page subset. Only required source kinds are
called. The module accepts the native sources' exact DTO schemas, checks known
classifications and fixed relative public URLs, and recomputes each document's
canonical `digest`. It validates `snapshotDigest` as an opaque raw-source digest,
not as a CAS version or a caller-supplied permission.

Contents retain `projectionVersion` as the domain projection's positive safe
integer. That field is not a WordPress CAS version. Pages have no invented UUID
or version. Null publication dates remain null. Content timestamps permit the
native source's six-digit microseconds; page timestamps use UTC seconds.
Publication timestamps later than the supplied clock are rejected.

## Inclusion and failure

- An initially missing or withdrawn current document is omitted.
- A changed current `digest` is omitted, including changes to title/body,
  projection version, original source identity, dates or raw snapshot digest.
- A matching candidate returns only the exact canonical current DTO. The mixed
  contents/page candidate order is preserved without sorting or rebasing.
- An exception, malformed document, duplicate/unrequested content owner, broken
  source ordering or budget failure throws `RuntimeException` with the fixed
  message `Search candidate projection unavailable`. The exception has no raw
  cause attached, and no partial list is returned, including when pages fail
  after contents have been read.

Content sources must return the requested relative order; pages must return
their canonical `about`, `volunteer`, `donate`, `stories` order. All current page
records are validated, including records not requested by the candidate list.
Unknown/private fields and foreign URLs are refused. Original board/idx identity
is preserved without returning the legacy source URL.

The combined current receipts have an 8 MiB conservative JSON-encoded budget.
Every document has the native 256 KiB combined title/summary/body bound, with
title ≤1200 bytes and summary ≤64 KiB. UTF-8 must be valid. Titles and content
text reject ASCII controls; page summary/body permit only LF, TAB and CR among
ASCII controls. These are plain text, including literal angle brackets, and
must be escaped when rendered. No HTML execution, URL fetch or media grant is
introduced.

The current `NativePagesSearchSource::plain` implementation collapses whitespace
to spaces. The projector accepts that actual exact receipt. Its broader
LF/TAB/CR page-text contract is separately qualified with typed fixtures; it
does not claim that the current source emits multiline text or change that
source's extraction behavior.

## Limits of the receipt

This module owns neither PDO credentials nor a database transaction. Callbacks
must preserve the native sources' existing SELECT-only execution, bounded
transport, SQL deadlines and full raw two-read visibility fences. PHP callable
execution itself cannot be preempted here. The offline 100-candidate boundary
test is not a claim of qualified remote SQL performance for that size.

The common clock and even a shared READ COMMITTED transaction do not create a
single immutable corpus snapshot. A document can change after its source's
final read, including while the other source is read. These are current source
receipts; an eventual writer or serving integration must define its own final
freshness boundary. This checkpoint does not connect the module to production
search, autocomplete counts, an index alias or serving routes. The result count
describes only surviving input candidates, not the complete corpus total.

## Offline evidence

`tests/test_native_search_candidate_projector.py` runs the PHP harness in the
pinned PHP 8.2 WordPress image with `--network none` and a read-only source bind.
There is no WordPress bootstrap, database connection, real index, customer write
or storage operation. Tests include missing-module RED, page-text RED, strict
candidate/DTO bounds, changed digest omission, original mixed order, late source
failure, source withdrawal/races and actual `NativeContentsSearchSource::current`
plus `NativePagesSearchSource::documents` synthetic SELECT-reader integration.
