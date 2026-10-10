# Public header search widget (CP158)

`PublicSiteSearch` is a client component with an inert server render. The header can
import the named export from `@/components/PublicSiteSearch`. This checkpoint adds
the widget; header integration and the anonymous suggestions BFF are separate work.

## Input and requests

- The Korean field is labelled **소식과 활동 검색**. Its native GET form submits
  `/?view=search&q=...`; a valid one-character query can use full search.
- Suggestions start after 250 ms with at least two Unicode scalars. The spinner
  and `검색 중…` status appear only when the request starts, with `aria-busy`.
- Raw input must be well formed Unicode, at most 120 scalars and 480 UTF-8 bytes,
  without ASCII controls or DEL. Invalid input stays visible and is explained;
  the widget does not truncate it. HTML single-line search inputs remove CR/LF
  before their change event. The server independently validates raw query bytes.
- Requests use the fixed path `/public/search/suggestions` and canonical
  `URLSearchParams({q: raw})` serialization, anonymous GET, `credentials: omit`,
  `cache: no-store`, and `redirect: error`. No incoming cookie or nonce is used.
- Native search collapses its PCRE Unicode whitespace before returning `query`.
  The widget compares that canonical receipt while preserving the original DOM
  input. NEL/180E are whitespace; FEFF/200B remain literal.
- Composition start cancels current work; composition changes do not query.
  Composition end begins a fresh debounce. Generation checks discard old results
  even when a fetch ignores cancellation.

## Receipt and rendering

Only the exact `PublicSearchPage` suggestion shape is accepted: `mode: suggest`,
`page: 1`, matching canonical query, at most six items, and bounded unique terms.
Each item and text/highlight segment has an exact shape. Segment text must join
to the item title/excerpt. Unknown fields, duplicate decoded JSON keys, invalid
UTF-8 and noncanonical numeric tokens fail closed. The response has a 512 KiB
declared and actual byte cap.

Links must be exactly `/?content=<lowercase UUID>` or
`/?view=about|volunteer|donate|stories`. React renders all text and `<mark>` nodes;
the widget does not insert HTML or fetch image URLs. The item order remains the
verified search order. The widget consumes the existing Relevanssi/Nori pipeline
through the BFF; it does not create a new search index or compute fake suggestions.

An actual empty receipt says **검색 결과가 없습니다.** An unavailable service says
**검색을 잠시 사용할 수 없습니다. 다시 시도해 주세요.** A 401/403 clears and closes
suggestions. The caller deadline covers fetch plus the full response stream for
five seconds, including ignored abort/read promises. Cancel/release cleanup is
nonblocking and exception safe, including late responses and unmount.

## Interaction and qualification

The input is a labelled combobox with a listbox, `aria-activedescendant`, live
status and real internal anchors. Up/Down changes the active result, Enter follows
its anchor and Escape cancels/closes. Mouse selection retains input focus.
The green styling uses `#146d63`, wraps long text, fits widths at or below 500 px,
and respects reduced motion for the spinner.

Offline tests exercise inert SSR, keyboard/mouse behavior, composition events,
exact encoding, canonical query parity, unsafe receipts, byte limits, escaped
highlighting, cancellation, late cleanup and the five-second deadline. These
tests do not establish actual operating-system IME acceptance, deployed header
integration, or a live search/BFF/browser qualification.
