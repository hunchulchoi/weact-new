# CP161: public rich body renderer

MVP #60. This checkpoint implements a pure structured renderer and validator. It
does **not** connect rich bodies to the existing public page route or API.

## Current source boundary

`PublicPageBridge` currently returns `PublicPageReceipt.bodyText`. It has already
removed markup, so a consumer cannot recover headings, tables, images, or links
from it. `EditorDocument` returns canonical `html`, not a persisted Tiptap JSON
field. Native WordPress stores Gutenberg/HTML in `post_content`; the editor has
Tiptap JSON at runtime. No HTML or JSON publication grant is added here.

`PublicRichBody({document})` accepts an explicit canonical editor JSON document.
It invokes `publicRichBodyValue(document)` before rendering. A future anonymous
rich bridge must validate the actual stored canonical HTML, translate only known
structures, and fence current public ownership/publication/version before handing
this renderer the structured receipt. An authenticated admin document alone does
not authorize anonymous display. A caller must not feed customer private content
or manufacture a document from `bodyText`.

## Implemented structures

The safe output contract is in `contracts/public-rich-body.ts`. The validator
copies and deeply freezes the projection; it never mutates the input. Supported
blocks are paragraphs, h2/h3, bullet/ordered lists with nested list items,
blockquotes, horizontal rules, and canonical root-level CMS tables. Text, hard
breaks, bold, italic, underline, strike and inline code remain React text nodes.
Known paragraph/heading alignments become fixed CSS classes, never source styles.
Ordered-list start/type are bounded integers and the installed extension's exact
enumeration. Links retain their text and supported text marks but lose navigation.
Empty paragraphs and a genuinely empty document remain empty.

Node attributes and marks have exact known schemas. Unknown nodes/attributes,
script/iframe/HTML nodes, duplicate marks, code combined with other marks, invalid
Unicode/ASCII controls, forbidden nesting and malformed tables fail with a fixed
error. The implementation does not normalize, repair, silently truncate, or fall
back to guessed content. This is a supported display subset of the installed
editor schema, not a claim that all imported legacy HTML can be rendered.

Tables use the existing CMS model: `weactNextCms: 1`, at most 50 rows, 20 columns,
1,000 cells and spans 1..20. Cells contain unaligned paragraphs with only the four
basic marks. Header/data cell distinction and exact spans are preserved. The
full occupancy grid rejects overlaps, missing cells, inconsistent row widths,
out-of-bounds spans and nested tables. Rows fully covered by a preceding rowspan
may be empty. Nothing is moved to repair the grid.

## Media and URL boundary

Known `image`, `cmsPhoto` and `cmsGallery` nodes are bounded and schema checked,
then omitted with an explanatory Korean note. Their source URL, ALT, caption,
attachment identity, version and hashes never enter the output structure or DOM.
Known link cards and their thumbnails are omitted; link-mark addresses are removed.
Those URL strings are checked only as bounded input data, not certified as safe
destinations. The renderer creates no anchor, image, iframe, video, arbitrary HTML,
script, resource request or media grant. A separate current public photo receipt
and verified byte endpoint would be required to add photographs later.

## Bounds, rendering and evidence

Input JSON has a 2 MiB serialized UTF-8 cap, enforced incrementally before making
the projection. Copying rejects non-JSON values, cycles, sparse arrays, symbols,
accessors and inherited object data without calling an accessor. ProseMirror's
actual null-prototype attribute records are copied into ordinary JSON records.
There are at most 100,000 raw JSON values, 10,000 display nodes, 32 display levels,
and 1 MiB of aggregate displayed UTF-8 text. These operational bounds fail closed;
they are not claims about the size of every legacy stored page.

The server-compatible React component has no client effects, fetching or editor
runtime import. All text is escaped by React. Tables have a labelled keyboard
scroll region; the CSS contains overflow within the body at mobile widths at or
below 500 px, wraps long text, preserves whitespace, and uses the original green
`#146d63`. Source strings cannot control HTML tags, attributes or style values.

Offline TDD covers missing-module RED, actual installed editor `getJSON` parity,
semantic SSR, exact byte/node/depth limits, merged/header tables, malformed spans,
safe text marks, hidden URLs, immutable projections and current editor defaults.
It does not qualify an anonymous rich endpoint, deployed page integration, native
HTML conversion, storage access, customer content, or live browser acceptance.
