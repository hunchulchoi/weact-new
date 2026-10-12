<?php

/**
 * Stage synthetic preview removal migration.
 *
 * Implements user-requested soft-deletion of 155 synthetic animals and 3 synthetic contents.
 *
 * Safety & Integrity Guards:
 * - Exact fixture matching from fixtures/animals.json (155) and fixtures/contents.json (3)
 * - Strict source_records guard: ANY source_record row (weact_public or others) linked to animal_id
 *   or content_id causes immediate rejection (fail-closed, synthetic fixtures must have 0 source records).
 * - All DB queries verify $wpdb->last_error immediately (fail-closed against silent cast to 0/null).
 * - Provenance check: actor_ref must only be synthetic seed or system collection events.
 * - Pre-delete integrity: row and gallery SHA256 must match weact_collection_hidden_baseline / hidden_content_baseline.
 * - Post-delete receipt: on initial apply, records atomic receipt in option '_weact_synthetic_preview_removed'.
 * - Exact idempotency: on rerun, already-deleted rows MUST match the post-delete receipt hashes, version,
 *   and timestamp (not a blind skip).
 * - Atomic transaction with row-level locks (FOR UPDATE in apply mode).
 * - Strict DML assertions: each UPDATE must affect exactly 1 row (=== 1).
 * - Read-only native leak audit: zero native WP posts link to synthetic public_ids (fail-closed).
 * - Default mode is strictly DRY-RUN.
 * - Apply mode requires WEACT_REMOVE_SYNTHETIC_PREVIEW=1 and WEACT_MIGRATION_MODE=apply.
 * - Retention: media_assets, animal_media, content_media, and state events are preserved.
 * - Zero MinIO / S3 deletions.
 */

global $wpdb;

if (!defined('ARRAY_A')) {
    define('ARRAY_A', 'ARRAY_A');
}

if (wp_get_environment_type() !== 'staging' || getenv('WEACT_DATA_SCOPE') !== 'weact-new' || $wpdb->prefix !== 'weactnew_') {
    throw new RuntimeException('Explicit scoped staging environment required (staging/weact-new/weactnew_)');
}

$mode = getenv('WEACT_MIGRATION_MODE') ?: 'dry-run';
if ($mode === 'apply') {
    if (getenv('WEACT_REMOVE_SYNTHETIC_PREVIEW') !== '1') {
        throw new RuntimeException('Explicit WEACT_REMOVE_SYNTHETIC_PREVIEW=1 required for apply mode');
    }
} elseif ($mode !== 'dry-run') {
    throw new RuntimeException("Unsupported migration mode '{$mode}'; allowed modes: dry-run, apply");
}

if (!function_exists('remove_synthetic_digest')) {
    function remove_synthetic_digest(array $v): string {
        $ordered = static function(array $v) use (&$ordered): array {
            if (!array_is_list($v)) ksort($v, SORT_STRING);
            foreach ($v as &$item) if (is_array($item)) $item = $ordered($item);
            return $v;
        };
        return hash('sha256', json_encode($ordered($v), JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES));
    }
}

if (!function_exists('remove_synthetic_json')) {
    function remove_synthetic_json(string $path): array {
        if (!is_file($path) || is_link($path) || filesize($path) > 8388608) {
            throw new RuntimeException("Required fixture file unavailable or exceeds size limit: {$path}");
        }
        $doc = json_decode(file_get_contents($path), true, 64, JSON_THROW_ON_ERROR);
        if (!is_array($doc)) {
            throw new RuntimeException("Invalid JSON fixture document: {$path}");
        }
        return $doc;
    }
}

$workspace = rtrim(getenv('WEACT_WORKSPACE_ROOT') ?: '/workspace', '/');
$animalsFixturePath = $workspace . '/fixtures/animals.json';
$contentsFixturePath = $workspace . '/fixtures/contents.json';

$animalsFixture = remove_synthetic_json($animalsFixturePath);
$fixtureAnimals = $animalsFixture['animals'] ?? null;
if (!is_array($fixtureAnimals) || count($fixtureAnimals) !== 155) {
    throw new RuntimeException('Exact 155 fixture animals required in fixtures/animals.json');
}

$contentsFixture = remove_synthetic_json($contentsFixturePath);
$fixtureContents = $contentsFixture['contents'] ?? null;
if (!is_array($fixtureContents) || count($fixtureContents) !== 3) {
    throw new RuntimeException('Exact 3 fixture contents required in fixtures/contents.json');
}

