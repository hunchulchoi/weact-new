<?php
/**
 * WK158999-19 HTML cache fixture helpers (stage only).
 * Modes via WEACT_TEST_MODE: setup|update|hide|cleanup|probe
 * Own run-scoped synthetic animals + operator only. Never print secrets.
 * stdout markers: WEACT_TEST_ANIMAL=<uuid> (sanitized).
 *
 * Media: no photos in this suite — do not delete media_assets (shared risk).
 * When photos are added later: require uploaded_by_ref exact match, original
 * key/filename containing this run UUID marker, zero external animal/content
 * refs, then FK-order deletes with each false-checked.
 */
global $wpdb;
if (
    wp_get_environment_type() !== 'staging'
    || getenv('WEACT_STAGE_TEST_ALLOW') !== '1'
    || $wpdb->prefix !== 'weactnew_'
) {
    throw new RuntimeException('HTML cache suite requires staging + WEACT_STAGE_TEST_ALLOW=1 + weactnew_');
}
if (!class_exists('Weact\\Repository')) {
    throw new RuntimeException('Repository not loaded');
}

$mode = getenv('WEACT_TEST_MODE') ?: 'probe';
$run = getenv('WEACT_TEST_RUN_ID');
if (!is_string($run) || !preg_match('/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/D', $run)) {
    throw new RuntimeException('WEACT_TEST_RUN_ID required');
}
$runKey = substr(str_replace('-', '', $run), 0, 12);
$tag = 'cache-' . $runKey;
$slug = 'cache-animal-' . $runKey;
$namePrefix = '합성캐시-' . $runKey;
$allowedNames = [$namePrefix . '-v1', $namePrefix . '-v2'];
$login = $tag . '-op';
$email = $login . '@example.invalid';
$role = 'weact_operator';
$repo = new \Weact\Repository($wpdb);

require_once ABSPATH . 'wp-admin/includes/user.php';

function cache_db_ok($wpdb)
{
    if ($wpdb->last_error) {
        throw new RuntimeException('Database operation failed');
    }
}

function cache_delete_ok($result)
{
    if ($result === false) {
        throw new RuntimeException('Database operation failed');
    }
}

function cache_assert_own_animal(array $row, $slug, array $allowedNames)
{
    if (($row['slug'] ?? '') !== $slug) {
        throw new RuntimeException('ownership: slug mismatch');
    }
    if (!in_array((string)($row['name'] ?? ''), $allowedNames, true)) {
        throw new RuntimeException('ownership: name mismatch');
    }
}

function cache_find_by_slug($repo, $wpdb, $slug)
{
    $id = $wpdb->get_var($wpdb->prepare(
        "SELECT public_id FROM {$wpdb->prefix}weact_animals WHERE slug=%s AND deleted_at IS NULL LIMIT 1",
        $slug
    ));
    cache_db_ok($wpdb);
    if (!is_string($id) || $id === '') {
        return null;
    }
    return $repo->get($id);
}

function cache_delete_operator($login, $email, $role)
{
    $user = get_user_by('login', $login);
    if (!$user) {
        return;
    }
    if ((string)$user->user_email !== $email) {
        throw new RuntimeException('ownership: operator email mismatch');
    }
    $roles = (array)$user->roles;
    if (!in_array($role, $roles, true)) {
        throw new RuntimeException('ownership: operator role mismatch');
    }
    if (!wp_delete_user((int)$user->ID)) {
        throw new RuntimeException('operator delete failed');
    }
    $gone = get_user_by('login', $login);
    if ($gone) {
        throw new RuntimeException('operator still present');
    }
}

function cache_ensure_operator($login, $email, $role)
{
    $existing = get_user_by('login', $login);
    if ($existing) {
        if ((string)$existing->user_email !== $email) {
            throw new RuntimeException('operator login collision');
        }
        if (!in_array($role, (array)$existing->roles, true)) {
            throw new RuntimeException('operator role collision');
        }
        return (int)$existing->ID;
    }
    $operatorId = wp_insert_user([
        'user_login' => $login,
        'user_pass' => wp_generate_password(32, true, true),
        'user_email' => $email,
        'role' => $role,
    ]);
    if (is_wp_error($operatorId)) {
        throw new RuntimeException('operator create failed');
    }
    $user = get_user_by('id', (int)$operatorId);
    if (
        !$user
        || (string)$user->user_login !== $login
        || (string)$user->user_email !== $email
        || !in_array($role, (array)$user->roles, true)
    ) {
        throw new RuntimeException('operator create ownership failed');
    }
    return (int)$operatorId;
}

