-- Normalized, read-only import targets for fixed public pages and animal profiles.
-- Importers must preserve source UUIDs/URLs/object keys and record affirmative
-- media rights evidence. Defaults intentionally keep all rows private/ungranted.
BEGIN;

CREATE TABLE weact_cms.cms_legacy_public_pages (
    page_slug text PRIMARY KEY CHECK (page_slug IN ('about','volunteer','donate','stories')),
    content_id uuid NOT NULL UNIQUE,
    source_url text NOT NULL UNIQUE CHECK (octet_length(source_url) BETWEEN 1 AND 2048),
    version text NOT NULL CHECK (version ~ '^sha256:[0-9a-f]{64}$'),
    title text NOT NULL CHECK (octet_length(title) BETWEEN 1 AND 1200),
    summary text NOT NULL CHECK (octet_length(summary) <= 65536),
    document jsonb NOT NULL CHECK (jsonb_typeof(document) = 'object' AND pg_column_size(document) <= 4194304),
    omitted_media integer NOT NULL CHECK (omitted_media BETWEEN 0 AND 10000),
    omitted_links integer NOT NULL CHECK (omitted_links BETWEEN 0 AND 10000),
    publication_status text NOT NULL DEFAULT 'draft' CHECK (publication_status IN ('published','draft','private','archived','hidden')),
    published_at timestamptz,
    modified_at timestamptz NOT NULL
);

CREATE TABLE weact_cms.cms_legacy_public_animals (
    public_id uuid PRIMARY KEY,
    source_animal_id bigint NOT NULL UNIQUE CHECK (source_animal_id > 0),
    source_url text NOT NULL UNIQUE CHECK (octet_length(source_url) BETWEEN 1 AND 2048),
    slug text NOT NULL UNIQUE CHECK (octet_length(slug) BETWEEN 1 AND 191),
    name text NOT NULL CHECK (octet_length(name) BETWEEN 1 AND 480),
    species_code text NOT NULL CHECK (species_code ~ '^[a-z][a-z0-9_-]{0,31}$'),
    sex text NOT NULL CHECK (sex IN ('male','female','unknown')),
    neuter_status text NOT NULL CHECK (neuter_status IN ('neutered','intact','scheduled','unknown')),
    breed_label text CHECK (breed_label IS NULL OR octet_length(breed_label) <= 256),
    size_label text CHECK (size_label IS NULL OR octet_length(size_label) <= 256),
    birth_date date,
    birth_precision text NOT NULL CHECK (birth_precision IN ('exact','month','year','estimated','unknown')),
    age_months integer CHECK (age_months IS NULL OR age_months BETWEEN 0 AND 2400),
    weight_kg numeric(6,3) CHECK (weight_kg IS NULL OR weight_kg > 0),
    adoption_status text NOT NULL CHECK (adoption_status IN ('available','adopted')),
    application_status text NOT NULL CHECK (application_status IN ('open','under_review','closed')),
    adoption_application_url text,
    foster_application_url text,
    adoption_changed_at timestamptz NOT NULL,
    is_hall_of_fame boolean NOT NULL DEFAULT false,
    health_text text,
    personality_text text,
    care_notes text,
    rescue_background text,
    rescue_date date,
    rescue_location text,
    rescue_project text,
    videos jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(videos) = 'array' AND pg_column_size(videos) <= 65536),
    related_contents jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(related_contents) = 'array' AND pg_column_size(related_contents) <= 262144),
    publication_status text NOT NULL DEFAULT 'draft' CHECK (publication_status IN ('published','draft','private','archived','hidden')),
    modified_at timestamptz NOT NULL,
    CHECK ((birth_date IS NULL AND birth_precision = 'unknown') OR (birth_date IS NOT NULL AND birth_precision <> 'unknown'))
);
CREATE INDEX cms_legacy_public_animals_public_idx
    ON weact_cms.cms_legacy_public_animals (publication_status, is_hall_of_fame, adoption_status, public_id);

CREATE TABLE weact_cms.cms_legacy_public_animal_media (
    public_id uuid NOT NULL REFERENCES weact_cms.cms_legacy_public_animals(public_id) ON DELETE RESTRICT,
    position integer NOT NULL CHECK (position BETWEEN 0 AND 39),
    source_media_id bigint NOT NULL CHECK (source_media_id > 0),
    asset_id uuid NOT NULL,
    asset_version integer NOT NULL CHECK (asset_version > 0),
    source_object_key text NOT NULL CHECK (octet_length(source_object_key) BETWEEN 1 AND 1024),
    object_key_320 text NOT NULL CHECK (object_key_320 ~ '^weact-new/[A-Za-z0-9._/-]{1,1023}$' AND object_key_320 !~ '(^|/)\.\.?(/|$)' AND object_key_320 !~ '//|/$'),
    object_key_640 text NOT NULL CHECK (object_key_640 ~ '^weact-new/[A-Za-z0-9._/-]{1,1023}$' AND object_key_640 !~ '(^|/)\.\.?(/|$)' AND object_key_640 !~ '//|/$'),
    sha256_320 text NOT NULL CHECK (sha256_320 ~ '^[0-9a-f]{64}$'),
    sha256_640 text NOT NULL CHECK (sha256_640 ~ '^[0-9a-f]{64}$'),
    width_320 integer NOT NULL CHECK (width_320 BETWEEN 1 AND 320),
    height_320 integer NOT NULL CHECK (height_320 BETWEEN 1 AND 40000 AND width_320::bigint * height_320 <= 40000000),
    width_640 integer NOT NULL CHECK (width_640 BETWEEN 1 AND 640),
    height_640 integer NOT NULL CHECK (height_640 BETWEEN 1 AND 40000 AND width_640::bigint * height_640 <= 40000000),
    alt_text text NOT NULL DEFAULT '' CHECK (octet_length(alt_text) <= 2000),
    rights_status text NOT NULL DEFAULT 'pending' CHECK (rights_status IN ('pending','authorized','self_created','rejected')),
    rights_evidence text,
    publication_status text NOT NULL DEFAULT 'hidden' CHECK (publication_status IN ('published','hidden','archived')),
    PRIMARY KEY (public_id, position),
    UNIQUE (source_media_id),
    UNIQUE (asset_id, asset_version),
    CHECK ((rights_status IN ('authorized','self_created') AND rights_evidence IS NOT NULL AND octet_length(rights_evidence) BETWEEN 1 AND 4000) OR (rights_status IN ('pending','rejected'))),
    CHECK (publication_status <> 'published' OR rights_status IN ('authorized','self_created'))
);

COMMIT;
