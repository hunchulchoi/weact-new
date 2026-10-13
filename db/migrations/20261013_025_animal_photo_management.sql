BEGIN;
ALTER TABLE weact_cms.cms_owned_animals ADD COLUMN photos jsonb NOT NULL DEFAULT '[]'::jsonb
 CHECK (jsonb_typeof(photos)='array' AND jsonb_array_length(photos)<=40);
CREATE TABLE weact_cms.cms_animal_media_assets (
 asset_id uuid PRIMARY KEY,
 animal_id uuid NOT NULL REFERENCES weact_cms.cms_owned_animals(id) ON DELETE RESTRICT,
 uploaded_by text NOT NULL REFERENCES weact_cms.cms_owned_identities(actor_id) ON DELETE RESTRICT,
 mutation_id uuid NOT NULL,
 request_hash text NOT NULL CHECK (request_hash ~ '^[a-f0-9]{64}$'),
 original jsonb NOT NULL, variants jsonb NOT NULL,
 created_at timestamptz NOT NULL DEFAULT statement_timestamp(),
 UNIQUE(uploaded_by,mutation_id)
);
CREATE INDEX cms_animal_media_animal_idx ON weact_cms.cms_animal_media_assets(animal_id);
DO $$
DECLARE storage_owner text;
BEGIN
 SELECT pg_get_userbyid(relowner) INTO storage_owner FROM pg_class WHERE oid='weact_cms.cms_owned_animals'::regclass;
 EXECUTE format('ALTER TABLE weact_cms.cms_animal_media_assets OWNER TO %I',storage_owner);
 IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='weact_cms_runtime') THEN
  GRANT SELECT,INSERT ON weact_cms.cms_animal_media_assets TO weact_cms_runtime;
 END IF;
END $$;
COMMIT;