$hiddenBaseline = get_option('weact_collection_hidden_baseline', []);
if (!is_array($hiddenBaseline) || count($hiddenBaseline) !== 155) {
    throw new RuntimeException('Valid weact_collection_hidden_baseline option with 155 entries required');
}

$hiddenContentBaseline = get_option('weact_collection_hidden_content_baseline', []);
if (!is_array($hiddenContentBaseline) || count($hiddenContentBaseline) !== 3) {
    throw new RuntimeException('Valid weact_collection_hidden_content_baseline option with 3 entries required');
}

$removalReceipt = get_option('_weact_synthetic_preview_removed', null);
if ($removalReceipt !== null && !is_array($removalReceipt)) {
    throw new RuntimeException('Corrupted _weact_synthetic_preview_removed option in database');
}

$prefix = $wpdb->prefix . 'weact_';
$wpdb->suppress_errors(true);

// Strict fail-closed query execution helper
$queryAssert = static function(mixed $result, string $context = 'Database query failed') use ($wpdb): mixed {
    if (!empty($wpdb->last_error)) {
        throw new RuntimeException("{$context}: {$wpdb->last_error}");
    }
    return $result;
};

// 1. Audit Native WP Posts for unexpected synthetic CMS leaks (fail-closed)
$syntheticUuids = array_merge(
    array_column($fixtureContents, 'public_id'),
    array_column($fixtureAnimals, 'public_id')
);
$placeholders = implode(',', array_fill(0, count($syntheticUuids), '%s'));
$nativeLeakQuery = $wpdb->prepare(
    "SELECT p.ID, p.post_type, p.post_title, m.meta_key, m.meta_value
     FROM {$wpdb->prefix}posts p
     JOIN {$wpdb->prefix}postmeta m ON m.post_id = p.ID
     WHERE m.meta_key = '_weact_public_id' AND m.meta_value IN ($placeholders)",
    ...$syntheticUuids
);
$nativeLeaks = $queryAssert($wpdb->get_results($nativeLeakQuery, ARRAY_A), 'Native CMS leak audit query failed');
if (!is_array($nativeLeaks) || count($nativeLeaks) > 0) {
    throw new RuntimeException('Unexplained native CMS posts link to synthetic public_ids; refusing deletion');
}

// 2. Preflight Row Lock if in apply mode
if ($mode === 'apply') {
    $txStart = $queryAssert($wpdb->query('START TRANSACTION'), 'Failed to begin migration transaction');
    if ($txStart === false) {
        throw new RuntimeException('Failed to begin migration transaction');
    }
}

