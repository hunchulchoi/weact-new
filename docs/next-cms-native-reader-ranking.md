# CP223: integrate pinned ranking into independent reads

MVP #61: `NativeSearchIndexReader` now uses the actual `NativeSearchRanker` before
current projection, pagination and highlights. Duplicate reader-only TF scoring
and full-snapshot reconstruction were removed; the ranker owns complete validation
and the shared 4,000,000-comparison budget. Current-source authority and the native
five-key receipt stay unchanged.

## TDD

The genuine product RED (`artifacts/next-cms-cp223-reader-rank-red.log`) uses a
22-document corpus where raw TF prefers the common-term document but pinned IDF
prefers the rare-term document. The actual reader must now prefer the latter.
Additional tests cover current withdrawal, exact-empty prefix/suffix results,
prefix-only suggestions, partial exact AND emptiness, and no fuzzy after current
withdrawal of an exact candidate. Indexed tokens and scores never enter output.

The first regression run failed because the existing budget reflection assertion
expected the reader's error from the newly delegated ranker, and the CP221
integration test still expected the previous reader-only TF result. Those two
narrow assertions were updated to the new delegated error and integrated IDF
result; the first failure log is retained. The reader's general fixed-error
assertions and all old bounds remain strict.

These are pinned PHP default-heap offline tests with synthetic corpora and real
current-source adapters. No runtime registration, index activation, external write
or full production-corpus parity is claimed.