function cache_cleanup_uuid($repo, $wpdb, $uuid, $slug, array $allowedNames)
{
    if (!is_string($uuid) || !preg_match('/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/D', $uuid)) {
        throw new RuntimeException('cleanup requires UUID');
    }
    $row = $repo->get($uuid);
    if ($row === null) {
        $row = $wpdb->get_row($wpdb->prepare(
            "SELECT id, public_id, slug, name FROM {$wpdb->prefix}weact_animals WHERE public_id=%s LIMIT 1",
            $uuid
        ), ARRAY_A);
        cache_db_ok($wpdb);
        if (!is_array($row)) {
            return;
        }
    }
    cache_assert_own_animal($row, $slug, $allowedNames);
    $animalId = (int)$row['id'];
    // Link rows only — never delete media_assets (shared asset risk). No photos yet.
    cache_delete_ok($wpdb->delete($wpdb->prefix . 'weact_animal_media', ['animal_id' => $animalId]));
    cache_delete_ok($wpdb->delete($wpdb->prefix . 'weact_animal_content', ['animal_id' => $animalId]));
    cache_delete_ok($wpdb->delete($wpdb->prefix . 'weact_animal_state_events', ['animal_id' => $animalId]));
    cache_delete_ok($wpdb->delete($wpdb->prefix . 'weact_animals', [
        'id' => $animalId,
        'public_id' => $uuid,
        'slug' => $slug,
    ]));
    cache_db_ok($wpdb);
    foreach (
        [
            'weact_animal_media' => 'animal_id',
            'weact_animal_content' => 'animal_id',
            'weact_animal_state_events' => 'animal_id',
        ] as $table => $col
    ) {
        $left = (int)$wpdb->get_var($wpdb->prepare(
            "SELECT COUNT(*) FROM {$wpdb->prefix}{$table} WHERE {$col}=%d",
            $animalId
        ));
        cache_db_ok($wpdb);
        if ($left !== 0) {
            throw new RuntimeException('cleanup residue: ' . $table);
        }
    }
    $leftAnimal = (int)$wpdb->get_var($wpdb->prepare(
        "SELECT COUNT(*) FROM {$wpdb->prefix}weact_animals WHERE id=%d OR public_id=%s OR slug=%s",
        $animalId,
        $uuid,
        $slug
    ));
    cache_db_ok($wpdb);
    if ($leftAnimal !== 0) {
        throw new RuntimeException('cleanup residue: animals');
    }
}

$uuidEnv = getenv('WEACT_TEST_UUID');
$operatorId = null;
$createdOperator = false;

try {
    if ($mode === 'cleanup') {
        if (!is_string($uuidEnv) || !preg_match('/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/D', $uuidEnv)) {
            throw new RuntimeException('cleanup requires WEACT_TEST_UUID');
        }
        cache_cleanup_uuid($repo, $wpdb, $uuidEnv, $slug, $allowedNames);
        cache_delete_operator($login, $email, $role);
        echo "WEACT_TEST_CLEANUP=ok\n";
        exit(0);
    }

    if ($mode === 'probe') {
        echo "WEACT_TEST_PROBE=ok\n";
        echo "WEACT_TEST_TAG=" . $tag . "\n";
        exit(0);
    }

    $operatorId = cache_ensure_operator($login, $email, $role);
    $createdOperator = true;
    $opActor = 'wp:' . (int)$operatorId;
    wp_set_current_user((int)$operatorId);

    if ($mode === 'setup') {
        $existing = cache_find_by_slug($repo, $wpdb, $slug);
        if ($existing) {
            cache_assert_own_animal($existing, $slug, $allowedNames);
            $uuid = $existing['public_id'];
        } else {
            $uuid = wp_generate_uuid4();
            if (!preg_match('/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/D', $uuid)) {
                throw new RuntimeException('generated UUID invalid');
            }
            $row = $repo->save([
                'public_id' => $uuid,
                'slug' => $slug,
                'name' => $namePrefix . '-v1',
                'species_code' => 'dog',
                'sex' => 'unknown',
                'personality_text' => 'cache-marker-v1-' . $runKey,
            ], 'operator', $opActor, null, '');
            $row = $repo->save(
                array_replace($row, [
                    'publication_status' => 'published',
                    'adoption_status' => 'available',
                    'application_status' => 'open',
                    'adoption_application_url' => 'https://example.org/cache-apply',
                    'protection_status' => 'in_care',
                ]),
                'operator',
                $opActor,
                (int)$row['version'],
                'cache publish'
            );
            $uuid = $row['public_id'];
        }
        // Marker emitted = test owns teardown. Do not cleanup after this point.
        echo 'WEACT_TEST_ANIMAL=' . $uuid . "\n";
        echo 'WEACT_TEST_MARKER=cache-marker-v1-' . $runKey . "\n";
        exit(0);
    }

    if (!is_string($uuidEnv) || !preg_match('/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/D', $uuidEnv)) {
        throw new RuntimeException($mode . ' requires WEACT_TEST_UUID');
    }
    $row = $repo->get($uuidEnv);
    if ($row === null) {
        throw new RuntimeException('animal missing');
    }
    cache_assert_own_animal($row, $slug, $allowedNames);

    if ($mode === 'update') {
        $updated = $repo->save(
            array_replace($row, [
                'name' => $namePrefix . '-v2',
                'personality_text' => 'cache-marker-v2-' . $runKey,
            ]),
            'operator',
            $opActor,
            (int)$row['version'],
            'cache update'
        );
        echo 'WEACT_TEST_ANIMAL=' . $updated['public_id'] . "\n";
        echo 'WEACT_TEST_MARKER=cache-marker-v2-' . $runKey . "\n";
        exit(0);
    }

    if ($mode === 'hide') {
        $hidden = $repo->save(
            array_replace($row, [
                'publication_status' => 'hidden',
                'application_status' => 'closed',
            ]),
            'operator',
            $opActor,
            (int)$row['version'],
            'cache hide'
        );
        echo 'WEACT_TEST_ANIMAL=' . $hidden['public_id'] . "\n";
        echo "WEACT_TEST_HIDDEN=1\n";
        exit(0);
    }

    throw new RuntimeException('unknown mode');
} catch (Throwable $e) {
    // setup failure before marker: best-effort animal + own operator. Marker never printed here.
    if ($mode === 'setup') {
        try {
            $row = cache_find_by_slug($repo, $wpdb, $slug);
            if ($row) {
                cache_cleanup_uuid($repo, $wpdb, $row['public_id'], $slug, $allowedNames);
            }
        } catch (Throwable $ignored) {
        }
    }
    if ($createdOperator || $mode === 'setup') {
        try {
            cache_delete_operator($login, $email, $role);
        } catch (Throwable $ignored) {
        }
    }
    throw new RuntimeException('html-cache fixture failed');
}
