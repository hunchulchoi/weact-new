-- Immutable import snapshot for legacy UUID articles. This is additive and is
-- not run by application startup. Apply only through the approved migration gate.
BEGIN;

CREATE SCHEMA IF NOT EXISTS weact_cms;

CREATE TABLE weact_cms.cms_legacy_content_catalog (
    content_id uuid PRIMARY KEY,
    source_post_id bigint NOT NULL UNIQUE CHECK (source_post_id > 0),
    source_url text NOT NULL UNIQUE CHECK (octet_length(source_url) BETWEEN 1 AND 2048),
    slug text NOT NULL CHECK (octet_length(slug) BETWEEN 1 AND 800),
    kind text NOT NULL CHECK (kind IN ('story', 'notice', 'report')),
    category text NOT NULL CHECK (category IN ('rescue', 'animal_updates', 'press', 'notice', 'report')),
    source_status text NOT NULL CHECK (source_status IN ('publish','published','draft','private','pending','future','trash','archived','hidden')),
    publication_status text NOT NULL CHECK (publication_status IN ('published','draft','private','pending','future','archived','hidden')),
    published_at timestamptz,
    published_at_source text,
    modified_at timestamptz NOT NULL,
    modified_at_source text NOT NULL CHECK (octet_length(modified_at_source) BETWEEN 1 AND 40),
    title text NOT NULL CHECK (octet_length(title) <= 1200),
    summary text NOT NULL CHECK (octet_length(summary) <= 65536),
    body_html text NOT NULL CHECK (octet_length(body_html) <= 4194304),
    -- Kept verbatim as decoded JSON so all existing attachment/object keys and
    -- source references survive until a dedicated media delivery migration.
    media_references jsonb NOT NULL CHECK (jsonb_typeof(media_references) = 'array' AND pg_column_size(media_references) <= 1048576),
    projection_sha256 text NOT NULL CHECK (projection_sha256 ~ '^sha256:[0-9a-f]{64}$'),
    imported_at timestamptz NOT NULL DEFAULT statement_timestamp(),
    CHECK ((category IN ('notice','report') AND kind = category)
        OR (category IN ('rescue','animal_updates','press') AND kind = 'story')),
    CHECK ((source_status IN ('publish','published') AND publication_status = 'published')
        OR (source_status = 'draft' AND publication_status = 'draft')
        OR (source_status = 'private' AND publication_status = 'private')
        OR (source_status = 'pending' AND publication_status = 'pending')
        OR (source_status = 'future' AND publication_status = 'future')
        OR (source_status IN ('trash','archived') AND publication_status = 'archived')
        OR (source_status = 'hidden' AND publication_status = 'hidden')),
    CHECK ((published_at IS NULL) = (published_at_source IS NULL)),
    CHECK (published_at_source IS NULL OR octet_length(published_at_source) BETWEEN 20 AND 40)
);

CREATE INDEX cms_legacy_content_catalog_public_idx
    ON weact_cms.cms_legacy_content_catalog (category, published_at DESC NULLS LAST, content_id)
    WHERE publication_status = 'published';

COMMIT;
