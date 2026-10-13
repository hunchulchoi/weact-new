BEGIN;
CREATE TABLE weact_cms.cms_owned_media_rights (
 asset_id uuid PRIMARY KEY REFERENCES weact_cms.cms_owned_media_assets(asset_id),
 actor_id text NOT NULL,
 evidence text NOT NULL CHECK (length(evidence) BETWEEN 1 AND 2000),
 confirmed_at timestamptz NOT NULL DEFAULT statement_timestamp()
);
CREATE TABLE weact_cms.cms_owned_publication_media (
 content_id uuid NOT NULL REFERENCES weact_cms.cms_owned_publications(content_id),
 ordinal integer NOT NULL CHECK (ordinal BETWEEN 0 AND 49),
 asset_id uuid NOT NULL REFERENCES weact_cms.cms_owned_media_assets(asset_id),
 before_block integer NOT NULL CHECK (before_block>=0),
 alt text NOT NULL,
 caption text NOT NULL,
 PRIMARY KEY(content_id,ordinal)
);
CREATE TABLE weact_cms.cms_owned_draft_metadata (
 draft_id uuid PRIMARY KEY REFERENCES weact_cms.cms_owned_drafts(id),
 summary text NOT NULL DEFAULT '' CHECK(length(summary)<=300),
 publish_at timestamptz
);
COMMIT;
