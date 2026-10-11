-- Additive independently-owned CMS identity/session schema. Not applied or wired
-- to startup. Opaque identities need an approved provisioning/mapping policy.
BEGIN;

CREATE SCHEMA IF NOT EXISTS weact_cms;

CREATE TABLE weact_cms.cms_owned_identities (
    actor_id text COLLATE "C" PRIMARY KEY,
    identity_version text COLLATE "C" NOT NULL
        CHECK (octet_length(identity_version) = 71 AND identity_version ~ '^sha256:[0-9a-f]{64}$'),
    disabled boolean NOT NULL,
    CHECK (char_length(actor_id) BETWEEN 1 AND 128 AND octet_length(actor_id) <= 512),
    CHECK (actor_id !~ U&'[\0001-\001F\007F]')
);

CREATE TABLE weact_cms.cms_owned_sessions (
    source text NOT NULL CHECK (source = 'next'),
    token_digest text COLLATE "C" PRIMARY KEY
        CHECK (octet_length(token_digest) = 71 AND token_digest ~ '^sha256:[0-9a-f]{64}$'),
    session_id uuid NOT NULL UNIQUE
        CHECK (session_id::text ~ '^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'),
    actor_id text COLLATE "C" NOT NULL
        REFERENCES weact_cms.cms_owned_identities(actor_id) ON DELETE RESTRICT,
    identity_version text COLLATE "C" NOT NULL
        CHECK (octet_length(identity_version) = 71 AND identity_version ~ '^sha256:[0-9a-f]{64}$'),
    issued_at bigint NOT NULL CHECK (issued_at BETWEEN 0 AND 9007199254740991),
    expires_at bigint NOT NULL CHECK (expires_at BETWEEN 0 AND 9007199254740991),
    revoked_at bigint CHECK (revoked_at BETWEEN 0 AND 9007199254740991),
    CHECK (expires_at > issued_at)
);

CREATE INDEX cms_owned_sessions_actor_idx ON weact_cms.cms_owned_sessions (actor_id);

COMMIT;
