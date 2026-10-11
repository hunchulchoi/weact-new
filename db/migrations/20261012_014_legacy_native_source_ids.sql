-- Source-only collection rows receive deterministic UUIDv5 identities and are
-- kept as drafts until staff review. Existing WordPress identities stay intact.
BEGIN;

ALTER TABLE weact_cms.cms_legacy_content_catalog
    ALTER COLUMN source_post_id DROP NOT NULL;

ALTER TABLE weact_cms.cms_legacy_content_catalog
    ADD CONSTRAINT cms_legacy_native_source_rows_are_drafts
    CHECK (source_post_id IS NOT NULL OR (source_status = 'draft' AND publication_status = 'draft'));

COMMIT;
