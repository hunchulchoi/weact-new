-- Candidate v1, MariaDB 11.4/InnoDB. Apply only to an EMPTY design/test database.
-- UTC DATETIME(6); application owns auth, transitions, sanitization and publish transactions.
-- Custom WordPress plugin tables; Schema.php applies the installation prefix.
CREATE TABLE species (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    code VARCHAR(32) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL UNIQUE,
    label_ko VARCHAR(64) NOT NULL,
    active BOOLEAN NOT NULL DEFAULT TRUE
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE animals (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    public_id VARCHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL UNIQUE,
    slug VARCHAR(191) NOT NULL UNIQUE,
    name VARCHAR(120) NOT NULL CHECK (CHAR_LENGTH(TRIM(name)) > 0),
    species_id BIGINT UNSIGNED NOT NULL REFERENCES species(id),
    sex VARCHAR(12) NOT NULL DEFAULT 'unknown' CHECK (sex IN ('male','female','unknown')),
    neuter_status VARCHAR(16) NOT NULL DEFAULT 'unknown'
        CHECK (neuter_status IN ('neutered','intact','scheduled','unknown')),
    breed_label VARCHAR(64) NULL,
    size_label VARCHAR(64) NULL,
    birth_date DATE NULL,
    birth_precision VARCHAR(12) NOT NULL DEFAULT 'unknown'
        CHECK (birth_precision IN ('exact','month','year','estimated','unknown')),
    age_observed_months SMALLINT UNSIGNED NULL,
    age_observed_on DATE NULL,
    weight_kg DECIMAL(6,3) NULL CHECK (weight_kg IS NULL OR weight_kg > 0),
    weight_measured_on DATE NULL,
    health_text TEXT NULL,
    personality_text TEXT NULL,
    care_notes TEXT NULL,
    rescue_background TEXT NULL,
    rescue_date DATE NULL,
    rescue_location VARCHAR(255) NULL,
    rescue_project VARCHAR(191) NULL,
    protection_status VARCHAR(16) NOT NULL DEFAULT 'in_care'
        CHECK (protection_status IN ('in_care','deceased')),
    adoption_status VARCHAR(16) NOT NULL DEFAULT 'available'
        CHECK (adoption_status IN ('available','adopted')),
    application_status VARCHAR(16) NOT NULL DEFAULT 'closed'
        CHECK (application_status IN ('open','under_review','closed')),
    publication_status VARCHAR(16) NOT NULL DEFAULT 'draft'
        CHECK (publication_status IN ('draft','published','hidden','archived')),
    is_hall_of_fame BOOLEAN NOT NULL DEFAULT FALSE CHECK (is_hall_of_fame IN (0,1)),
    adoption_application_url TEXT NULL,
    foster_application_url TEXT NULL,
    protection_changed_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    adoption_changed_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    application_changed_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    publication_changed_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    updated_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    deleted_at DATETIME(6) NULL,
    version BIGINT UNSIGNED NOT NULL DEFAULT 1 CHECK (version > 0),
    CONSTRAINT animals_birth_consistency CHECK
        ((birth_date IS NULL AND birth_precision='unknown') OR
         (birth_date IS NOT NULL AND birth_precision<>'unknown')),
    CONSTRAINT animals_age_consistency CHECK
        ((age_observed_months IS NULL AND age_observed_on IS NULL) OR
         (age_observed_months IS NOT NULL AND age_observed_on IS NOT NULL)),
    CONSTRAINT animals_deceased_private CHECK
        (protection_status<>'deceased' OR publication_status<>'published'),
    INDEX animals_public_list (publication_status,protection_status,adoption_status,id),
    INDEX animals_filters (species_id,sex,birth_date,weight_kg),
    INDEX animals_name (name)
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE animal_state_events (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    animal_id BIGINT UNSIGNED NOT NULL REFERENCES animals(id),
    axis VARCHAR(16) NOT NULL CHECK (axis IN ('protection','adoption','application','publication')),
    old_value VARCHAR(16) NOT NULL,
    new_value VARCHAR(16) NOT NULL,
    actor_ref VARCHAR(191) NOT NULL,
    reason VARCHAR(500) NOT NULL,
    occurred_at DATETIME(6) NOT NULL,
    INDEX animal_events_timeline (animal_id,occurred_at,id)
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE content_categories (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    code VARCHAR(64) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL UNIQUE,
    label_ko VARCHAR(120) NOT NULL,
    parent_id BIGINT UNSIGNED NULL REFERENCES content_categories(id)
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE contents (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    public_id VARCHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL UNIQUE,
    kind VARCHAR(16) NOT NULL CHECK (kind IN ('page','story','notice','faq','report')),
    category_id BIGINT UNSIGNED NULL REFERENCES content_categories(id),
    slug VARCHAR(191) NOT NULL UNIQUE,
    title VARCHAR(255) NOT NULL,
    body_html LONGTEXT NULL,
    summary TEXT NULL,
    publication_status VARCHAR(16) NOT NULL DEFAULT 'draft'
        CHECK (publication_status IN ('draft','published','hidden','archived')),
    author_ref VARCHAR(191) NULL,
    source_published_at DATETIME(6) NULL,
    created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    updated_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    deleted_at DATETIME(6) NULL,
    version BIGINT UNSIGNED NOT NULL DEFAULT 1,
    INDEX contents_public_list (publication_status,kind,category_id,source_published_at,id)
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE animal_content (
    animal_id BIGINT UNSIGNED NOT NULL REFERENCES animals(id),
    content_id BIGINT UNSIGNED NOT NULL REFERENCES contents(id),
    relation VARCHAR(16) NOT NULL CHECK (relation IN ('rescue','update','adoption_review')),
    PRIMARY KEY (animal_id,content_id,relation)
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE media_assets (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    public_id VARCHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL UNIQUE,
    original_key VARCHAR(512) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL UNIQUE,
    original_sha256 CHAR(64) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL
        CHECK (original_sha256 REGEXP '^[0-9a-f]{64}$'),
    original_filename VARCHAR(255) NULL,
    mime_type VARCHAR(64) NOT NULL,
    byte_size BIGINT UNSIGNED NOT NULL CHECK (byte_size > 0),
    width_px INT UNSIGNED NULL CHECK (width_px IS NULL OR width_px > 0),
    height_px INT UNSIGNED NULL CHECK (height_px IS NULL OR height_px > 0),
    asset_version INT UNSIGNED NOT NULL DEFAULT 1 CHECK (asset_version > 0),
    processing_status VARCHAR(16) NOT NULL DEFAULT 'pending'
        CHECK (processing_status IN ('pending','processing','ready','failed','quarantined','deleted')),
    rights_status VARCHAR(16) NOT NULL DEFAULT 'pending'
        CHECK (rights_status IN ('pending','authorized','self_created','rejected')),
    rights_evidence TEXT NULL,
    source_url TEXT NULL,
    uploaded_by_ref VARCHAR(191) NULL,
    created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    deleted_at DATETIME(6) NULL,
    INDEX media_hash_lookup (original_sha256)
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE media_variants (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    asset_id BIGINT UNSIGNED NOT NULL REFERENCES media_assets(id),
    variant VARCHAR(24) NOT NULL
        CHECK (variant IN ('card_320','card_640','detail_960','detail_1600')),
    version INT UNSIGNED NOT NULL CHECK (version > 0),
    object_key VARCHAR(512) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL UNIQUE,
    mime_type VARCHAR(64) NOT NULL CHECK (mime_type='image/webp'),
    byte_size BIGINT UNSIGNED NOT NULL CHECK (byte_size > 0),
    width_px INT UNSIGNED NOT NULL CHECK (width_px > 0),
    height_px INT UNSIGNED NOT NULL CHECK (height_px > 0),
    sha256 CHAR(64) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL
        CHECK (sha256 REGEXP '^[0-9a-f]{64}$'),
    created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    UNIQUE KEY variant_idempotency (asset_id,variant,version)
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE animal_media (
    animal_id BIGINT UNSIGNED NOT NULL REFERENCES animals(id),
    asset_id BIGINT UNSIGNED NOT NULL REFERENCES media_assets(id),
    position INT UNSIGNED NOT NULL,
    alt_text VARCHAR(500) NULL,
    caption TEXT NULL,
    PRIMARY KEY (animal_id,asset_id),
    UNIQUE KEY animal_gallery_order (animal_id,position)
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE content_media (
    content_id BIGINT UNSIGNED NOT NULL REFERENCES contents(id),
    asset_id BIGINT UNSIGNED NOT NULL REFERENCES media_assets(id),
    position INT UNSIGNED NOT NULL,
    role VARCHAR(16) NOT NULL CHECK (role IN ('cover','gallery','attachment')),
    alt_text VARCHAR(500) NULL,
    PRIMARY KEY (content_id,asset_id),
    UNIQUE KEY content_media_order (content_id,position)
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE external_links (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    animal_id BIGINT UNSIGNED NULL REFERENCES animals(id),
    content_id BIGINT UNSIGNED NULL REFERENCES contents(id),
    kind VARCHAR(24) NOT NULL CHECK (kind IN ('video','donation','application','related')),
    url TEXT NOT NULL,
    label VARCHAR(255) NULL,
    position INT UNSIGNED NOT NULL DEFAULT 0,
    CHECK ((animal_id IS NOT NULL)+(content_id IS NOT NULL)=1)
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE upload_sessions (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    public_id VARCHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL UNIQUE,
    staging_key VARCHAR(512) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL UNIQUE,
    expected_bytes BIGINT UNSIGNED NOT NULL CHECK (expected_bytes > 0 AND expected_bytes <= 20971520),
    expected_mime VARCHAR(64) NOT NULL CHECK (expected_mime IN ('image/jpeg','image/png','image/webp')),
    actor_ref VARCHAR(191) NULL,
    owner_animal_id BIGINT UNSIGNED NULL REFERENCES animals(id),
    asset_id BIGINT UNSIGNED NULL REFERENCES media_assets(id),
    linked_at DATETIME(6) NULL,
    state VARCHAR(16) NOT NULL DEFAULT 'issued'
        CHECK (state IN ('issued','uploaded','validating','accepted','rejected','expired')),
    expires_at DATETIME(6) NOT NULL,
    idempotency_key VARCHAR(191) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL UNIQUE,
    created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    INDEX upload_owner_pending (owner_animal_id,state,linked_at)
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE media_jobs (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    asset_id BIGINT UNSIGNED NOT NULL REFERENCES media_assets(id),
    asset_version INT UNSIGNED NOT NULL CHECK (asset_version > 0),
    pipeline_version VARCHAR(32) NOT NULL,
    idempotency_key VARCHAR(191) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL UNIQUE,
    state VARCHAR(16) NOT NULL DEFAULT 'queued'
        CHECK (state IN ('queued','running','retry_wait','succeeded','failed')),
    attempts INT UNSIGNED NOT NULL DEFAULT 0,
    available_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    lease_until DATETIME(6) NULL,
    last_error_code VARCHAR(64) NULL,
    UNIQUE KEY media_pipeline_once (asset_id,asset_version,pipeline_version),
    INDEX media_queue (state,available_at,lease_until,id)
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE import_batches (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    public_id VARCHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL UNIQUE,
    manifest_sha256 CHAR(64) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL UNIQUE,
    state VARCHAR(16) NOT NULL DEFAULT 'planned'
        CHECK (state IN ('planned','running','validated','failed','rolled_back')),
    started_at DATETIME(6) NULL,
    completed_at DATETIME(6) NULL,
    report_key VARCHAR(512) NULL
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE source_records (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    source_system VARCHAR(64) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
    source_key VARCHAR(191) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
    source_url TEXT NOT NULL,
    observed_at DATETIME(6) NOT NULL,
    entity_kind VARCHAR(16) NOT NULL CHECK (entity_kind IN ('animal','content','page','unknown')),
    animal_id BIGINT UNSIGNED NULL REFERENCES animals(id),
    content_id BIGINT UNSIGNED NULL REFERENCES contents(id),
    batch_id BIGINT UNSIGNED NULL REFERENCES import_batches(id),
    raw_fields JSON NULL,
    mapping_status VARCHAR(16) NOT NULL DEFAULT 'unmapped'
        CHECK (mapping_status IN ('unmapped','mapped','needs_review','excluded')),
    UNIQUE KEY source_identity (source_system,source_key),
    CHECK ((animal_id IS NULL OR entity_kind='animal') AND
           (content_id IS NULL OR entity_kind IN ('content','page')) AND
           (animal_id IS NULL OR content_id IS NULL))
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE redirects (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    source_host VARCHAR(253) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
    source_path VARCHAR(768) NOT NULL,
    source_query VARCHAR(1024) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL DEFAULT '',
    source_signature CHAR(64) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin
        GENERATED ALWAYS AS (SHA2(CONCAT(source_host,source_path,'?',source_query),256)) STORED,
    target_path VARCHAR(768) NULL,
    http_status SMALLINT UNSIGNED NOT NULL CHECK (http_status IN (301,410)),
    enabled BOOLEAN NOT NULL DEFAULT FALSE,
    UNIQUE KEY redirect_source (source_signature),
    CHECK ((http_status=301 AND target_path IS NOT NULL AND LEFT(target_path,1)='/'
            AND LEFT(target_path,2)<>'//') OR (http_status=410 AND target_path IS NULL))
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
