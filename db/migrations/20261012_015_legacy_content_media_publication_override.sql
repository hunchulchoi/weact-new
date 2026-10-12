-- The site owner explicitly requested that imported legacy article photos be
-- visible before per-asset rights evidence is available. Keep rights_status
-- honest (pending) while allowing publication_status to control visibility.
-- Rejected assets remain unpublishable; animal gallery policy is unchanged.
BEGIN;

DO $$
DECLARE constraint_row record;
BEGIN
    FOR constraint_row IN
        SELECT conname
        FROM pg_constraint
        WHERE conrelid = 'weact_cms.cms_legacy_public_content_media'::regclass
          AND contype = 'c'
          AND pg_get_constraintdef(oid) LIKE '%published%'
          AND pg_get_constraintdef(oid) LIKE '%authorized%'
    LOOP
        EXECUTE format(
            'ALTER TABLE weact_cms.cms_legacy_public_content_media DROP CONSTRAINT %I',
            constraint_row.conname
        );
    END LOOP;
END $$;

ALTER TABLE weact_cms.cms_legacy_public_content_media
    ADD CONSTRAINT cms_legacy_public_content_media_publication_rights_check
    CHECK (publication_status <> 'published' OR rights_status IN ('authorized','self_created','pending'));

DROP INDEX IF EXISTS weact_cms.cms_legacy_public_content_media_key_idx;
CREATE INDEX cms_legacy_public_content_media_key_idx
    ON weact_cms.cms_legacy_public_content_media
       (source_attachment_id, source_asset_uuid, asset_version, source_owner_id)
    WHERE publication_status = 'published'
      AND rights_status IN ('authorized','self_created','pending');

COMMIT;
