-- Reviewed public article photo manifests. Importers must prove that the
-- selected source_reference is the exact indexed item from media_references,
-- bind it to the current article projection, and record affirmative rights.
-- No row is public by default; this migration is additive and is not run here.
BEGIN;

CREATE TABLE weact_cms.cms_legacy_public_content_media (
    content_id uuid NOT NULL
        REFERENCES weact_cms.cms_legacy_content_catalog(content_id) ON DELETE RESTRICT,
    reference_ordinal integer NOT NULL CHECK (reference_ordinal BETWEEN 0 AND 1999),
    source_reference jsonb NOT NULL CHECK (source_reference <> 'null'::jsonb AND pg_column_size(source_reference) <= 16384),
    document_version text NOT NULL CHECK (document_version ~ '^sha256:[0-9a-f]{64}$'),
    source_owner_id bigint NOT NULL CHECK (source_owner_id > 0),
    source_attachment_id bigint NOT NULL CHECK (source_attachment_id > 0),
    source_asset_uuid uuid NOT NULL,
    asset_version integer NOT NULL CHECK (asset_version > 0),
    object_key_320 text NOT NULL CHECK (object_key_320 ~ '^weact-new/[A-Za-z0-9._/-]{1,1023}$' AND object_key_320 !~ '(^|/)\.\.?(/|$)' AND object_key_320 !~ '//|/$'),
    object_key_640 text NOT NULL CHECK (object_key_640 ~ '^weact-new/[A-Za-z0-9._/-]{1,1023}$' AND object_key_640 !~ '(^|/)\.\.?(/|$)' AND object_key_640 !~ '//|/$'),
    sha256_320 text NOT NULL CHECK (sha256_320 ~ '^[0-9a-f]{64}$'),
    sha256_640 text NOT NULL CHECK (sha256_640 ~ '^[0-9a-f]{64}$'),
    byte_size_320 integer NOT NULL CHECK (byte_size_320 BETWEEN 12 AND 20971520),
    byte_size_640 integer NOT NULL CHECK (byte_size_640 BETWEEN 12 AND 20971520),
    object_key_960 text NOT NULL CHECK (object_key_960 ~ '^weact-new/[A-Za-z0-9._/-]{1,1023}$' AND object_key_960 !~ '(^|/)\.\.?(/|$)' AND object_key_960 !~ '//|/$'),
    object_key_1600 text NOT NULL CHECK (object_key_1600 ~ '^weact-new/[A-Za-z0-9._/-]{1,1023}$' AND object_key_1600 !~ '(^|/)\.\.?(/|$)' AND object_key_1600 !~ '//|/$'),
    sha256_960 text NOT NULL CHECK (sha256_960 ~ '^[0-9a-f]{64}$'),
    sha256_1600 text NOT NULL CHECK (sha256_1600 ~ '^[0-9a-f]{64}$'),
    byte_size_960 integer NOT NULL CHECK (byte_size_960 BETWEEN 12 AND 20971520),
    byte_size_1600 integer NOT NULL CHECK (byte_size_1600 BETWEEN 12 AND 20971520),
    width_320 integer NOT NULL CHECK (width_320 BETWEEN 1 AND 320),
    height_320 integer NOT NULL CHECK (height_320 BETWEEN 1 AND 40000 AND width_320::bigint * height_320 <= 40000000),
    width_640 integer NOT NULL CHECK (width_640 BETWEEN 1 AND 640),
    height_640 integer NOT NULL CHECK (height_640 BETWEEN 1 AND 40000 AND width_640::bigint * height_640 <= 40000000),
    width_960 integer NOT NULL CHECK (width_960 BETWEEN 1 AND 960),
    height_960 integer NOT NULL CHECK (height_960 BETWEEN 1 AND 40000 AND width_960::bigint * height_960 <= 40000000),
    width_1600 integer NOT NULL CHECK (width_1600 BETWEEN 1 AND 1600),
    height_1600 integer NOT NULL CHECK (height_1600 BETWEEN 1 AND 40000 AND width_1600::bigint * height_1600 <= 40000000),
    alt_text text NOT NULL DEFAULT '' CHECK (octet_length(alt_text) <= 2000),
    rights_status text NOT NULL DEFAULT 'pending' CHECK (rights_status IN ('pending','authorized','self_created','rejected')),
    rights_evidence text,
    publication_status text NOT NULL DEFAULT 'hidden' CHECK (publication_status IN ('published','hidden','archived')),
    PRIMARY KEY (content_id, reference_ordinal),
    CHECK ((rights_status IN ('authorized','self_created') AND rights_evidence IS NOT NULL AND octet_length(rights_evidence) BETWEEN 1 AND 4000) OR (rights_status IN ('pending','rejected'))),
    CHECK (publication_status <> 'published' OR rights_status IN ('authorized','self_created'))
);

CREATE INDEX cms_legacy_public_content_media_key_idx
    ON weact_cms.cms_legacy_public_content_media
       (source_attachment_id, source_asset_uuid, asset_version, source_owner_id)
    WHERE publication_status = 'published'
      AND rights_status IN ('authorized','self_created');

COMMIT;