try {
    $lockClause = ($mode === 'apply') ? ' FOR UPDATE' : '';

    // --- Preflight 155 Animals ---
    $animalsToSoftDelete = [];
    $animalsAlreadyDeleted = 0;

    foreach ($fixtureAnimals as $f) {
        $uuid = $f['public_id'];
        $row = $queryAssert($wpdb->get_row($wpdb->prepare(
            "SELECT * FROM {$prefix}animals WHERE public_id = %s" . $lockClause,
            $uuid
        ), ARRAY_A), "Query for animal UUID {$uuid} failed");

        if (!$row) {
            throw new RuntimeException("Synthetic animal fixture UUID {$uuid} not found in database");
        }

        // Strict identity verification
        if ($row['name'] !== $f['name'] || $row['slug'] !== $f['slug']) {
            throw new RuntimeException("Synthetic animal fixture identity changed for UUID {$uuid}");
        }

        // Strict source_records check: ANY source_record row (weact_public or other) must reject!
        $anySources = $queryAssert($wpdb->get_var($wpdb->prepare(
            "SELECT COUNT(*) FROM {$prefix}source_records WHERE animal_id = %d",
            (int)$row['id']
        )), "Source records check for animal UUID {$uuid} failed");
        if ($anySources === null || (int)$anySources > 0) {
            throw new RuntimeException("Animal UUID {$uuid} has source_records attached (count={$anySources}); refusing deletion");
        }

        // Provenance event check: actor_ref must only be synthetic seed, baseline collection, or our audit
        $events = $queryAssert($wpdb->get_results($wpdb->prepare(
            "SELECT DISTINCT actor_ref FROM {$prefix}animal_state_events WHERE animal_id = %d",
            (int)$row['id']
        ), ARRAY_A), "Events check for animal UUID {$uuid} failed");
        $allowedActors = ['synthetic-fixture-seed', 'weact-public-import-2026-10-09', 'user_request:remove_synthetic_preview'];
        foreach ($events as $ev) {
            if (!in_array($ev['actor_ref'] ?? '', $allowedActors, true)) {
                throw new RuntimeException("Animal UUID {$uuid} has unauthorized operator event: " . ($ev['actor_ref'] ?? 'null'));
            }
        }

        // Gallery fetch
        $gallery = $queryAssert($wpdb->get_results($wpdb->prepare(
            "SELECT * FROM {$prefix}animal_media WHERE animal_id = %d ORDER BY position, asset_id",
            (int)$row['id']
        ), ARRAY_A), "Gallery query for animal UUID {$uuid} failed");

        // Pre-delete vs Idempotent check
        if ($row['deleted_at'] === null) {
            // Must match pre-delete hidden baseline
            $baselineEntry = $hiddenBaseline[$uuid] ?? null;
            if (!$baselineEntry) {
                throw new RuntimeException("Animal UUID {$uuid} missing from weact_collection_hidden_baseline");
            }
            if (!hash_equals($baselineEntry['row_sha256'] ?? '', remove_synthetic_digest($row))) {
                throw new RuntimeException("Animal UUID {$uuid} row digest mismatch against hidden baseline");
            }
            if (!hash_equals($baselineEntry['gallery_sha256'] ?? '', remove_synthetic_digest($gallery))) {
                throw new RuntimeException("Animal UUID {$uuid} gallery digest mismatch against hidden baseline");
            }
            $animalsToSoftDelete[] = $row;
        } else {
            // Already deleted: MUST verify against exact post-delete removal receipt!
            if (!$removalReceipt || !isset($removalReceipt['animals'][$uuid])) {
                throw new RuntimeException("Animal UUID {$uuid} marked deleted but missing from _weact_synthetic_preview_removed receipt");
            }
            $receiptEntry = $removalReceipt['animals'][$uuid];
            if ($receiptEntry['deleted_at'] !== $row['deleted_at']) {
                throw new RuntimeException("Animal UUID {$uuid} deleted_at timestamp mismatch against removal receipt");
            }
            if ((string)$receiptEntry['version'] !== (string)$row['version']) {
                throw new RuntimeException("Animal UUID {$uuid} version mismatch against removal receipt");
            }
            if (!hash_equals($receiptEntry['row_sha256'] ?? '', remove_synthetic_digest($row))) {
                throw new RuntimeException("Animal UUID {$uuid} row digest mismatch against removal receipt");
            }
            if (!hash_equals($receiptEntry['gallery_sha256'] ?? '', remove_synthetic_digest($gallery))) {
                throw new RuntimeException("Animal UUID {$uuid} gallery digest mismatch against removal receipt");
            }
            $animalsAlreadyDeleted++;
        }
    }

    // --- Preflight 3 Contents ---
    $contentsToSoftDelete = [];
    $contentsAlreadyDeleted = 0;

    foreach ($fixtureContents as $f) {
        $uuid = $f['public_id'];
        $row = $queryAssert($wpdb->get_row($wpdb->prepare(
            "SELECT * FROM {$prefix}contents WHERE public_id = %s" . $lockClause,
            $uuid
        ), ARRAY_A), "Query for content UUID {$uuid} failed");

        if (!$row) {
            throw new RuntimeException("Synthetic content fixture UUID {$uuid} not found in database");
        }

        // Strict identity and ownership check
        if ($row['title'] !== $f['title'] || $row['slug'] !== $f['slug'] || $row['author_ref'] !== 'synthetic-content-seed') {
            throw new RuntimeException("Synthetic content fixture identity or author_ref changed for UUID {$uuid}");
        }

        // Strict source_records check: ANY source_record row must reject!
        $contentSources = $queryAssert($wpdb->get_var($wpdb->prepare(
            "SELECT COUNT(*) FROM {$prefix}source_records WHERE content_id = %d",
            (int)$row['id']
        )), "Source records check for content UUID {$uuid} failed");
        if ($contentSources === null || (int)$contentSources > 0) {
            throw new RuntimeException("Synthetic content UUID {$uuid} has source_records attached (count={$contentSources}); refusing deletion");
        }

        // Pre-delete vs Idempotent check
        if ($row['deleted_at'] === null) {
            $baselineContentEntry = $hiddenContentBaseline[$uuid] ?? null;
            if (!$baselineContentEntry || !hash_equals($baselineContentEntry['row_sha256'] ?? '', remove_synthetic_digest($row))) {
                throw new RuntimeException("Synthetic content UUID {$uuid} row digest mismatch against hidden content baseline");
            }
            $contentsToSoftDelete[] = $row;
        } else {
            // Already deleted: MUST verify against exact post-delete removal receipt!
            if (!$removalReceipt || !isset($removalReceipt['contents'][$uuid])) {
                throw new RuntimeException("Content UUID {$uuid} marked deleted but missing from _weact_synthetic_preview_removed receipt");
            }
            $contentReceiptEntry = $removalReceipt['contents'][$uuid];
            if ($contentReceiptEntry['deleted_at'] !== $row['deleted_at']) {
                throw new RuntimeException("Content UUID {$uuid} deleted_at timestamp mismatch against removal receipt");
            }
            if (!hash_equals($contentReceiptEntry['row_sha256'] ?? '', remove_synthetic_digest($row))) {
                throw new RuntimeException("Content UUID {$uuid} row digest mismatch against removal receipt");
            }
            $contentsAlreadyDeleted++;
        }
    }

    // Invariant: all 155 animals and 3 contents must be either ready to delete or already deleted
    if ((count($animalsToSoftDelete) + $animalsAlreadyDeleted) !== 155) {
        throw new RuntimeException('Incomplete animal preflight verification');
    }
    if ((count($contentsToSoftDelete) + $contentsAlreadyDeleted) !== 3) {
        throw new RuntimeException('Incomplete content preflight verification');
    }

    // --- Execute DML only if mode === apply ---
    $animalsSoftDeleted = 0;
    $contentsSoftDeleted = 0;

    if ($mode === 'apply') {
        $now = (new DateTimeImmutable('now', new DateTimeZone('UTC')))->format('Y-m-d H:i:s.u');
        $animalReceiptMap = $removalReceipt['animals'] ?? [];
        $contentReceiptMap = $removalReceipt['contents'] ?? [];

        // Soft delete animals
        foreach ($animalsToSoftDelete as $a) {
            $updated = $wpdb->query($wpdb->prepare(
                "UPDATE {$prefix}animals
                 SET deleted_at = %s,
                     publication_status = 'hidden',
                     version = version + 1,
                     updated_at = %s
                 WHERE id = %d AND deleted_at IS NULL",
                $now,
                $now,
                (int)$a['id']
            ));
            $queryAssert($updated, "UPDATE failed on animal ID {$a['id']}");
            if ($updated !== 1) {
                throw new RuntimeException("UPDATE animal ID {$a['id']} affected {$updated} rows; expected exactly 1");
            }

            // Insert audit state event
            $eventInserted = $wpdb->insert(
                $prefix . 'animal_state_events',
                [
                    'animal_id' => (int)$a['id'],
                    'axis' => 'publication',
                    'old_value' => $a['publication_status'],
                    'new_value' => 'hidden',
                    'actor_ref' => 'user_request:remove_synthetic_preview',
                    'reason' => 'User request: remove synthetic preview fixtures from stage',
                    'occurred_at' => $now
                ]
            );
            $queryAssert($eventInserted, "Failed to record audit event for animal ID {$a['id']}");
            if ($eventInserted === false) {
                throw new RuntimeException("Failed to record audit event for animal ID {$a['id']}");
            }

            // Re-fetch post-delete row for exact receipt digest
            $postRow = $queryAssert($wpdb->get_row($wpdb->prepare(
                "SELECT * FROM {$prefix}animals WHERE id = %d",
                (int)$a['id']
            ), ARRAY_A), "Re-fetch animal ID {$a['id']} failed");
            if (!$postRow || $postRow['deleted_at'] === null) {
                throw new RuntimeException("Post-delete assertion failed for animal ID {$a['id']}");
            }

            $gallery = $queryAssert($wpdb->get_results($wpdb->prepare(
                "SELECT * FROM {$prefix}animal_media WHERE animal_id = %d ORDER BY position, asset_id",
                (int)$a['id']
            ), ARRAY_A), "Re-fetch gallery for animal ID {$a['id']} failed");

            $animalReceiptMap[$a['public_id']] = [
                'id' => (string)$a['id'],
                'version' => (string)$postRow['version'],
                'deleted_at' => (string)$postRow['deleted_at'],
                'row_sha256' => remove_synthetic_digest($postRow),
                'gallery_sha256' => remove_synthetic_digest($gallery)
            ];

            $animalsSoftDeleted++;
        }

        // Soft delete contents
        foreach ($contentsToSoftDelete as $c) {
            $updated = $wpdb->query($wpdb->prepare(
                "UPDATE {$prefix}contents
                 SET deleted_at = %s,
                     publication_status = 'hidden',
                     updated_at = %s
                 WHERE id = %d AND deleted_at IS NULL",
                $now,
                $now,
                (int)$c['id']
            ));
            $queryAssert($updated, "UPDATE failed on content ID {$c['id']}");
            if ($updated !== 1) {
                throw new RuntimeException("UPDATE content ID {$c['id']} affected {$updated} rows; expected exactly 1");
            }

            // Re-fetch post-delete row for exact receipt digest
            $postContentRow = $queryAssert($wpdb->get_row($wpdb->prepare(
                "SELECT * FROM {$prefix}contents WHERE id = %d",
                (int)$c['id']
            ), ARRAY_A), "Re-fetch content ID {$c['id']} failed");
            if (!$postContentRow || $postContentRow['deleted_at'] === null) {
                throw new RuntimeException("Post-delete assertion failed for content ID {$c['id']}");
            }

            $contentReceiptMap[$c['public_id']] = [
                'id' => (string)$c['id'],
                'deleted_at' => (string)$postContentRow['deleted_at'],
                'row_sha256' => remove_synthetic_digest($postContentRow)
            ];

            $contentsSoftDeleted++;
        }

        // Pre-commit Invariant check
        if ($animalsSoftDeleted !== count($animalsToSoftDelete)) {
            throw new RuntimeException("Animal soft-delete count mismatch: {$animalsSoftDeleted} vs " . count($animalsToSoftDelete));
        }
        if ($contentsSoftDeleted !== count($contentsToSoftDelete)) {
            throw new RuntimeException("Content soft-delete count mismatch: {$contentsSoftDeleted} vs " . count($contentsToSoftDelete));
        }
        if (count($animalReceiptMap) !== 155) {
            throw new RuntimeException("Animal receipt map count invariant violated: " . count($animalReceiptMap) . " != 155");
        }
        if (count($contentReceiptMap) !== 3) {
            throw new RuntimeException("Content receipt map count invariant violated: " . count($contentReceiptMap) . " != 3");
        }

        // Persist atomic removal receipt in options table within the same transaction
        $finalReceipt = [
            'removed_at' => $now,
            'actor' => 'user_request:remove_synthetic_preview',
            'animals' => $animalReceiptMap,
            'contents' => $contentReceiptMap
        ];
        $optSaved = update_option('_weact_synthetic_preview_removed', $finalReceipt, false);
        if ($optSaved === false && get_option('_weact_synthetic_preview_removed') !== $finalReceipt) {
            throw new RuntimeException('Failed to save _weact_synthetic_preview_removed receipt option');
        }
        $queryAssert(true, 'Failed to save _weact_synthetic_preview_removed receipt option');

        $txCommit = $queryAssert($wpdb->query('COMMIT'), 'Failed to commit migration transaction');
        if ($txCommit === false) {
            throw new RuntimeException('Failed to commit migration transaction');
        }
    }

    $result = [
        'mode' => $mode,
        'scope' => 'weact-new',
        'status' => ($mode === 'apply') ? 'applied_successfully' : 'dry_run_preflight_passed',
        'animals' => [
            'fixture_total' => count($fixtureAnimals),
            'matched_in_db' => count($fixtureAnimals),
            'ready_to_soft_delete' => count($animalsToSoftDelete),
            'already_deleted' => $animalsAlreadyDeleted,
            'soft_deleted_count' => $animalsSoftDeleted
        ],
        'contents' => [
            'fixture_total' => count($fixtureContents),
            'matched_in_db' => count($fixtureContents),
            'ready_to_soft_delete' => count($contentsToSoftDelete),
            'already_deleted' => $contentsAlreadyDeleted,
            'soft_deleted_count' => $contentsSoftDeleted
        ],
        'guards_verified' => [
            'exact_fixture_uuids_slugs_names' => true,
            'strict_zero_source_records' => true,
            'actor_event_provenance_clean' => true,
            'hidden_baseline_predelete_hashes_verified' => true,
            'postdelete_receipt_idempotency_verified' => ($animalsAlreadyDeleted > 0 || $contentsAlreadyDeleted > 0),
            'native_wp_posts_projection_clean' => true,
            'fk_media_history_retention_preserved' => true,
            'no_minio_s3_deletions' => true
        ]
    ];

    echo json_encode($result, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE) . "\n";

} catch (Throwable $e) {
    if ($mode === 'apply') {
        $wpdb->query('ROLLBACK');
    }
    throw $e;
}
