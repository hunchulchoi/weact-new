<?php
/**
 * Read-Only Data Census & Preservation Inventory for Next.js Custom CMS Migration.
 *
 * Strict safety rules:
 * - Read-only execution under scoped transaction: REPEATABLE READ + WITH CONSISTENT SNAPSHOT, READ ONLY
 * - Scoped environment: staging, scope: weact-new, prefix: weactnew_
 * - Zero DML / Zero writes to DB or S3
 * - Strict privacy: ZERO passwords, secrets, personal information, raw SQL, or full body HTML in output/errors
 * - Fails closed on any null/false query result even if last_error is empty
 * - Explicitly detects _weact_public_id duplicate meta and multi-post mapping collisions
 * - Clearly distinguishes active records vs CP49 tombstones (deleted_at IS NOT NULL)
 * - Identifies SHOW CREATE DDL hashes, revision-parent aggregates, and attachment-meta aggregates
 */
declare(strict_types=1);

if (php_sapi_name() !== 'cli' && !defined('WP_CLI') && !defined('STDIN')) {
    http_response_code(403);
    echo "CLI execution required\n";
    exit(1);
}

if (!defined('ARRAY_A')) {
    define('ARRAY_A', 'ARRAY_A');
}

// 1. Scope & Environment Guard
$envType = function_exists('wp_get_environment_type') ? wp_get_environment_type() : (getenv('WP_ENVIRONMENT_TYPE') ?: 'unknown');
$dataScope = getenv('WEACT_DATA_SCOPE') ?: 'unknown';
global $wpdb;

if ($envType !== 'staging' || $dataScope !== 'weact-new' || $wpdb->prefix !== 'weactnew_') {
    throw new RuntimeException("Explicit scoped staging environment required (got env={$envType}, scope={$dataScope}, prefix={$wpdb->prefix})");
}

$prefix = $wpdb->prefix . 'weact_';
$wpdb->suppress_errors(true);

// Fail-closed helper: fails on non-empty last_error, false, or null; never echoes raw SQL or user data
$queryAssert = static function(mixed $result, string $context = 'query') use ($wpdb): mixed {
    if (!empty($wpdb->last_error) || $result === false || $result === null) {
        throw new RuntimeException("Database error in {$context}");
    }
    return $result;
};

