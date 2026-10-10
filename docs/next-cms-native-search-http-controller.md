# Independent search HTTP boundary (CP231)

## Product scope

`NativeSearchHttpController` is an actual unregistered adapter over the trusted
`NativeSearchService`. It calls the existing query planner, validated loaded
generation, pinned ranking policy, and current candidate projector. It does not
register a WordPress/Next route, activate the independent serving gate, select an
index path or database, replace Relevanssi, or create any customer/index data.
Ranking equivalence limitations from CP221/223 still apply.

```php
$controller = new Weact\NativeSearchHttpController($trustedService);
$response = $controller->handle('GET', [
    ['q', urlencode('구조 소식')],
    ['page', '1'],
    ['mode', 'results'],
]);
// ['status' => int, 'headers' => array<string,string>, 'body' => array|null]
```

The future host owns parsing its original raw query into ordered encoded
`[key,value]` tuples, splitting before form decoding. It must retain duplicates,
empty values and original encoded keys. `parse_str`, merged request parameters,
JSON bodies, or decoded associative query maps lose this proof and are not an
accepted port. No host or configuration activation is part of this checkpoint.

## Request and error contract

- GET only; HEAD returns empty 405 without touching the service. Other methods
  return safe 405 with `Allow: GET`, before query processing.
- Exact literal keys `q`, optional `page`, optional `mode`; one to three list
  tuples, no duplicate/unknown/encoded-alias key, no nested tuple or array value.
  Aggregate original encoded pair size is at most 4096 bytes.
- `q` is required. Form decoding permits `+`/valid percent octets and original
  UTF-8 text, then the actual `SearchText::query` checks at most 480 original
  decoded bytes, 120 normalized Unicode characters, valid UTF-8 and no ASCII
  controls/DEL. Whitespace normalization matches the native planner. Literal
  `&` or fragment delimiter `#` must be percent encoded as data in a raw value.
- `page` defaults to `1`, canonical literal decimal 1–1000. Percent-encoded
  digits, leading zeros, signs, fractions and exponents are refused.
- `mode` defaults to `suggest`, matching registered `CmsSearch::rest`; exact
  `suggest`/`results` only. Suggest has six items, results has 24. Suggest accepts
  page 1–1000 as the existing service does, but its candidate offset remains 0.
- Structural/request validation finishes before loader/analyzer calls. Valid
  planner term overflow is a safe 400 after analysis; analyzer, corrupt/missing
  generation, source and projection failures are generic 503. No fabricated
  empty-success fallback or partial result is returned.
- Errors retain native-style `code`, Korean `message`, `data.status`, with fixed
  `weact_search_query` or `weact_search_unavailable`. Throwable messages/causes,
  SQL, paths and raw records are never returned.

## Response and serving authority

Successful body has exactly native five fields `query`, `items`, `page`,
`has_more`, `terms`. Each item has exactly `title`, `excerpt`, `label`, `url`,
`title_html`, `excerpt_html`. The boundary independently validates normalized
query/page, booleans, list limits, unique bounded terms and destinations,
1200-byte title, 728-byte/182-character excerpt, known Korean labels, and exact
current local CMS URLs. Arbitrary external URLs and indexed metadata are refused.
Highlights must equal the actual `SearchText::highlight` output for the plain
text and terms; attributes, other tags or mismatched plain text cannot pass.
Consumers must continue using the existing safe segment decoder/React marks;
the native highlight fields are not permission to insert arbitrary HTML.

All responses use `Cache-Control: private, no-store`, `nosniff`, and
`X-Robots-Tag: noindex, nofollow, noarchive`; no Set-Cookie or Location. Like the
existing native and Next anonymous search, no Cookie/Authorization request
parameter or forwarding exists and no Cookie-dependent `Vary` is invented.
Nonempty JSON responses declare UTF-8 and length of PHP's default
`json_encode($body, JSON_THROW_ON_ERROR)`, capped at 512 KiB. **A future emitter
must emit that exact encoding** or recompute length for its own verified bytes;
it must not retain this length while changing JSON escaping. HEAD has no body,
Content-Type or Content-Length.

Current projection is performed before page counts, so withdrawn or changed
ranked candidates do not inflate autocomplete, `has_more`, or page rows. This
is not a cross-source database snapshot or a durable serving grant: publication
may change after the last current read. No new HTTP wall-clock deadline is
claimed by this synchronous pure PHP module; trusted source/analyzer ports and
the eventual host own network deadlines. Existing corpus/query/response budgets
remain enforced by the actual service components.

## Offline proof

Pinned PHP tests create only a disposable private container `/tmp` snapshot
fixture, provision its private lock, invoke real FileSnapshotStore reads, and
clean both files and directory. Repository bind mount is read-only and network
is disabled. Actual bounded native page/content source ports execute generated
SELECT statements against fixture rows, not a database. Other corpus fixtures
exercise the actual ranker/current projector/page slicing; no search algorithm
is reimplemented as an oracle.

- Genuine initial missing-module RED:
  `artifacts/next-cms-cp231-http-red.log`.
- 603 actual pinned-PHP assertions:
  `artifacts/next-cms-cp231-http-assertions.log`.
- Focused related suites and syntax check:
  `artifacts/next-cms-cp231-http-related.log`,
  `artifacts/next-cms-cp231-http-lint.log`.
- Coverage: unsupported methods including HEAD, malformed/duplicate/alias/raw
  query tuples, control/UTF-8/scalar/numeric bounds before collaborators,
  safe request/error priority, six/24 paging, ranked-first withdrawal before
  pagination, real native late-private race failure, corrupt/missing persisted
  generation, file bytes unchanged, and adversarial typed receipt/highlight
  validation. No real HTTP latency, WordPress registration or production
  Relevanssi equivalence is claimed.

```sh
.venv/bin/python -m unittest \
  tests.test_native_search_http_controller \
  tests.test_native_search_service \
  tests.test_native_search_index_reader \
  tests.test_native_search_reader_ranking \
  tests.test_native_search_ranker \
  tests.test_native_search_file_snapshot_store \
  tests.test_native_search_candidate_projector \
  tests.test_native_search_query_plan \
  tests.test_native_search_query_fallback \
  tests.test_native_contents_search_source \
  tests.test_native_pages_search_source
```
