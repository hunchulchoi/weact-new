-- Private, owner-only uploads for Next-created draft content.
-- Depends on 001 cms_owned_drafts and 002 cms_owned_identities; do not apply
-- until the Stage schema/credential gate is explicitly approved.
BEGIN;

ALTER TABLE weact_cms.cms_owned_drafts
    ADD CONSTRAINT cms_owned_drafts_id_author_key UNIQUE (id, author_id);

CREATE TABLE weact_cms.cms_owned_media_assets (
    asset_id uuid PRIMARY KEY,
    draft_id uuid NOT NULL,
    owner_actor_id text COLLATE "C" NOT NULL,
    asset_version integer NOT NULL CHECK (asset_version = 1),
    original_key text NOT NULL UNIQUE,
    original_sha256 text COLLATE "C" NOT NULL CHECK (original_sha256 ~ '^[0-9a-f]{64}$'),
    original_mime_type text NOT NULL CHECK (original_mime_type IN ('image/jpeg', 'image/png', 'image/webp')),
    original_byte_size integer NOT NULL CHECK (original_byte_size BETWEEN 12 AND 20971520),
    processing_status text NOT NULL CHECK (processing_status = 'ready'),
    rights_status text NOT NULL CHECK (rights_status = 'pending'),
    created_at timestamptz NOT NULL,
    UNIQUE (asset_id, draft_id, owner_actor_id),
    FOREIGN KEY (draft_id, owner_actor_id)
        REFERENCES weact_cms.cms_owned_drafts(id, author_id) ON DELETE RESTRICT,
    CHECK (original_key = 'cms/originals/' || asset_id::text || '/v1/source.' ||
        CASE original_mime_type WHEN 'image/jpeg' THEN 'jpg' WHEN 'image/png' THEN 'png' ELSE 'webp' END)
);

CREATE TABLE weact_cms.cms_owned_media_variants (
    asset_id uuid NOT NULL REFERENCES weact_cms.cms_owned_media_assets(asset_id) ON DELETE RESTRICT,
    asset_version integer NOT NULL CHECK (asset_version = 1),
    variant text NOT NULL CHECK (variant IN ('card_320', 'card_640', 'detail_960', 'detail_1600')),
    object_key text NOT NULL UNIQUE,
    sha256 text COLLATE "C" NOT NULL CHECK (sha256 ~ '^[0-9a-f]{64}$'),
    mime_type text NOT NULL CHECK (mime_type = 'image/webp'),
    byte_size integer NOT NULL CHECK (byte_size BETWEEN 12 AND 20971520),
    width_px integer NOT NULL CHECK (width_px BETWEEN 1 AND 1600),
    height_px integer NOT NULL CHECK (height_px BETWEEN 1 AND 16384),
    PRIMARY KEY (asset_id, asset_version, variant),
    CHECK (width_px::bigint * height_px::bigint <= 40000000),
    CHECK (object_key = 'cms/derivatives/' || asset_id::text || '/v1/webp-v1/' || variant || '.webp')
);

CREATE TABLE weact_cms.cms_owned_media_mutation_receipts (
    actor_id text COLLATE "C" NOT NULL,
    mutation_id uuid NOT NULL,
    draft_id uuid NOT NULL,
    asset_id uuid NOT NULL,
    request_hash text COLLATE "C" NOT NULL CHECK (request_hash ~ '^sha256:[0-9a-f]{64}$'),
    created_at timestamptz NOT NULL,
    PRIMARY KEY (actor_id, mutation_id),
    UNIQUE (asset_id),
    FOREIGN KEY (draft_id, actor_id)
        REFERENCES weact_cms.cms_owned_drafts(id, author_id) ON DELETE RESTRICT,
    FOREIGN KEY (asset_id, draft_id, actor_id)
        REFERENCES weact_cms.cms_owned_media_assets(asset_id, draft_id, owner_actor_id) ON DELETE RESTRICT
);

CREATE INDEX cms_owned_media_assets_draft_created_idx
    ON weact_cms.cms_owned_media_assets (draft_id, created_at DESC, asset_id);

COMMIT;
