# CP167: anonymous structured bodies for fixed public pages

`GET /wp-json/weact/v1/public-cms/page-bodies/{page}` supports `about`,
`volunteer`, `donate`, and `stories`, with no query parameters. It returns exactly
`page`, `version`, `title`, `summary`, `document`, `omittedMedia`, `omittedLinks`,
`publishedAt`, `modifiedAt`, and `publication: "published"`.

The existing plain page endpoint and its eight-field response stay unchanged.
Both paths share the same bounded native owner and raw metadata reads, original
version calculation, current public status/password/date checks, and final
owner/metadata comparison. A hidden owner returns 404, a changed receipt 409,
and a failed read or unsupported body 503. HEAD returns 405 without reading the
database. Successful responses use private/no-store and nosniff headers.

## HTML conversion

`PublicRichBodyParser` converts stored canonical HTML into the existing strict
public rich-body JSON contract. It preserves paragraphs, h2/h3 headings, text
marks, explicit line breaks, lists, quotes, horizontal rules and marked tables.
Known Gutenberg heading/list classes and simple inline list items are supported.
Tiptap lists with paragraph children and nested lists are also supported. Native
inline list items followed by a nested list are currently unsupported.

Tables require the existing `data-weact-table="1"` marker or the exact native
WordPress table comment/wrapper marker. Row and column spans must form a complete,
nonoverlapping grid; malformed rows are rejected rather than rearranged.

Known image/gallery structures are removed and counted. A native gallery can
contain one photo; the existing wire gallery still requires at least two. Ordinary
links preserve their visible text but lose navigation and are counted. Known link
cards are omitted. Script/style contents are hidden. No image URL, gallery URL,
link target, raw HTML, asset identity or storage key is emitted. These omissions
are reported separately from the already-safe document.

The parser requires strict UTF-8 and balanced, known markup before DOM parsing.
Unsupported containers, attributes or structural loss fail with a fixed generic
error. Input is limited to 1 MiB, lexical depth 64 and 20,000 opening tags. Output
is limited to 2 MiB serialized JSON, 1 MiB text, 10,000 display nodes and depth 32.
Tables are bounded to 50 rows, 20 columns, 1,000 cells and spans of 1–20.

DOMDocument uses NONET without entity expansion, DTD loading or XInclude. The
conversion performs no block rendering, shortcode execution, URL request, storage
read/write or database write. Public authorization remains the bridge's duty;
parsing an arbitrary HTML string does not authorize its publication.

## Qualification and limits

Pinned PHP 8.2 network-none tests cover structure, omissions, strict failure
cases, read bounds, publication/owner/metadata races, route methods and regression
of the unchanged plain endpoint. Synthetic PHP output is validated in RAM by the
actual Next strict JSON validator.

The four current stage page bodies also passed this parser and the Next validator
using SHORTINIT SELECT-only reads and a parser definition loaded in process
memory. `artifacts/next-cms-cp167-stage-parser-proof.json` records safe counts only:
about 11 top blocks, donate 4, stories 4 with one omitted photo, volunteer 7.
No customer or remote-file writes occurred. This proves stored-body conversion;
it does not claim live HTTP acceptance of the new route or deployment of the
parser. Rendering and route integration are separate checkpoints.

This slice restores supported text structure. It does not restore complete body
photos, galleries, videos, arbitrary links or every historical HTML layout.
