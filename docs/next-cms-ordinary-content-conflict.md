# Ordinary CMS conflict decoder

The current-detail browser decoder accepts the optional exact `editingScope: save-only` literal. An owner already in that scope cannot accept a response that removes it. Such documents must remain draft or published, with create/delete/lifecycle/trash/visibility actions disabled. Existing fixture documents without the field remain supported.

The existing fixed owner GET, inert body parsing, response bounds, timeout, duplicate-key checks, and image-owner validation are unchanged. This makes the ordinary editor conflict comparison compatible with the new DTO without expanding actions.

TDD: 19 new tests (initial 5 failures, then all passed), 6 related suites / 95 tests passed, TypeScript passed. No Stage acceptance or deployment is established by these local tests.
