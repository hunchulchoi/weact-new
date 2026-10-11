-- Next-owned popup records. Apply only through the reviewed migration runner.
BEGIN;

CREATE TABLE weact_cms.cms_owned_popups (
    id uuid PRIMARY KEY,
    version bigint NOT NULL CHECK (version BETWEEN 1 AND 9007199254740991),
    title text NOT NULL CHECK (octet_length(title) BETWEEN 1 AND 480),
    message text NOT NULL CHECK (octet_length(message) BETWEEN 1 AND 16000),
    starts_at timestamptz,
    ends_at timestamptz,
    button_label text,
    button_url text,
    publication text NOT NULL CHECK (publication IN ('draft','enabled','stopped')),
    author_id text NOT NULL REFERENCES weact_cms.cms_owned_identities(actor_id) ON DELETE RESTRICT,
    updated_by text NOT NULL REFERENCES weact_cms.cms_owned_identities(actor_id) ON DELETE RESTRICT,
    created_at timestamptz NOT NULL,
    updated_at timestamptz NOT NULL,
    CHECK ((starts_at IS NULL AND ends_at IS NULL) OR (starts_at IS NOT NULL AND ends_at IS NOT NULL AND ends_at > starts_at)),
    CHECK (ends_at IS NULL OR ends_at <= starts_at + interval '366 days'),
    CHECK (publication <> 'enabled' OR starts_at IS NOT NULL),
    CHECK ((button_label IS NULL AND button_url IS NULL) OR (button_label IS NOT NULL AND button_url IS NOT NULL)),
    CHECK (button_label IS NULL OR (octet_length(button_label) BETWEEN 1 AND 160 AND button_label !~ U&'[\0000-\001F\007F]')),
    CHECK (button_url IS NULL OR (octet_length(button_url) BETWEEN 1 AND 2000 AND button_url ~ '^https://|^/')),
    CHECK (updated_at >= created_at)
);

CREATE INDEX cms_owned_popups_updated_idx
    ON weact_cms.cms_owned_popups (updated_at DESC, id);

COMMIT;
