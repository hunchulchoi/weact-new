-- Versioned additive schema for the new owned draft service only.
-- Apply through an explicitly approved migration runner; this file is not wired to app startup.
BEGIN;

CREATE SCHEMA IF NOT EXISTS weact_cms;

CREATE TABLE weact_cms.cms_owned_drafts (
    id uuid PRIMARY KEY,
    source text NOT NULL DEFAULT 'next' CHECK (source = 'next'),
    status text NOT NULL DEFAULT 'draft' CHECK (status = 'draft'),
    resource text NOT NULL CHECK (resource IN (
        'stories.rescue', 'stories.animal_updates', 'stories.press', 'stories.notice', 'stories.report'
    )),
    version bigint NOT NULL CHECK (version BETWEEN 1 AND 9007199254740991),
    author_id text NOT NULL CHECK (octet_length(author_id) BETWEEN 1 AND 512),
    title text NOT NULL CHECK (octet_length(title) <= 1200 AND btrim(title, ' ') <> ''),
    body text NOT NULL CHECK (octet_length(body) <= 2097152),
    created_at timestamptz NOT NULL,
    updated_at timestamptz NOT NULL,
    CHECK (updated_at >= created_at)
);

CREATE INDEX cms_owned_drafts_resource_updated_idx
    ON weact_cms.cms_owned_drafts (resource, updated_at DESC, id);

CREATE TABLE weact_cms.cms_owned_draft_revisions (
    draft_id uuid NOT NULL REFERENCES weact_cms.cms_owned_drafts(id) ON DELETE RESTRICT,
    version bigint NOT NULL CHECK (version BETWEEN 1 AND 9007199254740991),
    mutation_id uuid NOT NULL,
    actor_id text NOT NULL CHECK (octet_length(actor_id) BETWEEN 1 AND 512),
    before_snapshot jsonb,
    after_snapshot jsonb NOT NULL,
    PRIMARY KEY (draft_id, version),
    UNIQUE (actor_id, mutation_id),
    CHECK (before_snapshot IS NULL OR jsonb_typeof(before_snapshot) = 'object'),
    CHECK (jsonb_typeof(after_snapshot) = 'object')
);

CREATE TABLE weact_cms.cms_owned_draft_mutation_receipts (
    actor_id text NOT NULL CHECK (octet_length(actor_id) BETWEEN 1 AND 512),
    mutation_id uuid NOT NULL,
    operation text NOT NULL CHECK (operation IN ('create', 'update')),
    resource text NOT NULL CHECK (resource IN (
        'stories.rescue', 'stories.animal_updates', 'stories.press', 'stories.notice', 'stories.report'
    )),
    draft_id uuid NOT NULL REFERENCES weact_cms.cms_owned_drafts(id) ON DELETE RESTRICT,
    before_version bigint,
    after_version bigint NOT NULL CHECK (after_version BETWEEN 1 AND 9007199254740991),
    request_hash text NOT NULL CHECK (request_hash ~ '^sha256:[0-9a-f]{64}$'),
    draft_digest text NOT NULL CHECK (draft_digest ~ '^sha256:[0-9a-f]{64}$'),
    PRIMARY KEY (actor_id, mutation_id),
    UNIQUE (draft_id, after_version),
    CHECK ((operation = 'create' AND before_version IS NULL AND after_version = 1)
        OR (operation = 'update' AND before_version IS NOT NULL AND before_version BETWEEN 1 AND 9007199254740990 AND after_version = before_version + 1))
);

COMMIT;
