# CP137: bounded native photo metadata selection

MVP issue: WK158999-59. The public photo metadata bridge now uses an internal
snapshot resolver for native photo selection. It passes validated bounded owner
and six-field attachment snapshots through the existing manifest, saved-reference
and publication checks. Attachment title, excerpt and content are not transferred.
The default `publicImage`, private-media and byte-serving APIs retain their contracts.

Actual WordPress `get_post_thumbnail_id` calls `get_post`, and an unmarked
`WP_Post` can reload itself when filtered to raw. The new internal path marks only
validated raw snapshots accordingly. It preserves featured-to-first-body fallback,
current manifest/fence validation and before/after document and identity checks.

Evidence: the old path genuinely failed a giant-body/raw-loader test. Pinned
WordPress `get_post` and thumbnail functions exercise the production helper and
selection path without SELECT-star. Native qualification passed 152 assertions;
existing media/library regression passed 190 assertions. Root reruns the pinned
tests on the staged snapshot before deployment.

This checkpoint bounds photo **metadata selection**. The existing native binary
`CmsMedia::serve` still has its original full owner lookup; that is a separate
follow-up, not claimed resolved here. No customer or S3 writes are required.
