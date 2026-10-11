-- Draft overlays for imported legacy CMS identities. The catalog remains the
-- immutable provenance source; an overlay keeps the same canonical UUID and
-- snapshots its source URL/media references before any edit is accepted.
BEGIN;

ALTER TABLE weact_cms.cms_owned_drafts
    DROP CONSTRAINT IF EXISTS cms_owned_drafts_source_check;

ALTER TABLE weact_cms.cms_owned_drafts
    ADD CONSTRAINT cms_owned_drafts_source_check CHECK (source IN ('next','legacy')),
    ADD COLUMN legacy_source_id uuid REFERENCES weact_cms.cms_legacy_content_catalog(content_id) ON DELETE RESTRICT,
    ADD COLUMN legacy_source_post_id bigint CHECK (legacy_source_post_id IS NULL OR legacy_source_post_id > 0),
    ADD COLUMN legacy_source_url text CHECK (legacy_source_url IS NULL OR octet_length(legacy_source_url) BETWEEN 1 AND 2048),
    ADD COLUMN legacy_media_references jsonb CHECK (legacy_media_references IS NULL OR (jsonb_typeof(legacy_media_references) = 'array' AND pg_column_size(legacy_media_references) <= 1048576)),
    ADD COLUMN legacy_projection_sha256 text CHECK (legacy_projection_sha256 IS NULL OR legacy_projection_sha256 ~ '^sha256:[0-9a-f]{64}$'),
    ADD CONSTRAINT cms_owned_drafts_legacy_identity_check CHECK (
        (source = 'next' AND legacy_source_id IS NULL AND legacy_source_post_id IS NULL
            AND legacy_source_url IS NULL AND legacy_media_references IS NULL AND legacy_projection_sha256 IS NULL)
        OR
        (source = 'legacy' AND legacy_source_id IS NOT NULL AND legacy_source_id = id AND legacy_source_url IS NOT NULL
            AND legacy_media_references IS NOT NULL AND legacy_projection_sha256 IS NOT NULL)
    );

CREATE INDEX cms_owned_drafts_legacy_source_idx
    ON weact_cms.cms_owned_drafts (legacy_source_id)
    WHERE source = 'legacy';

COMMIT;
