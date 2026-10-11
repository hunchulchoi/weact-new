-- Native management metadata over the imported animal rows. Keep public UUIDs,
-- source IDs, URLs and media relations intact; no source rows are deleted.
BEGIN;

ALTER TABLE weact_cms.cms_legacy_public_animals
    ADD COLUMN protection_status text CHECK (protection_status IN ('in_care','deceased')),
    ADD COLUMN version bigint NOT NULL DEFAULT 1 CHECK (version BETWEEN 1 AND 9007199254740991),
    ADD COLUMN updated_by text REFERENCES weact_cms.cms_owned_identities(actor_id) ON DELETE RESTRICT;

CREATE TABLE weact_cms.cms_owned_animal_state_events (
    animal_id uuid NOT NULL REFERENCES weact_cms.cms_legacy_public_animals(public_id) ON DELETE RESTRICT,
    version bigint NOT NULL CHECK (version BETWEEN 1 AND 9007199254740991),
    axis text NOT NULL CHECK (axis IN ('protection','adoption','application','publication')),
    from_value text NOT NULL,
    to_value text NOT NULL,
    reason text NOT NULL CHECK (octet_length(reason) BETWEEN 1 AND 2000),
    actor_id text NOT NULL REFERENCES weact_cms.cms_owned_identities(actor_id) ON DELETE RESTRICT,
    mutation_id uuid NOT NULL,
    occurred_at timestamptz NOT NULL,
    PRIMARY KEY (animal_id, version, axis),
    UNIQUE (actor_id, mutation_id, axis),
    CHECK ((axis='protection' AND from_value IN ('in_care','deceased') AND to_value IN ('in_care','deceased'))
        OR (axis='adoption' AND from_value IN ('available','adopted') AND to_value IN ('available','adopted'))
        OR (axis='application' AND from_value IN ('open','under_review','closed') AND to_value IN ('open','under_review','closed'))
        OR (axis='publication' AND from_value IN ('draft','published','hidden','archived') AND to_value IN ('draft','published','hidden','archived'))),
    CHECK (from_value <> to_value)
);
CREATE INDEX cms_owned_animal_state_events_recent_idx
    ON weact_cms.cms_owned_animal_state_events (animal_id, occurred_at DESC, version DESC);

CREATE TABLE weact_cms.cms_owned_animal_mutation_receipts (
    actor_id text NOT NULL REFERENCES weact_cms.cms_owned_identities(actor_id) ON DELETE RESTRICT,
    mutation_id uuid NOT NULL,
    animal_id uuid NOT NULL REFERENCES weact_cms.cms_legacy_public_animals(public_id) ON DELETE RESTRICT,
    operation text NOT NULL CHECK (operation IN ('name','state')),
    before_version bigint NOT NULL CHECK (before_version BETWEEN 1 AND 9007199254740990),
    after_version bigint NOT NULL CHECK (after_version = before_version + 1),
    request_hash text NOT NULL CHECK (request_hash ~ '^sha256:[0-9a-f]{64}$'),
    created_at timestamptz NOT NULL,
    PRIMARY KEY (actor_id, mutation_id)
);
CREATE INDEX cms_owned_animal_mutation_receipts_animal_idx
    ON weact_cms.cms_owned_animal_mutation_receipts (animal_id, after_version);

COMMIT;
