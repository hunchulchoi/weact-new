# CMS native storage guard

Plane MVP #44. The managed Next CMS writer already validates the source CAS and canonical body, but WordPress core, authenticated REST and bulk paths also call `wp_insert_post_data`. A high-capability account could otherwise save active markup through those native paths.

`CmsStorageGuard` is registered before `CmsMutation`. It applies only to `weact_story` and `weact_page`; a revision inherits the post type of its parent. The final data filter uses the pinned WordPress KSES policy, validates parsed block names/attributes, bounds content to 1 MiB / 2,000 blocks / 32 levels, strips event and active URL attributes, and stores plain title/excerpt text. Safe photo, table, link-card and imported Gutenberg serialization is returned byte-for-byte when no cleanup is needed.

If an unknown block, malformed attributes, invalid UTF-8, or an over-bound document cannot be safely normalized, `wp_insert_post_empty_content` rejects the whole post operation. It does not replace a legacy body with a guessed or flattened version. Existing managed CMS mutation validation, permissions, CAS and revisions remain in place; this hook is a final storage boundary, not an authorization grant.

Offline TDD uses the pinned WordPress KSES and block parser with real registered filter calls. It covers both CMS post types even when the simulated writer has `unfiltered_html`, safe HTML cleanup, safe block JSON cleanup, byte-identical managed/imported structures, revisions, full-operation rejection for unknown/oversized content, and no effect on unrelated post types. No live database or Stage services are used.
