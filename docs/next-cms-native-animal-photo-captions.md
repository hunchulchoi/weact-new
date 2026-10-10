# Native animal photo caption read-through (CP266)

MVP #59 preserves `animal_media.caption` alongside ALT and position. The existing
bounded, authorized photo JOIN now selects the column; no schema or write path changes.

The browser photo DTO adds optional `caption` only when the native row owns that
column. Legacy rows without it remain without it. Null, empty text, newlines,
TAB/CR, and valid Unicode are preserved exactly. Text is limited to 4,000 Unicode
scalars and 16,000 UTF-8 bytes. Invalid UTF-8, other ASCII C0/DEL control characters, non-text
values, or mismatched presence/value between derivatives fail with fixed 503.
Caption text is never parsed or stripped as HTML at this bridge.

Pending and unavailable photo rows retain their captions. Ready photo identities,
variants, order, native UUIDs, rights and server-only storage keys remain unchanged.
The existing post-storage full-row equality fence also rejects caption changes,
addition/removal or null substitution with 409 before returning bytes.

## Evidence

- Genuine RED: two native tests failed before the SELECT and DTO implementation.
- Pinned PHP offline tests cover exact SELECT, optional legacy absence, null/empty,
  Unicode boundaries, controls, derivative disagreement, pending captions and
  caption-only changes during storage reads.
- These tests use a network-disabled PHP container and synthetic ports. They do
  not establish customer data updates, authenticated live UI qualification,
  caption editing or production media write activation.