// Start Read-Only Transaction with Repeatable Read and Consistent Snapshot (strictly fail-closed, no weaker fallback)
$queryAssert($wpdb->query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ'), 'set_isolation_level');
$txStart = $wpdb->query('START TRANSACTION WITH CONSISTENT SNAPSHOT, READ ONLY');
$queryAssert($txStart, 'start_read_only_consistent_snapshot_transaction');

try {
    $census = [
        'status' => 'census_preflight_ready',
        'generated_at' => gmdate('Y-m-d\TH:i:s\Z'),
        'environment' => $envType,
        'scope' => $dataScope,
        'prefix' => $wpdb->prefix,
        'schema_version' => function_exists('get_option') ? get_option('weact_schema_version', '1.5') : '1.5',
        'execution_note' => 'Read-only census under consistent snapshot repeatable read transaction. Scoped staging environment (weact-new). Live measurements and baseline reconciliation documented in docs/next-cms/inventory.md.',
        'custom_domain_tables' => [],
        'ddl_hashes' => [],
        'native_wp_tables' => [],
        'revisions_and_attachments' => [],
        'reconciliation_wp_vs_contents' => [],
        'identity_and_meta_anomalies' => [],
        'taxonomy_and_tabs' => [],
        'authors_and_roles' => [],
        'url_preservation_and_routing' => [],
        'checksums' => []
    ];

    // --- 1. Custom Domain Tables (16 tables) & DDL Hashes ---
    $customTables = [
        'species', 'animals', 'animal_state_events', 'content_categories',
        'contents', 'animal_content', 'media_assets', 'media_variants',
        'animal_media', 'content_media', 'external_links', 'upload_sessions',
        'media_jobs', 'import_batches', 'source_records', 'redirects'
    ];

    foreach ($customTables as $tbl) {
        $fullTable = $prefix . $tbl;
        $cnt = $queryAssert($wpdb->get_var("SELECT COUNT(*) FROM {$fullTable}"), "count_{$tbl}");
        $census['custom_domain_tables'][$tbl] = [
            'table_name' => $fullTable,
            'total_rows' => (int)$cnt
        ];

        // SHOW CREATE DDL summary & normalized hash
        $createRow = $queryAssert($wpdb->get_row("SHOW CREATE TABLE {$fullTable}", ARRAY_A), "show_create_{$tbl}");
        $createSql = (string)($createRow['Create Table'] ?? ($createRow['CREATE TABLE'] ?? ''));
        if (trim($createSql) === '') {
            throw new RuntimeException("Database error in show_create_{$tbl}");
        }
        // Normalize AUTO_INCREMENT to ensure deterministic DDL hash across reruns
        $normalizedSql = preg_replace('/\s+AUTO_INCREMENT=[0-9]+\b/i', '', $createSql);
        $normalizedSql = trim((string)$normalizedSql);
        $census['ddl_hashes'][$tbl] = [
            'sha256' => hash('sha256', $normalizedSql),
            'length' => strlen($normalizedSql)
        ];
    }

    // Detailed Breakdown: animals (Active vs Tombstone)
    $animalsGrouped = $queryAssert($wpdb->get_results(
        "SELECT publication_status, protection_status, adoption_status,
                CASE WHEN deleted_at IS NOT NULL THEN 1 ELSE 0 END as is_tombstone,
                COUNT(*) as cnt
         FROM {$prefix}animals
         GROUP BY publication_status, protection_status, adoption_status, is_tombstone",
        ARRAY_A
    ), 'animals_breakdown');
    $census['custom_domain_tables']['animals']['breakdown'] = $animalsGrouped;

    // Detailed Breakdown: contents (Active vs Tombstone)
    $contentsGrouped = $queryAssert($wpdb->get_results(
        "SELECT kind, publication_status,
                CASE WHEN deleted_at IS NOT NULL THEN 1 ELSE 0 END as is_tombstone,
                COUNT(*) as cnt
         FROM {$prefix}contents
         GROUP BY kind, publication_status, is_tombstone",
        ARRAY_A
    ), 'contents_breakdown');
    $census['custom_domain_tables']['contents']['breakdown'] = $contentsGrouped;

    // --- 2. WordPress Native Tables ---
    $postTypeStatus = $queryAssert($wpdb->get_results(
        "SELECT post_type, post_status, COUNT(*) as cnt FROM {$wpdb->prefix}posts GROUP BY post_type, post_status",
        ARRAY_A
    ), 'posts_breakdown');
    $census['native_wp_tables']['posts_breakdown'] = $postTypeStatus;

    $totalUsers = $queryAssert($wpdb->get_var("SELECT COUNT(*) FROM {$wpdb->prefix}users"), 'users_count');
    $census['native_wp_tables']['users_count'] = (int)$totalUsers;

    $totalPostmeta = $queryAssert($wpdb->get_var("SELECT COUNT(*) FROM {$wpdb->prefix}postmeta"), 'postmeta_count');
    $census['native_wp_tables']['postmeta_count'] = (int)$totalPostmeta;

    // --- 3. Revisions & Attachment Metadata Aggregates ---
    $revisionsByParent = $queryAssert($wpdb->get_results(
        "SELECT p.post_type as parent_type, COUNT(r.ID) as revision_count
         FROM {$wpdb->prefix}posts r
         JOIN {$wpdb->prefix}posts p ON p.ID = r.post_parent
         WHERE r.post_type = 'revision'
         GROUP BY p.post_type",
        ARRAY_A
    ), 'revisions_by_parent');

    $totalRevisions = $queryAssert($wpdb->get_var(
        "SELECT COUNT(*) FROM {$wpdb->prefix}posts WHERE post_type = 'revision'"
    ), 'total_revisions');

    $totalAttachments = $queryAssert($wpdb->get_var(
        "SELECT COUNT(*) FROM {$wpdb->prefix}posts WHERE post_type = 'attachment'"
    ), 'total_attachments');

    $attachmentsWithWpFile = $queryAssert($wpdb->get_var(
        "SELECT COUNT(DISTINCT post_id) FROM {$wpdb->prefix}postmeta WHERE meta_key = '_wp_attached_file'"
    ), 'attachments_with_wp_file');

    $attachmentsWithCmsMedia = $queryAssert($wpdb->get_var(
        "SELECT COUNT(DISTINCT post_id) FROM {$wpdb->prefix}postmeta WHERE meta_key = '_weact_cms_media'"
    ), 'attachments_with_cms_media');

    $attachmentsFenced = $queryAssert($wpdb->get_var(
        "SELECT COUNT(DISTINCT post_id) FROM {$wpdb->prefix}postmeta WHERE meta_key = '_weact_cms_media_fenced'"
    ), 'attachments_fenced');

    $census['revisions_and_attachments'] = [
        'total_revisions' => (int)$totalRevisions,
        'revisions_by_parent_type' => $revisionsByParent,
        'total_attachments' => (int)$totalAttachments,
        'attachments_with_wp_attached_file' => (int)$attachmentsWithWpFile,
        'attachments_with_weact_cms_media' => (int)$attachmentsWithCmsMedia,
        'attachments_fenced' => (int)$attachmentsFenced
    ];

    // --- 4. Identity & Meta Anomalies Check ---
    // A. Duplicate _weact_public_id on same post
    $duplicateMeta = $queryAssert($wpdb->get_results(
        "SELECT post_id, COUNT(*) as cnt
         FROM {$wpdb->prefix}postmeta
         WHERE meta_key = '_weact_public_id'
         GROUP BY post_id
         HAVING cnt > 1",
        ARRAY_A
    ), 'duplicate_meta_check');

    // B. Same UUID assigned to multiple posts (collision)
    $uuidCollisions = $queryAssert($wpdb->get_results(
        "SELECT meta_value as public_id, COUNT(DISTINCT post_id) as cnt
         FROM {$wpdb->prefix}postmeta
         WHERE meta_key = '_weact_public_id'
         GROUP BY meta_value
         HAVING cnt > 1",
        ARRAY_A
    ), 'uuid_collision_check');

    $census['identity_and_meta_anomalies'] = [
        'duplicate_meta_on_same_post_count' => count($duplicateMeta),
        'uuid_collision_across_posts_count' => count($uuidCollisions)
    ];

    // --- 5. Reconciliation: WP Canonical Posts vs Contents Read Model ---
    // A. weact_story posts
    $wpStories = $queryAssert($wpdb->get_results(
        "SELECT p.ID, p.post_status, p.post_password, p.post_date_gmt, m.meta_value as public_id
         FROM {$wpdb->prefix}posts p
         LEFT JOIN {$wpdb->prefix}postmeta m ON m.post_id = p.ID AND m.meta_key = '_weact_public_id'
         WHERE p.post_type = 'weact_story'",
        ARRAY_A
    ), 'wp_stories_query');

    // B. weact_contents domain rows
    $contentsRows = $queryAssert($wpdb->get_results(
        "SELECT public_id, slug, kind, publication_status, author_ref, deleted_at FROM {$prefix}contents",
        ARRAY_A
    ), 'contents_query');

    $contentsByUuid = [];
    foreach ($contentsRows as $cr) {
        $contentsByUuid[$cr['public_id']] = $cr;
    }

    $wpStoriesCount = count($wpStories);
    $wpWithUuidCount = 0;
    $mappedCount = 0;
    $stateMatches = 0;
    $stateMismatches = [];
    $matchedUuids = [];
    $nowGmt = gmdate('Y-m-d H:i:s');

    foreach ($wpStories as $ws) {
        $uuid = $ws['public_id'] ?? null;
        if (!empty($uuid)) {
            $wpWithUuidCount++;
            if (isset($contentsByUuid[$uuid])) {
                $mappedCount++;
                $matchedUuids[$uuid] = true;
                $cRow = $contentsByUuid[$uuid];

                // Actual Cms::isPublicPost & Cms.php syncPost mapping logic:
                // publication_status => self::isPublicPost($post) ? 'published' : ($post->post_status === 'trash' ? 'archived' : 'draft')
                $isPublic = ($ws['post_status'] === 'publish')
                    && ((string)($ws['post_password'] ?? '') === '')
                    && (preg_match('/^[1-9][0-9]{3}-[0-9]{2}-[0-9]{2} [0-9]{2}:[0-9]{2}:[0-9]{2}$/D', (string)($ws['post_date_gmt'] ?? '')) === 1)
                    && ((string)($ws['post_date_gmt'] ?? '') <= $nowGmt);

                $expectedStatus = $isPublic ? 'published' : ($ws['post_status'] === 'trash' ? 'archived' : 'draft');

                if ($cRow['publication_status'] === $expectedStatus) {
                    $stateMatches++;
                } else {
                    $stateMismatches[] = [
                        'wp_id' => (int)$ws['ID'],
                        'public_id' => $uuid,
                        'wp_status' => $ws['post_status'],
                        'is_public_post' => $isPublic,
                        'expected_content_status' => $expectedStatus,
                        'actual_content_status' => $cRow['publication_status']
                    ];
                }
            }
        }
    }

    $orphanContents = [];
    foreach ($contentsRows as $cr) {
        if (!isset($matchedUuids[$cr['public_id']])) {
            $orphanContents[] = [
                'public_id' => $cr['public_id'],
                'kind' => $cr['kind'],
                'is_tombstone' => ($cr['deleted_at'] !== null)
            ];
        }
    }

    $census['reconciliation_wp_vs_contents'] = [
        'wp_weact_stories_count' => $wpStoriesCount,
        'wp_stories_with_public_id' => $wpWithUuidCount,
        'contents_count' => count($contentsRows),
        'mapped_stories_count' => $mappedCount,
        'state_aligned_count' => $stateMatches,
        'state_mismatch_count' => count($stateMismatches),
        'orphan_contents_count' => count($orphanContents),
        'orphan_contents_summary' => $orphanContents
    ];

    // C. weact_page posts
    $wpPages = $queryAssert($wpdb->get_results(
        "SELECT ID, post_name, post_status FROM {$wpdb->prefix}posts WHERE post_type = 'weact_page'",
        ARRAY_A
    ), 'wp_pages_query');
    $census['reconciliation_wp_vs_contents']['wp_pages'] = array_map(fn($p) => [
        'wp_id' => (int)$p['ID'],
        'slug' => $p['post_name'],
        'status' => $p['post_status']
    ], $wpPages);

    // --- 6. Taxonomy & Tabs ---
    // Explicit _weact_board_tab
    $explicitBoardTabs = $queryAssert($wpdb->get_results(
        "SELECT m.meta_value as board_tab, COUNT(*) as cnt
         FROM {$wpdb->prefix}postmeta m
         JOIN {$wpdb->prefix}posts p ON p.ID = m.post_id
         WHERE p.post_type = 'weact_story' AND m.meta_key = '_weact_board_tab'
         GROUP BY m.meta_value",
        ARRAY_A
    ), 'explicit_board_tabs');

    // Content kinds (_weact_content_kind)
    $contentKinds = $queryAssert($wpdb->get_results(
        "SELECT m.meta_value as content_kind, COUNT(*) as cnt
         FROM {$wpdb->prefix}postmeta m
         JOIN {$wpdb->prefix}posts p ON p.ID = m.post_id
         WHERE p.post_type = 'weact_story' AND m.meta_key = '_weact_content_kind'
         GROUP BY m.meta_value",
        ARRAY_A
    ), 'content_kinds_breakdown');

    // Source URL counts
    $importSourceUrlsCount = $queryAssert($wpdb->get_var(
        "SELECT COUNT(DISTINCT m.post_id)
         FROM {$wpdb->prefix}postmeta m
         JOIN {$wpdb->prefix}posts p ON p.ID = m.post_id
         WHERE p.post_type = 'weact_story' AND m.meta_key = '_weact_cms_import_source_url' AND m.meta_value != ''"
    ), 'import_source_urls_count');

    $legacySourceUrlsCount = $queryAssert($wpdb->get_var(
        "SELECT COUNT(DISTINCT m.post_id)
         FROM {$wpdb->prefix}postmeta m
         JOIN {$wpdb->prefix}posts p ON p.ID = m.post_id
         WHERE p.post_type = 'weact_story' AND m.meta_key = '_weact_source_url' AND m.meta_value != ''"
    ), 'legacy_source_urls_count');

    // Taxonomy metadata per story for CmsCategory-equivalent resolution
    $storyMetaRows = $queryAssert($wpdb->get_results(
        "SELECT p.ID as post_id, m.meta_key, m.meta_value
         FROM {$wpdb->prefix}posts p
         JOIN {$wpdb->prefix}postmeta m ON m.post_id = p.ID
         WHERE p.post_type = 'weact_story'
           AND m.meta_key IN ('_weact_board_tab', '_weact_content_kind', '_weact_cms_import_source_url', '_weact_source_url')",
        ARRAY_A
    ), 'story_meta_taxonomy');

    $storyMetas = [];
    foreach ($storyMetaRows as $sm) {
        $pid = (int)$sm['post_id'];
        $storyMetas[$pid][$sm['meta_key']] = (string)$sm['meta_value'];
    }

    if (!class_exists(\Weact\CmsCategory::class)) {
        $cmsCategoryFile = dirname(__DIR__, 2) . '/wp-content/plugins/weact-core/src/CmsCategory.php';
        if (file_exists($cmsCategoryFile)) {
            require_once $cmsCategoryFile;
        }
    }

    if (!class_exists(\Weact\CmsCategory::class)) {
        throw new RuntimeException('Category resolver unavailable');
    }

    $resolvedCounts = [
        'rescue' => 0,
        'animal_updates' => 0,
        'press' => 0,
        'notice' => 0,
        'report' => 0
    ];

    foreach ($wpStories as $ws) {
        $pid = (int)$ws['ID'];
        $meta = $storyMetas[$pid] ?? [];

        // 1. Explicit _weact_board_tab
        $explicit = $meta['_weact_board_tab'] ?? '';
        if (in_array($explicit, ['rescue', 'animal_updates', 'press', 'notice', 'report'], true)) {
            $resolvedCounts[$explicit]++;
            continue;
        }

        // 2. Inferred from source URL via CmsCategory::fromSource
        // Empty import source falls back to legacy source via ?:
        $importSource = (string)($meta['_weact_cms_import_source_url'] ?? '');
        $legacySource = (string)($meta['_weact_source_url'] ?? '');
        $sourceUrl = $importSource !== '' ? $importSource : $legacySource;

        $inferredTab = null;
        if ($sourceUrl !== '' && class_exists(\Weact\CmsCategory::class)) {
            $inferredTab = \Weact\CmsCategory::fromSource($sourceUrl);
        }
        if ($inferredTab !== null) {
            $resolvedCounts[$inferredTab]++;
            continue;
        }

        // 3. Fallback to _weact_content_kind, then 'rescue'
        $kind = $meta['_weact_content_kind'] ?? '';
        if (in_array($kind, ['notice', 'report'], true)) {
            $resolvedCounts[$kind]++;
        } else {
            $resolvedCounts['rescue']++;
        }
    }

    $census['taxonomy_and_tabs'] = [
        'explicit_board_tabs' => $explicitBoardTabs,
        'content_kinds' => $contentKinds,
        'source_url_counts' => [
            'import_source_url_count' => (int)$importSourceUrlsCount,
            'legacy_source_url_count' => (int)$legacySourceUrlsCount
        ],
        'resolved_categories' => array_map(fn($tab, $cnt) => [
            'category' => $tab,
            'count' => $cnt
        ], array_keys($resolvedCounts), array_values($resolvedCounts))
    ];

    // --- 7. Authors & Roles Breakdown (Counts only, ZERO PII) ---
    $authorCounts = $queryAssert($wpdb->get_results(
        "SELECT post_author, COUNT(*) as cnt
         FROM {$wpdb->prefix}posts
         WHERE post_type IN ('weact_story','weact_page')
         GROUP BY post_author",
        ARRAY_A
    ), 'author_breakdown');
    $census['authors_and_roles']['post_authors_count'] = array_map(fn($a) => [
        'author_id' => (int)$a['post_author'],
        'post_count' => (int)$a['cnt']
    ], $authorCounts);

    // --- 8. URL Preservation & Routing ---
    $redirectsSummary = $queryAssert($wpdb->get_results(
        "SELECT http_status, enabled, COUNT(*) as cnt FROM {$prefix}redirects GROUP BY http_status, enabled",
        ARRAY_A
    ), 'redirects_summary');
    $census['url_preservation_and_routing']['redirects_summary'] = $redirectsSummary;
    $census['url_preservation_and_routing']['canonical_routing_spec'] = [
        'existing_canonical_urls' => [
            'animals_existing' => '/?animal=:uuid (or /?animal=:id)',
            'stories_existing' => '/?content=:uuid',
            'pages_existing' => '/?view=:key (about, volunteer, donate, stories)'
        ],
        'unadopted_proposed_next_urls' => [
            'animals_proposed' => '/animals/:slug (unadopted proposal)',
            'stories_proposed' => '/stories/:uuid (unadopted proposal)',
            'pages_proposed' => '/:slug (unadopted proposal)'
        ],
        'legacy_redirect_engine' => 'weactnew_weact_redirects table (301 target_path / 410 gone)'
    ];

    // --- 9. Deterministic Checksums ---
    // Animals Checksum
    $animalsForChecksum = $queryAssert($wpdb->get_results(
        "SELECT public_id, slug, publication_status, protection_status, adoption_status FROM {$prefix}animals ORDER BY public_id ASC",
        ARRAY_A
    ), 'animals_checksum_query');
    $animalLines = array_map(
        fn($a) => "{$a['public_id']}|{$a['slug']}|{$a['publication_status']}|{$a['protection_status']}|{$a['adoption_status']}",
        $animalsForChecksum
    );
    $census['checksums']['animals_sha256'] = hash('sha256', implode("\n", $animalLines));

    // Contents Checksum
    $contentsForChecksum = $queryAssert($wpdb->get_results(
        "SELECT public_id, slug, kind, publication_status, author_ref FROM {$prefix}contents ORDER BY public_id ASC",
        ARRAY_A
    ), 'contents_checksum_query');
    $contentLines = array_map(
        fn($c) => "{$c['public_id']}|{$c['slug']}|{$c['kind']}|{$c['publication_status']}|" . ($c['author_ref'] ?? ''),
        $contentsForChecksum
    );
    $census['checksums']['contents_sha256'] = hash('sha256', implode("\n", $contentLines));

    // Media Assets Checksum
    $mediaForChecksum = $queryAssert($wpdb->get_results(
        "SELECT public_id, original_sha256, mime_type, processing_status FROM {$prefix}media_assets ORDER BY public_id ASC",
        ARRAY_A
    ), 'media_checksum_query');
    $mediaLines = array_map(
        fn($m) => "{$m['public_id']}|{$m['original_sha256']}|{$m['mime_type']}|{$m['processing_status']}",
        $mediaForChecksum
    );
    $census['checksums']['media_assets_sha256'] = hash('sha256', implode("\n", $mediaLines));

    // Always rollback read-only transaction cleanly and verify
    $rb = $wpdb->query('ROLLBACK');
    if ($rb === false) {
        throw new RuntimeException("Database error in transaction rollback");
    }

    // Output strictly formatted JSON
    echo json_encode($census, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES) . "\n";

} catch (Throwable $e) {
    $wpdb->query('ROLLBACK');
    throw $e;
}
