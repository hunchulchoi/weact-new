-- Additive public snapshot store for Next-owned UUID content.
-- Legacy WordPress identities and URLs are intentionally outside this table.
BEGIN;

ALTER TABLE weact_cms.cms_owned_drafts
    ADD CONSTRAINT cms_owned_drafts_id_resource_key UNIQUE (id, resource);

CREATE TABLE weact_cms.cms_owned_publications (
    content_id uuid PRIMARY KEY,
    resource text NOT NULL CHECK (resource IN (
        'stories.rescue', 'stories.animal_updates', 'stories.press', 'stories.notice', 'stories.report'
    )),
    version text NOT NULL CHECK (version ~ '^sha256:[0-9a-f]{64}$'),
    title text NOT NULL CHECK (octet_length(title) <= 1200 AND btrim(title, ' ') <> ''),
    summary text NOT NULL CHECK (octet_length(summary) <= 65536),
    document jsonb NOT NULL CHECK (jsonb_typeof(document) = 'object' AND pg_column_size(document) <= 2097152),
    omitted_media integer NOT NULL CHECK (omitted_media BETWEEN 0 AND 10000),
    omitted_links integer NOT NULL CHECK (omitted_links BETWEEN 0 AND 10000),
    published_at timestamptz,
    modified_at timestamptz NOT NULL,
    status text NOT NULL CHECK (status IN ('published', 'revoked')),
    FOREIGN KEY (content_id, resource)
        REFERENCES weact_cms.cms_owned_drafts(id, resource) ON DELETE RESTRICT
);

CREATE INDEX cms_owned_publications_live_idx
    ON weact_cms.cms_owned_publications (resource, published_at DESC, content_id)
    WHERE status = 'published';

COMMIT;
