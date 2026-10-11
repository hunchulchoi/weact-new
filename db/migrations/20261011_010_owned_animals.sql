-- Private, actor-owned intake profiles for the Next CMS. These drafts are not
-- implicitly published into the imported public animal read model.
BEGIN;
CREATE TABLE weact_cms.cms_owned_animals (
    id uuid PRIMARY KEY,
    version bigint NOT NULL CHECK (version BETWEEN 1 AND 9007199254740991),
    name text NOT NULL CHECK (octet_length(name) BETWEEN 1 AND 320),
    species text NOT NULL CHECK (species IN ('dog','cat','other')),
    description text NOT NULL CHECK (octet_length(description) BETWEEN 1 AND 8000),
    publication text NOT NULL DEFAULT 'draft' CHECK (publication = 'draft'),
    author_id text NOT NULL REFERENCES weact_cms.cms_owned_identities(actor_id) ON DELETE RESTRICT,
    updated_by text NOT NULL REFERENCES weact_cms.cms_owned_identities(actor_id) ON DELETE RESTRICT,
    created_at timestamptz NOT NULL,
    updated_at timestamptz NOT NULL,
    CHECK (updated_at >= created_at)
);
CREATE INDEX cms_owned_animals_author_updated_idx
    ON weact_cms.cms_owned_animals (author_id, updated_at DESC, id);
COMMIT;
