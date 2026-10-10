# CP177: anonymous structured public content receipts

`GET /wp-json/weact/v1/public-cms/content-bodies/{publicUUID}` returns exactly
`publicId`, `version`, `kind`, `category`, `title`, `summary`, `document`,
`omittedMedia`, `omittedLinks`, `publishedAt`, `modifiedAt`, and
`publication: "published"`. UUIDs must be lowercase; raw and decoded query
parameters must be empty. GET is anonymous and does not need a nonce or cookie.
HEAD returns 405 with no owner reads. Successful replies use private/no-store
and nosniff headers.

The existing ten-field plain content API, its pure receipt extractor and its
bounded SQL shape remain unchanged. Both APIs share the same before/after
snapshot path. Native WordPress-owned content requires the current published,
password-free native owner, matching public UUID and author identity, current
category/kind, native publication dates and native version. Independent content
uses the existing published/deleted/date policy. Unknown imported publication
dates stay null; an import timestamp is not substituted.

The rich path parses native `post_content` when a native owner exists, otherwise
the independent row's `body_html`. It does not reconstruct structure from plain
text. Parsing occurs before the final snapshot comparison, including raw owner,
projection and complete bounded metadata. Hidden owners return 404; changed
identity, publication/body/metadata/version receipts return 409. Unsupported HTML,
malformed data and failed reads return a fixed generic 503 without body content
or raw errors. Owner metadata filters and temporary cache entries are cleaned.

`PublicRichBodyParser` is reused unchanged from CP167. Its safe JSON preserves
supported paragraphs/headings/lists/quotes/marked tables/text marks. Photos,
galleries and link cards are removed; ordinary link text stays but navigation is
removed. Omission counts are separate from the clean document. No HTML, source
URL, image URL, asset key or new photo grant is returned. Parsing performs no
shortcodes, block rendering, storage requests or database writes.

The parser limits remain 1 MiB raw HTML, 2 MiB unescaped JSON, 1 MiB visible text,
10,000 output nodes and depth 32. WordPress JSON escaping may expand the wire
response. Consumer byte caps are operational bounds and may return 503 at an
upper edge; neither endpoint silently truncates content.

Pinned PHP 8.2/network-none tests cover native and independent source selection,
exact schema, omissions, strict inputs, anonymous route behavior, hidden owners,
receipt races, query failure and unchanged plain receipt behavior. Synthetic
documents are passed in RAM to the actual Next strict JSON validator. These
tests do not claim live HTTP acceptance, deployment or complete historical body
compatibility. Next rich source/view and public route wiring are separate work.
