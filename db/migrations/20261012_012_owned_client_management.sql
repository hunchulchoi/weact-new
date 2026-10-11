-- Native client-account and permission history/idempotency receipts.
-- Applies additively after the reviewed owned-account/session schema.
BEGIN;

ALTER TABLE weact_cms.cms_owned_accounts
    ADD COLUMN display_name text
        CHECK (display_name IS NULL OR (char_length(display_name) BETWEEN 1 AND 250
            AND octet_length(display_name) <= 1000
            AND display_name !~ U&'[\0001-\001F\007F]'));

CREATE TABLE weact_cms.cms_owned_client_management_revisions (
    revision_id bigserial PRIMARY KEY,
    actor_id text COLLATE "C" NOT NULL
        REFERENCES weact_cms.cms_owned_identities(actor_id) ON DELETE RESTRICT,
    target_actor_id text COLLATE "C" NOT NULL
        REFERENCES weact_cms.cms_owned_identities(actor_id) ON DELETE RESTRICT,
    mutation_id uuid NOT NULL,
    operation text NOT NULL CHECK (operation IN ('account_create', 'account_disable', 'permissions_update')),
    request_hash text NOT NULL CHECK (request_hash ~ '^sha256:[0-9a-f]{64}$'),
    before_version text NOT NULL CHECK (before_version ~ '^sha256:[0-9a-f]{64}$'),
    after_version text NOT NULL CHECK (after_version ~ '^sha256:[0-9a-f]{64}$'),
    before_snapshot jsonb NOT NULL CHECK (jsonb_typeof(before_snapshot) = 'object'),
    after_snapshot jsonb NOT NULL CHECK (jsonb_typeof(after_snapshot) = 'object'),
    changes jsonb NOT NULL CHECK (jsonb_typeof(changes) = 'array'),
    result jsonb NOT NULL CHECK (jsonb_typeof(result) = 'object'),
    created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    UNIQUE (actor_id, mutation_id),
    CHECK (octet_length(before_snapshot::text) <= 2097152),
    CHECK (octet_length(after_snapshot::text) <= 2097152),
    CHECK (octet_length(changes::text) <= 262144),
    CHECK (octet_length(result::text) <= 65536)
);

CREATE INDEX cms_owned_client_management_target_idx
    ON weact_cms.cms_owned_client_management_revisions (target_actor_id, revision_id DESC);

COMMIT;
