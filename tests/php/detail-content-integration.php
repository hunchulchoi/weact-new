<?php
// WK158999-11 detail-content contract — wp eval-file inside the wpcli service.
// Requires explicit stage scope; touches only this run's synthetic rows.
// WEACT_TEST_MODE: full (default, assertions+cleanup) | setup | cleanup.
global $wpdb;
$run = getenv('WEACT_TEST_RUN_ID');
if (wp_get_environment_type() !== 'staging'
    || getenv('WEACT_STAGE_TEST_ALLOW') !== '1'
    || $wpdb->prefix !== 'weactnew_'
    || !preg_match('/^[0-9a-f-]{36}$/D', $run ?: '')) {
    throw new RuntimeException('Explicit WEACT stage scope required');
}
$mode = getenv('WEACT_TEST_MODE') ?: 'full';
$prefix = $wpdb->prefix . 'weact_';
$login = 'weactnew-detail-' . substr(str_replace('-', '', $run), 0, 12);
global $assertions;
$assertions = 0;
function weact_assert($actual, $expected, $message) {
    global $assertions;
    $assertions++;
    if ($actual !== $expected) {
        throw new RuntimeException($message . ': ' . json_encode([$actual, $expected], JSON_UNESCAPED_UNICODE));
    }
}
if (!class_exists('Weact\Repository')) {
    throw new RuntimeException('Repository not implemented');
}

function detail_cleanup($wpdb, $prefix, $uuid, $login) {
    $row = $wpdb->get_row($wpdb->prepare(
        "SELECT id FROM {$prefix}animals WHERE public_id=%s", $uuid), ARRAY_A);
    if ($row) {
        foreach (['external_links', 'animal_media', 'animal_state_events'] as $table) {
            $wpdb->delete($prefix . $table, ['animal_id' => $row['id']]);
        }
        $wpdb->delete($prefix . 'animals', ['id' => $row['id']]);
    }
    $user = get_user_by('login', $login);
    if ($user) {
        require_once ABSPATH . 'wp-admin/includes/user.php';
        wp_delete_user($user->ID);
    }
}

$VIDEOS = [
    ['url' => 'https://youtu.be/AbCdEfGhIj1', 'label' => '합성 영상 짧은링크'],
    ['url' => 'https://www.youtube.com/watch?v=AbCdEfGhIj2', 'label' => '합성 영상 watch'],
    ['url' => 'https://vimeo.com/123456789', 'label' => '합성 영상 vimeo'],
];

if ($mode === 'cleanup') {
    $uuid = getenv('WEACT_TEST_UUID');
    if (!preg_match('/^[0-9a-f-]{36}$/D', $uuid ?: '')) {
        throw new RuntimeException('WEACT_TEST_UUID required for cleanup');
    }
    detail_cleanup($wpdb, $prefix, $uuid, $login);
    echo "detail-content cleanup done\n";
    return;
}

$repo = new \Weact\Repository($wpdb);
$id = wp_insert_user(['user_login' => $login,
    'user_pass' => wp_generate_password(32), 'role' => 'weact_operator']);
if (is_wp_error($id)) {
    throw new RuntimeException('Test user creation failed');
}
wp_set_current_user($id);
$uuid = wp_generate_uuid4();
$input = [
    'name' => '합성 상세-' . substr($run, 0, 8),
    'species_code' => 'cat', 'public_id' => $uuid,
    'slug' => 'detail-' . substr(str_replace('-', '', $run), 0, 12),
    'neuter_status' => 'neutered', 'breed_label' => '코리안 숏헤어',
    'size_label' => '소형', 'rescue_date' => '2024-03-02',
    'rescue_location' => '합성 구조 장소', 'rescue_project' => '합성 프로젝트',
    'videos' => $VIDEOS,
];

if ($mode === 'setup') {
    try {
        $animal = $repo->save($input, 'operator', 'wp:' . $id, null);
        $current = $repo->get($uuid);
        $repo->save(array_replace($current, ['publication_status' => 'published',
            'application_status' => 'open']), 'operator', 'wp:' . $id,
            $current['version'], 'setup for browser checks');
    } catch (\Throwable $failure) {
        detail_cleanup($wpdb, $prefix, $uuid, $login);
        wp_set_current_user(0);
        throw $failure;
    }
    echo 'WEACT_TEST_ANIMAL=' . $uuid . "\n";
    return;
}

