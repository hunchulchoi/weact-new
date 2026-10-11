-- Next-owned event schedule records. Apply only through the reviewed migration runner.
BEGIN;

CREATE TABLE weact_cms.cms_owned_schedules (
    id uuid PRIMARY KEY,
    version bigint NOT NULL CHECK (version BETWEEN 1 AND 9007199254740991),
    title text NOT NULL CHECK (octet_length(title) BETWEEN 1 AND 480),
    description text NOT NULL CHECK (octet_length(description) BETWEEN 1 AND 16000),
    starts_at timestamptz,
    ends_at timestamptz,
    location text,
    details_url text,
    publication text NOT NULL CHECK (publication IN ('draft','enabled','stopped')),
    author_id text NOT NULL REFERENCES weact_cms.cms_owned_identities(actor_id) ON DELETE RESTRICT,
    updated_by text NOT NULL REFERENCES weact_cms.cms_owned_identities(actor_id) ON DELETE RESTRICT,
    created_at timestamptz NOT NULL,
    updated_at timestamptz NOT NULL,
    CHECK ((starts_at IS NULL AND ends_at IS NULL) OR (starts_at IS NOT NULL AND ends_at IS NOT NULL AND ends_at > starts_at)),
    CHECK (ends_at IS NULL OR ends_at <= starts_at + interval '366 days'),
    CHECK (publication <> 'enabled' OR starts_at IS NOT NULL),
    CHECK (location IS NULL OR (octet_length(location) BETWEEN 1 AND 640 AND location !~ U&'[\0001-\001F\007F]')),
    CHECK (details_url IS NULL OR (octet_length(details_url) BETWEEN 1 AND 2000 AND details_url ~ '^https://|^/')),
    CHECK (updated_at >= created_at)
);

CREATE INDEX cms_owned_schedules_order_idx
    ON weact_cms.cms_owned_schedules (starts_at ASC NULLS LAST, id);

CREATE INDEX cms_owned_schedules_updated_idx
    ON weact_cms.cms_owned_schedules (updated_at DESC, id);

COMMIT;
