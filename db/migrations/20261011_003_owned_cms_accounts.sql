-- Private migrated-account contract only. Not applied and never run at login.
-- Approved importer supplies opaque identity bindings, original hashes and
-- resolved explicit capabilities/policy; no role-name defaults or elevation.
BEGIN;

CREATE TABLE weact_cms.cms_owned_accounts (
    actor_id text COLLATE "C" PRIMARY KEY
        REFERENCES weact_cms.cms_owned_identities(actor_id) ON DELETE RESTRICT,
    login text COLLATE "C" NOT NULL UNIQUE,
    password_hash text NOT NULL,
    hash_profile text NOT NULL CHECK (hash_profile IN ('wordpress-core', 'unsupported')),
    roles jsonb NOT NULL,
    capabilities jsonb NOT NULL,
    cms_policy jsonb,
    CHECK (char_length(login) BETWEEN 1 AND 60 AND octet_length(login) <= 240),
    CHECK (login !~ U&'[\0001-\001F\007F]'),
    CHECK (octet_length(password_hash) BETWEEN 1 AND 255 AND password_hash ~ '^[ -~]+$'),
    CHECK (jsonb_typeof(roles) = 'array' AND jsonb_array_length(roles) <= 100 AND octet_length(roles::text) <= 65536),
    CHECK (jsonb_typeof(capabilities) = 'object' AND octet_length(capabilities::text) <= 65536),
    CHECK (cms_policy IS NULL OR (jsonb_typeof(cms_policy) = 'object' AND cms_policy ? 'version' AND cms_policy->'version' = '1'::jsonb AND octet_length(cms_policy::text) <= 65536))
);

COMMIT;