$animal = null;
try {
    $animal = $repo->save($input, 'operator', 'wp:' . $id, null);

    // Manage GET exposes normalized videos.
    $request = new WP_REST_Request('GET', '/weact/v1/manage/animals/' . $uuid);
    $data = rest_do_request($request)->get_data();
    weact_assert(count($data['videos'] ?? []), 3, 'Manage GET returns videos');
    $providers = ['youtube', 'youtube', 'vimeo'];
    $canonical = ['https://www.youtube.com/watch?v=AbCdEfGhIj1',
        'https://www.youtube.com/watch?v=AbCdEfGhIj2',
        'https://vimeo.com/123456789'];
    foreach ($data['videos'] as $i => $entry) {
        weact_assert($entry['url'] ?? null, $canonical[$i],
            'Video url canonicalized');
        weact_assert(strtolower($entry['provider'] ?? ''), $providers[$i],
            'Computed provider');
        $embed_host = parse_url($entry['embed_url'] ?? '', PHP_URL_HOST);
        weact_assert(in_array($embed_host, ['www.youtube-nocookie.com',
            'player.vimeo.com'], true), true,
            'Computed embed_url host allowlisted');
        weact_assert(!empty($entry['label']), true, 'Video label kept');
    }

    // Public projection carries rescue + change-date fields.
    $current = $repo->get($uuid);
    $repo->save(array_replace($current, ['publication_status' => 'published',
        'application_status' => 'open']), 'operator', 'wp:' . $id,
        $current['version'], 'publish for public projection');
    wp_set_current_user(0);
    $request = new WP_REST_Request('GET', '/weact/v1/animals/' . $uuid);
    $public = rest_do_request($request)->get_data();
    foreach (['rescue_date', 'rescue_location', 'rescue_project',
              'adoption_changed_at'] as $key) {
        weact_assert(array_key_exists($key, $public), true,
            'Public projection missing ' . $key);
    }
    weact_assert($public['rescue_date'], '2024-03-02', 'Public rescue_date');
    weact_assert($public['rescue_location'], '합성 구조 장소', 'Public rescue_location');
    weact_assert($public['rescue_project'], '합성 프로젝트', 'Public rescue_project');
    weact_assert($public['neuter_status'], 'neutered', 'Public neuter_status');
    weact_assert($public['breed_label'], '코리안 숏헤어', 'Public breed_label');
    weact_assert($public['size_label'], '소형', 'Public size_label');

    // Stale version is rejected atomically when videos change.
    wp_set_current_user($id);
    $before = $repo->get($uuid);
    $staleRejected = false;
    try {
        $repo->save(array_replace($before, ['videos' => [$VIDEOS[0]]]),
            'operator', 'wp:' . $id, $before['version'] - 1, 'stale videos');
    } catch (\Throwable $expected) {
        $staleRejected = true;
    }
    weact_assert($staleRejected, true, 'Stale version rejected on video update');
    $request = new WP_REST_Request('GET', '/weact/v1/manage/animals/' . $uuid);
    weact_assert(count(rest_do_request($request)->get_data()['videos'] ?? []),
        3, 'Stale write left videos intact');

    // Invalid video inputs are rejected and leave data unchanged.
    weact_assert(class_exists('Weact\ExternalVideo'), true,
        'ExternalVideo::normalizeEntries exists');
    $invalid = [
        'javascript scheme' => [['url' => 'javascript:alert(1)', 'label' => 'x']],
        'userinfo' => [['url' => 'https://user:pw@www.youtube.com/watch?v=AbCdEfGhIj3', 'label' => 'x']],
        'explicit port' => [['url' => 'https://www.youtube.com:8443/watch?v=AbCdEfGhIj3', 'label' => 'x']],
        'host spoof' => [['url' => 'https://youtu.be.evil.com/AbCdEfGhIj3', 'label' => 'x']],
        'arbitrary host' => [['url' => 'https://evil.example.com/v/AbCdEfGhIj3', 'label' => 'x']],
        'traversal' => [['url' => 'https://www.youtube.com/watch/../AbCdEfGhIj3', 'label' => 'x']],
        'bad id length' => [['url' => 'https://youtu.be/AbCdEfGhIj', 'label' => 'x']],
        'duplicate' => [
            ['url' => 'https://youtu.be/AbCdEfGhIj1', 'label' => 'a'],
            ['url' => 'https://www.youtube.com/watch?v=AbCdEfGhIj1', 'label' => 'b'],
        ],
        'more than three' => [
            $VIDEOS[0], $VIDEOS[1], $VIDEOS[2],
            ['url' => 'https://youtu.be/AbCdEfGhIj4', 'label' => 'fourth'],
        ],
    ];
    foreach ($invalid as $case => $videos) {
        $rejected = false;
        try {
            \Weact\ExternalVideo::normalizeEntries($videos);
        } catch (\Throwable $expected) {
            $rejected = true;
        }
        weact_assert($rejected, true, 'Invalid video rejected: ' . $case);
        $rejected = false;
        $current = $repo->get($uuid);
        try {
            $repo->save(array_replace($current, ['videos' => $videos]),
                'operator', 'wp:' . $id, $current['version'], 'invalid ' . $case);
        } catch (\Throwable $expected) {
            $rejected = true;
        }
        weact_assert($rejected, true, 'Save rejects invalid video: ' . $case);
    }
    $request = new WP_REST_Request('GET', '/weact/v1/manage/animals/' . $uuid);
    weact_assert(count(rest_do_request($request)->get_data()['videos'] ?? []),
        3, 'Invalid writes left videos intact');
} finally {
    detail_cleanup($wpdb, $prefix, $uuid, $login);
    wp_set_current_user(0);
}
echo "$assertions detail content assertions passed\n";
