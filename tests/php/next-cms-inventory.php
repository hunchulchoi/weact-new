<?php
// Offline unit tests for inventory-next-cms.php with MockWpdb.
declare(strict_types=1);

namespace {
    function wp_get_environment_type(): string {
        return $GLOBALS['test_env_type'] ?? 'staging';
    }

    function get_option(string $key, mixed $default = null): mixed {
        return $GLOBALS['test_options'][$key] ?? $default;
    }

    final class MockInventoryWpdb {
        public string $prefix = 'weactnew_';
        public string $last_error = '';
        public array $queries = [];
        public bool $transaction_active = false;
        public bool $rolled_back = false;
        public bool $fail_rollback = false;
        public bool $force_null_var = false;
        public bool $fail_tx_start = false;
        public bool $empty_create_table = false;
        public ?int $override_auto_increment = null;

        // Mock data collections
        public array $species = [];
        public array $animals = [];
        public array $animal_state_events = [];
        public array $content_categories = [];
        public array $contents = [];
        public array $animal_content = [];
        public array $media_assets = [];
        public array $media_variants = [];
        public array $animal_media = [];
        public array $content_media = [];
        public array $external_links = [];
        public array $upload_sessions = [];
        public array $media_jobs = [];
        public array $import_batches = [];
        public array $source_records = [];
        public array $redirects = [];

        // Native WP mock data
        public array $posts = [];
        public array $postmeta = [];
        public array $users = [];
        public array $terms = [];
        public array $term_taxonomy = [];

        public function suppress_errors(bool $suppress): void {}

        public function prepare(string $query, ...$args): string {
            foreach ($args as $arg) {
                if (is_int($arg)) {
                    $query = preg_replace('/%d/', (string)$arg, $query, 1);
                } elseif (is_float($arg)) {
                    $query = preg_replace('/%f/', (string)$arg, $query, 1);
                } else {
                    $escaped = str_replace("'", "''", (string)$arg);
                    $query = preg_replace('/%s/', "'{$escaped}'", $query, 1);
                }
            }
            return $query;
        }

        public function query(string $query): mixed {
            $this->queries[] = $query;
            if (!empty($this->last_error)) {
                return false;
            }
            if (str_contains($query, 'START TRANSACTION')) {
                if ($this->fail_tx_start) {
                    return false;
                }
                $this->transaction_active = true;
                return true;
            }
            if ($query === 'ROLLBACK' || str_contains($query, 'ROLLBACK')) {
                if ($this->fail_rollback) {
                    return false;
                }
                $this->rolled_back = true;
                $this->transaction_active = false;
                return true;
            }
            if ($query === 'COMMIT' || str_contains($query, 'COMMIT')) {
                $this->transaction_active = false;
                return true;
            }
            return true;
        }

        public function get_row(string $query, string $output = 'OBJECT'): mixed {
            $this->queries[] = $query;
            if (!empty($this->last_error)) {
                return null;
            }

            if (str_contains($query, "SHOW CREATE TABLE")) {
                preg_match("/SHOW CREATE TABLE\s+([a-zA-Z0-9_]+)/", $query, $m);
                $tbl = $m[1] ?? 'unknown';
                if ($this->empty_create_table) {
                    return [
                        'Table' => $tbl,
                        'Create Table' => '   '
                    ];
                }
                $autoInc = $this->override_auto_increment !== null ? " AUTO_INCREMENT={$this->override_auto_increment}" : " AUTO_INCREMENT=1";
                return [
                    'Table' => $tbl,
                    'Create Table' => "CREATE TABLE `{$tbl}` (`id` bigint(20) unsigned NOT NULL AUTO_INCREMENT, PRIMARY KEY (`id`)) ENGINE=InnoDB{$autoInc} DEFAULT CHARSET=utf8mb4"
                ];
            }

            return null;
        }

        public function get_var(string $query): mixed {
            $this->queries[] = $query;
            if (!empty($this->last_error) || $this->force_null_var) {
                return null;
            }

            // Custom table counts
            foreach ([
                'species', 'animals', 'animal_state_events', 'content_categories',
                'contents', 'animal_content', 'media_assets', 'media_variants',
                'animal_media', 'content_media', 'external_links', 'upload_sessions',
                'media_jobs', 'import_batches', 'source_records', 'redirects'
            ] as $tbl) {
                if (str_contains($query, "FROM {$this->prefix}weact_{$tbl}")) {
                    if (str_contains($query, "COUNT(*)")) {
                        return count($this->$tbl);
                    }
                }
            }

            // Native table counts
            if (str_contains($query, "FROM {$this->prefix}posts")) {
                if (str_contains($query, "post_type = 'revision'")) {
                    return count(array_filter($this->posts, fn($p) => ($p['post_type'] ?? '') === 'revision'));
                }
                if (str_contains($query, "post_type = 'attachment'")) {
                    return count(array_filter($this->posts, fn($p) => ($p['post_type'] ?? '') === 'attachment'));
                }
                if (str_contains($query, "post_type = 'weact_story'")) {
                    return count(array_filter($this->posts, fn($p) => ($p['post_type'] ?? '') === 'weact_story'));
                }
                if (str_contains($query, "post_type = 'weact_page'")) {
                    return count(array_filter($this->posts, fn($p) => ($p['post_type'] ?? '') === 'weact_page'));
                }
                return count($this->posts);
            }

            if (str_contains($query, "FROM {$this->prefix}users")) {
                return count($this->users);
            }

            if (str_contains($query, "FROM {$this->prefix}postmeta")) {
                if (str_contains($query, "meta_key = '_wp_attached_file'")) {
                    $pids = [];
                    foreach ($this->postmeta as $pm) {
                        if (($pm['meta_key'] ?? '') === '_wp_attached_file') $pids[$pm['post_id']] = true;
                    }
                    return count($pids);
                }
                if (str_contains($query, "meta_key = '_weact_cms_media'")) {
                    $pids = [];
                    foreach ($this->postmeta as $pm) {
                        if (($pm['meta_key'] ?? '') === '_weact_cms_media') $pids[$pm['post_id']] = true;
                    }
                    return count($pids);
                }
                if (str_contains($query, "meta_key = '_weact_cms_media_fenced'")) {
                    $pids = [];
                    foreach ($this->postmeta as $pm) {
                        if (($pm['meta_key'] ?? '') === '_weact_cms_media_fenced') $pids[$pm['post_id']] = true;
                    }
                    return count($pids);
                }
                if (str_contains($query, "meta_key = '_weact_cms_import_source_url'")) {
                    $pids = [];
                    foreach ($this->postmeta as $pm) {
                        if (($pm['meta_key'] ?? '') === '_weact_cms_import_source_url' && !empty($pm['meta_value'])) $pids[$pm['post_id']] = true;
                    }
                    return count($pids);
                }
                if (str_contains($query, "meta_key = '_weact_source_url'")) {
                    $pids = [];
                    foreach ($this->postmeta as $pm) {
                        if (($pm['meta_key'] ?? '') === '_weact_source_url' && !empty($pm['meta_value'])) $pids[$pm['post_id']] = true;
                    }
                    return count($pids);
                }
                return count($this->postmeta);
            }

            return 0;
        }

        public function get_results(string $query, string $output = 'OBJECT'): array {
            $this->queries[] = $query;
            if (!empty($this->last_error)) {
                return [];
            }

            // Group by queries for posts
            if (str_contains($query, "FROM {$this->prefix}posts") && str_contains($query, "GROUP BY post_type, post_status")) {
                $groups = [];
                foreach ($this->posts as $p) {
                    $key = ($p['post_type'] ?? 'unknown') . '|' . ($p['post_status'] ?? 'unknown');
                    if (!isset($groups[$key])) {
                        $groups[$key] = [
                            'post_type' => $p['post_type'] ?? 'unknown',
                            'post_status' => $p['post_status'] ?? 'unknown',
                            'cnt' => 0
                        ];
                    }
                    $groups[$key]['cnt']++;
                }
                return array_values($groups);
            }

            // Revisions by parent
            if (str_contains($query, "WHERE r.post_type = 'revision'") && str_contains($query, "GROUP BY p.post_type")) {
                $parents = [];
                foreach ($this->posts as $p) {
                    $parents[$p['ID']] = $p['post_type'];
                }
                $groups = [];
                foreach ($this->posts as $r) {
                    if (($r['post_type'] ?? '') === 'revision') {
                        $parentType = $parents[$r['post_parent'] ?? 0] ?? 'unknown';
                        $groups[$parentType] = ($groups[$parentType] ?? 0) + 1;
                    }
                }
                $res = [];
                foreach ($groups as $pt => $cnt) {
                    $res[] = ['parent_type' => $pt, 'revision_count' => $cnt];
                }
                return $res;
            }

            // Meta duplicate check
            if (str_contains($query, "WHERE meta_key = '_weact_public_id'") && str_contains($query, "HAVING cnt > 1")) {
                if (str_contains($query, "GROUP BY post_id")) {
                    $postCounts = [];
                    foreach ($this->postmeta as $pm) {
                        if (($pm['meta_key'] ?? '') === '_weact_public_id') {
                            $postCounts[$pm['post_id']] = ($postCounts[$pm['post_id']] ?? 0) + 1;
                        }
                    }
                    $res = [];
                    foreach ($postCounts as $pid => $cnt) {
                        if ($cnt > 1) $res[] = ['post_id' => $pid, 'cnt' => $cnt];
                    }
                    return $res;
                }
                if (str_contains($query, "GROUP BY meta_value")) {
                    $uuidPosts = [];
                    foreach ($this->postmeta as $pm) {
                        if (($pm['meta_key'] ?? '') === '_weact_public_id') {
                            $uuid = (string)$pm['meta_value'];
                            $uuidPosts[$uuid][$pm['post_id']] = true;
                        }
                    }
                    $res = [];
                    foreach ($uuidPosts as $uuid => $posts) {
                        if (count($posts) > 1) {
                            $res[] = ['public_id' => $uuid, 'cnt' => count($posts)];
                        }
                    }
                    return $res;
                }
            }

            // Group by queries for contents with is_tombstone
            if (str_contains($query, "FROM {$this->prefix}weact_contents") && str_contains($query, "GROUP BY kind, publication_status, is_tombstone")) {
                $groups = [];
                foreach ($this->contents as $c) {
                    $tomb = !empty($c['deleted_at']) ? 1 : 0;
                    $key = ($c['kind'] ?? 'unknown') . '|' . ($c['publication_status'] ?? 'unknown') . '|' . $tomb;
                    if (!isset($groups[$key])) {
                        $groups[$key] = [
                            'kind' => $c['kind'] ?? 'unknown',
                            'publication_status' => $c['publication_status'] ?? 'unknown',
                            'is_tombstone' => $tomb,
                            'cnt' => 0
                        ];
                    }
                    $groups[$key]['cnt']++;
                }
                return array_values($groups);
            }

            // Group by queries for animals with is_tombstone
            if (str_contains($query, "FROM {$this->prefix}weact_animals") && str_contains($query, "GROUP BY publication_status, protection_status, adoption_status, is_tombstone")) {
                $groups = [];
                foreach ($this->animals as $a) {
                    $tomb = !empty($a['deleted_at']) ? 1 : 0;
                    $key = ($a['publication_status'] ?? 'unknown') . '|' . ($a['protection_status'] ?? 'unknown') . '|' . ($a['adoption_status'] ?? 'unknown') . '|' . $tomb;
                    if (!isset($groups[$key])) {
                        $groups[$key] = [
                            'publication_status' => $a['publication_status'] ?? 'unknown',
                            'protection_status' => $a['protection_status'] ?? 'unknown',
                            'adoption_status' => $a['adoption_status'] ?? 'unknown',
                            'is_tombstone' => $tomb,
                            'cnt' => 0
                        ];
                    }
                    $groups[$key]['cnt']++;
                }
                return array_values($groups);
            }

            // Post authors breakdown
            if (str_contains($query, "post_type IN ('weact_story','weact_page')")) {
                $groups = [];
                foreach ($this->posts as $p) {
                    if (in_array($p['post_type'] ?? '', ['weact_story', 'weact_page'], true)) {
                        $author = (string)($p['post_author'] ?? '0');
                        $groups[$author] = ($groups[$author] ?? 0) + 1;
                    }
                }
                $res = [];
                foreach ($groups as $author => $cnt) {
                    $res[] = ['post_author' => $author, 'cnt' => $cnt];
                }
                return $res;
            }

            // Explicit board tabs breakdown
            if (str_contains($query, "meta_key = '_weact_board_tab'") && str_contains($query, "GROUP BY m.meta_value")) {
                $groups = [];
                foreach ($this->postmeta as $pm) {
                    if (($pm['meta_key'] ?? '') === '_weact_board_tab') {
                        $val = $pm['meta_value'] ?: 'unspecified';
                        $groups[$val] = ($groups[$val] ?? 0) + 1;
                    }
                }
                $res = [];
                foreach ($groups as $tab => $cnt) {
                    $res[] = ['board_tab' => $tab, 'cnt' => $cnt];
                }
                return $res;
            }

            // Content kinds breakdown
            if (str_contains($query, "meta_key = '_weact_content_kind'") && str_contains($query, "GROUP BY m.meta_value")) {
                $groups = [];
                foreach ($this->postmeta as $pm) {
                    if (($pm['meta_key'] ?? '') === '_weact_content_kind') {
                        $val = $pm['meta_value'] ?: 'unspecified';
                        $groups[$val] = ($groups[$val] ?? 0) + 1;
                    }
                }
                $res = [];
                foreach ($groups as $kind => $cnt) {
                    $res[] = ['content_kind' => $kind, 'cnt' => $cnt];
                }
                return $res;
            }

            // Story meta taxonomy batch
            if (str_contains($query, "IN ('_weact_board_tab', '_weact_content_kind', '_weact_cms_import_source_url', '_weact_source_url')")) {
                $res = [];
                $storyIds = [];
                foreach ($this->posts as $p) {
                    if (($p['post_type'] ?? '') === 'weact_story') {
                        $storyIds[$p['ID']] = true;
                    }
                }
                foreach ($this->postmeta as $pm) {
                    $pid = $pm['post_id'];
                    $k = $pm['meta_key'] ?? '';
                    if (isset($storyIds[$pid]) && in_array($k, ['_weact_board_tab', '_weact_content_kind', '_weact_cms_import_source_url', '_weact_source_url'], true)) {
                        $res[] = [
                            'post_id' => $pid,
                            'meta_key' => $k,
                            'meta_value' => $pm['meta_value'] ?? ''
                        ];
                    }
                }
                return $res;
            }

            // Detailed UUID matching reconciliation
            if (str_contains($query, "p.post_type = 'weact_story'") && str_contains($query, "m.meta_key = '_weact_public_id'")) {
                $res = [];
                foreach ($this->posts as $p) {
                    if (($p['post_type'] ?? '') === 'weact_story') {
                        $pid = $p['ID'];
                        $uuid = null;
                        foreach ($this->postmeta as $pm) {
                            if ($pm['post_id'] === $pid && $pm['meta_key'] === '_weact_public_id') {
                                $uuid = $pm['meta_value'];
                                break;
                            }
                        }
                        $res[] = [
                            'ID' => $pid,
                            'post_status' => $p['post_status'],
                            'post_password' => $p['post_password'] ?? '',
                            'post_date_gmt' => $p['post_date_gmt'] ?? '2026-10-01 00:00:00',
                            'public_id' => $uuid
                        ];
                    }
                }
                return $res;
            }

            // Contents list for checksums and reconciliation
            if (str_contains($query, "SELECT public_id, slug, kind, publication_status, author_ref, deleted_at FROM {$this->prefix}weact_contents")) {
                return array_map(fn($c) => [
                    'public_id' => $c['public_id'],
                    'slug' => $c['slug'],
                    'kind' => $c['kind'],
                    'publication_status' => $c['publication_status'],
                    'author_ref' => $c['author_ref'] ?? null,
                    'deleted_at' => $c['deleted_at'] ?? null
                ], $this->contents);
            }

            if (str_contains($query, "SELECT public_id, slug, kind, publication_status, author_ref FROM {$this->prefix}weact_contents ORDER BY public_id ASC")) {
                return array_map(fn($c) => [
                    'public_id' => $c['public_id'],
                    'slug' => $c['slug'],
                    'kind' => $c['kind'],
                    'publication_status' => $c['publication_status'],
                    'author_ref' => $c['author_ref'] ?? null
                ], $this->contents);
            }

            // Animals list for checksums
            if (str_contains($query, "SELECT public_id, slug, publication_status, protection_status, adoption_status FROM {$this->prefix}weact_animals")) {
                return array_map(fn($a) => [
                    'public_id' => $a['public_id'],
                    'slug' => $a['slug'],
                    'publication_status' => $a['publication_status'],
                    'protection_status' => $a['protection_status'],
                    'adoption_status' => $a['adoption_status']
                ], $this->animals);
            }

            // Media assets list for checksums
            if (str_contains($query, "SELECT public_id, original_sha256, mime_type, processing_status FROM {$this->prefix}weact_media_assets")) {
                return array_map(fn($m) => [
                    'public_id' => $m['public_id'],
                    'original_sha256' => $m['original_sha256'],
                    'mime_type' => $m['mime_type'],
                    'processing_status' => $m['processing_status']
                ], $this->media_assets);
            }

            // Pages query
            if (str_contains($query, "post_type = 'weact_page'")) {
                $res = [];
                foreach ($this->posts as $p) {
                    if (($p['post_type'] ?? '') === 'weact_page') {
                        $res[] = [
                            'ID' => $p['ID'],
                            'post_name' => $p['post_name'] ?? 'about',
                            'post_status' => $p['post_status']
                        ];
                    }
                }
                return $res;
            }

            // Redirects summary
            if (str_contains($query, "FROM {$this->prefix}weact_redirects") && str_contains($query, "GROUP BY http_status, enabled")) {
                $groups = [];
                foreach ($this->redirects as $r) {
                    $key = $r['http_status'] . '|' . ($r['enabled'] ? '1' : '0');
                    if (!isset($groups[$key])) {
                        $groups[$key] = [
                            'http_status' => $r['http_status'],
                            'enabled' => $r['enabled'] ? 1 : 0,
                            'cnt' => 0
                        ];
                    }
                    $groups[$key]['cnt']++;
                }
                return array_values($groups);
            }

            return [];
        }
    }
}

namespace {
    function test_assert(bool $condition, string $message): void {
        if (!$condition) {
            throw new RuntimeException("Assertion failed: {$message}");
        }
    }

    function run_census_isolated(array $env, MockInventoryWpdb $db): array {
        global $wpdb;
        $wpdb = $db;
        $GLOBALS['test_env_type'] = $env['WP_ENVIRONMENT_TYPE'] ?? 'staging';

        foreach ($env as $k => $v) {
            putenv("{$k}={$v}");
        }

        ob_start();
        try {
            require __DIR__ . '/../../scripts/migration/inventory-next-cms.php';
            $output = ob_get_clean();
            return json_decode($output, true, 512, JSON_THROW_ON_ERROR);
        } catch (Throwable $e) {
            ob_end_clean();
            throw $e;
        }
    }

    $validEnv = [
        'WP_ENVIRONMENT_TYPE' => 'staging',
        'WEACT_DATA_SCOPE' => 'weact-new'
    ];

    // Seed mock database
    $db = new MockInventoryWpdb();
    $db->species = [
        ['id' => 1, 'code' => 'dog', 'label_ko' => '개'],
        ['id' => 2, 'code' => 'cat', 'label_ko' => '고양이']
    ];
    $db->animals = [
        ['id' => 1, 'public_id' => '11111111-1111-1111-1111-111111111111', 'slug' => 'dog-1', 'publication_status' => 'published', 'protection_status' => 'in_care', 'adoption_status' => 'available', 'deleted_at' => null],
        ['id' => 2, 'public_id' => '22222222-2222-2222-2222-222222222222', 'slug' => 'cat-1', 'publication_status' => 'hidden', 'protection_status' => 'in_care', 'adoption_status' => 'available', 'deleted_at' => '2026-10-09 19:00:00.000000']
    ];
    $db->contents = [
        ['id' => 1, 'public_id' => '33333333-3333-3333-3333-333333333333', 'kind' => 'story', 'slug' => 'story-1', 'publication_status' => 'published', 'author_ref' => 'wp:1', 'deleted_at' => null],
        ['id' => 2, 'public_id' => '44444444-4444-4444-4444-444444444444', 'kind' => 'notice', 'slug' => 'notice-1', 'publication_status' => 'published', 'author_ref' => 'wp:1', 'deleted_at' => null],
        ['id' => 3, 'public_id' => '55555555-5555-5555-5555-555555555555', 'kind' => 'story', 'slug' => 'synthetic-1', 'publication_status' => 'hidden', 'author_ref' => 'synthetic-content-seed', 'deleted_at' => '2026-10-09 19:00:00.000000']
    ];
    $db->media_assets = [
        ['id' => 1, 'public_id' => '66666666-6666-6666-6666-666666666666', 'original_sha256' => str_repeat('a', 64), 'mime_type' => 'image/jpeg', 'processing_status' => 'ready']
    ];
    $db->redirects = [
        ['id' => 1, 'http_status' => 301, 'enabled' => true],
        ['id' => 2, 'http_status' => 410, 'enabled' => true]
    ];

    // Native WP posts
    $db->posts = [
        ['ID' => 101, 'post_type' => 'weact_story', 'post_status' => 'publish', 'post_author' => 1],
        ['ID' => 102, 'post_type' => 'weact_story', 'post_status' => 'publish', 'post_author' => 1],
        ['ID' => 103, 'post_type' => 'weact_page', 'post_status' => 'publish', 'post_author' => 1],
        ['ID' => 104, 'post_type' => 'attachment', 'post_status' => 'inherit', 'post_author' => 1],
        ['ID' => 105, 'post_type' => 'revision', 'post_status' => 'inherit', 'post_author' => 1, 'post_parent' => 101]
    ];
    $db->postmeta = [
        ['post_id' => 101, 'meta_key' => '_weact_public_id', 'meta_value' => '33333333-3333-3333-3333-333333333333'],
        ['post_id' => 101, 'meta_key' => '_weact_board_tab', 'meta_value' => 'rescue'],
        ['post_id' => 102, 'meta_key' => '_weact_public_id', 'meta_value' => '44444444-4444-4444-4444-444444444444'],
        ['post_id' => 102, 'meta_key' => '_weact_board_tab', 'meta_value' => 'notice'],
        ['post_id' => 104, 'meta_key' => '_wp_attached_file', 'meta_value' => '2026/10/photo.jpg'],
        ['post_id' => 104, 'meta_key' => '_weact_cms_media', 'meta_value' => 's:7:"payload";']
    ];
    $db->users = [
        ['ID' => 1, 'user_login' => 'admin']
    ];

    // TEST 1: Default execution returns structured JSON census with DDL hashes and priorbaseline note
    echo "Running TEST 1: Default execution census output...\n";
    $census = run_census_isolated($validEnv, $db);
    test_assert($census['status'] === 'census_preflight_ready', 'Status must be census_preflight_ready');
    test_assert($census['scope'] === 'weact-new', 'Scope must be weact-new');
    test_assert(isset($census['execution_note']), 'execution_note must exist');
    test_assert(stripos($census['execution_note'], 'Read-only census') !== false, 'Must specify read-only census note');
    test_assert(isset($census['ddl_hashes']['animals']['sha256']), 'ddl_hashes for animals must exist');
    test_assert(isset($census['revisions_and_attachments']['total_revisions']), 'revisions count must exist');
    test_assert(isset($census['identity_and_meta_anomalies']), 'identity anomalies must exist');
    test_assert(isset($census['taxonomy_and_tabs']['resolved_categories']), 'resolved_categories must exist');
    test_assert(isset($census['checksums']), 'checksums must exist');
    test_assert($db->rolled_back, 'Readonly transaction must be rolled back at end of census');
    echo "  -> TEST 1 PASSED\n";

    // TEST 2: Environment guard rejects non-staging
    echo "Running TEST 2: Environment guard...\n";
    $caught = false;
    try {
        $badEnv = $validEnv;
        $badEnv['WP_ENVIRONMENT_TYPE'] = 'production';
        run_census_isolated($badEnv, $db);
    } catch (RuntimeException $e) {
        $caught = true;
        test_assert(str_contains($e->getMessage(), 'Explicit scoped staging'), 'Guard message mismatch');
    }
    test_assert($caught, 'Must reject non-staging environment');
    echo "  -> TEST 2 PASSED\n";

    // TEST 3: Scope guard rejects foreign scope
    echo "Running TEST 3: Scope guard...\n";
    $caught = false;
    try {
        $badEnv = $validEnv;
        $badEnv['WEACT_DATA_SCOPE'] = 'foreign-scope';
        run_census_isolated($badEnv, $db);
    } catch (RuntimeException $e) {
        $caught = true;
        test_assert(str_contains($e->getMessage(), 'Explicit scoped staging'), 'Guard message mismatch');
    }
    test_assert($caught, 'Must reject foreign scope');
    echo "  -> TEST 3 PASSED\n";

    // TEST 4: Table prefix guard rejects foreign table prefix
    echo "Running TEST 4: Table prefix guard...\n";
    $caught = false;
    try {
        $badDb = clone $db;
        $badDb->prefix = 'wp_';
        run_census_isolated($validEnv, $badDb);
    } catch (RuntimeException $e) {
        $caught = true;
        test_assert(str_contains($e->getMessage(), 'Explicit scoped staging'), 'Guard message mismatch');
    }
    test_assert($caught, 'Must reject foreign table prefix');
    echo "  -> TEST 4 PASSED\n";

    // TEST 5: DB error fail-closed guard (generic message, no raw SQL or secret leak)
    echo "Running TEST 5: DB error fail-closed guard...\n";
    $caught = false;
    try {
        $errDb = clone $db;
        $errDb->last_error = 'Connection dropped';
        run_census_isolated($validEnv, $errDb);
    } catch (RuntimeException $e) {
        $caught = true;
        test_assert(str_contains($e->getMessage(), 'Database error in'), 'Must show generic error message');
        test_assert(!str_contains($e->getMessage(), 'SELECT'), 'Must NOT echo raw SQL');
    }
    test_assert($caught, 'Must abort immediately if $wpdb->last_error occurs');
    echo "  -> TEST 5 PASSED\n";

    // TEST 6: Count null/false fails closed even with empty last_error
    echo "Running TEST 6: Count null/false fail-closed guard...\n";
    $caught = false;
    try {
        $nullDb = clone $db;
        $nullDb->last_error = '';
        $nullDb->force_null_var = true;
        run_census_isolated($validEnv, $nullDb);
    } catch (RuntimeException $e) {
        $caught = true;
        test_assert(str_contains($e->getMessage(), 'Database error in count_species'), 'Must fail closed on null count');
    }
    test_assert($caught, 'Must fail closed if count returns null');
    echo "  -> TEST 6 PASSED\n";

    // TEST 7: Secrecy & Privacy guard: census contains NO PII, secrets, or arbitrary author_ref
    echo "Running TEST 7: Secrecy and privacy guard...\n";
    $jsonStr = json_encode($census, JSON_UNESCAPED_UNICODE);
    test_assert(!str_contains($jsonStr, 'user_pass'), 'Must not contain user_pass');
    test_assert(!str_contains($jsonStr, 'user_email'), 'Must not contain user_email');
    test_assert(!str_contains($jsonStr, 'post_content'), 'Must not contain raw post_content');
    test_assert(!str_contains($jsonStr, 'body_html'), 'Must not contain raw body_html');
    test_assert(!isset($census['reconciliation_wp_vs_contents']['orphan_contents_summary'][0]['author_ref']), 'Must not output author_ref in orphan_contents_summary');
    echo "  -> TEST 7 PASSED\n";

    // TEST 8: Reconciliation accuracy and tombstone distinction
    echo "Running TEST 8: WP vs Contents reconciliation and tombstone distinction...\n";
    $recon = $census['reconciliation_wp_vs_contents'];
    test_assert($recon['wp_weact_stories_count'] === 2, '2 WP stories');
    test_assert($recon['wp_stories_with_public_id'] === 2, '2 WP stories with public_id');
    test_assert($recon['contents_count'] === 3, '3 contents rows');
    test_assert($recon['mapped_stories_count'] === 2, '2 mapped stories');
    test_assert($recon['orphan_contents_count'] === 1, '1 orphan content (synthetic content)');
    test_assert($recon['orphan_contents_summary'][0]['is_tombstone'] === true, 'Orphan content must be identified as tombstone');
    echo "  -> TEST 8 PASSED\n";

    // TEST 9: Anomaly detection: duplicate meta on post and UUID collision
    echo "Running TEST 9: Anomaly detection (duplicate meta & UUID collision)...\n";
    $anomalyDb = clone $db;
    $anomalyDb->postmeta[] = [
        'post_id' => 101,
        'meta_key' => '_weact_public_id',
        'meta_value' => '99999999-9999-9999-9999-999999999999' // Duplicate meta on post 101
    ];
    $anomalyDb->postmeta[] = [
        'post_id' => 103,
        'meta_key' => '_weact_public_id',
        'meta_value' => '33333333-3333-3333-3333-333333333333' // Collision: post 103 shares same UUID with post 101
    ];
    $anomalyCensus = run_census_isolated($validEnv, $anomalyDb);
    test_assert($anomalyCensus['identity_and_meta_anomalies']['duplicate_meta_on_same_post_count'] === 1, '1 duplicate meta detected');
    test_assert($anomalyCensus['identity_and_meta_anomalies']['uuid_collision_across_posts_count'] === 1, '1 UUID collision detected');
    echo "  -> TEST 9 PASSED\n";

    // TEST 10: Canonical routing spec accurately reflects existing vs proposed URLs
    echo "Running TEST 10: Canonical routing spec verification...\n";
    $routing = $census['url_preservation_and_routing']['canonical_routing_spec'];
    test_assert(isset($routing['existing_canonical_urls']['animals_existing']), 'Existing canonical animal URL must be recorded');
    test_assert(str_contains($routing['existing_canonical_urls']['animals_existing'], '/?animal='), 'Existing canonical animal URL must be /?animal=');
    test_assert(str_contains($routing['existing_canonical_urls']['stories_existing'], '/?content='), 'Existing canonical story URL must be /?content=');
    test_assert(isset($routing['unadopted_proposed_next_urls']['animals_proposed']), 'Proposed Next URL must be marked unadopted');
    echo "  -> TEST 10 PASSED\n";

    // TEST 11: Fail closed immediately if consistent snapshot transaction start fails (no weaker fallback)
    echo "Running TEST 11: Consistent snapshot transaction failure guard...\n";
    $caught = false;
    try {
        $txFailDb = clone $db;
        $txFailDb->fail_tx_start = true;
        run_census_isolated($validEnv, $txFailDb);
    } catch (RuntimeException $e) {
        $caught = true;
        test_assert(str_contains($e->getMessage(), 'Database error in start_read_only_consistent_snapshot_transaction'), 'Must fail closed on tx start error');
    }
    test_assert($caught, 'Must abort immediately if consistent snapshot transaction fails');
    echo "  -> TEST 11 PASSED\n";

    // TEST 12: Fail closed if SHOW CREATE TABLE returns empty or blank Create Table
    echo "Running TEST 12: SHOW CREATE TABLE empty string guard...\n";
    $caught = false;
    try {
        $emptyDdlDb = clone $db;
        $emptyDdlDb->empty_create_table = true;
        run_census_isolated($validEnv, $emptyDdlDb);
    } catch (RuntimeException $e) {
        $caught = true;
        test_assert(str_contains($e->getMessage(), 'Database error in show_create_'), 'Must fail closed on empty DDL');
    }
    test_assert($caught, 'Must abort if SHOW CREATE returns empty Create Table');
    echo "  -> TEST 12 PASSED\n";

    // TEST 13: Deterministic DDL hash: differing AUTO_INCREMENT values produce identical normalized DDL hashes
    echo "Running TEST 13: Deterministic DDL hash normalization across AUTO_INCREMENT shifts...\n";
    $dbA = clone $db;
    $dbA->override_auto_increment = 100;
    $censusA = run_census_isolated($validEnv, $dbA);

    $dbB = clone $db;
    $dbB->override_auto_increment = 999999;
    $censusB = run_census_isolated($validEnv, $dbB);

    test_assert($censusA['ddl_hashes']['animals']['sha256'] === $censusB['ddl_hashes']['animals']['sha256'], 'Normalized DDL hash must match regardless of AUTO_INCREMENT');
    echo "  -> TEST 13 PASSED\n";

    // TEST 14: isPublicPost gating: password-protected or future-dated stories fail publication gating
    echo "Running TEST 14: isPublicPost gating verification (password and future date)...\n";
    $gatingDb = clone $db;
    // Set post 101 with password
    $gatingDb->posts[0]['post_password'] = 'secret-password';
    $gatingCensus = run_census_isolated($validEnv, $gatingDb);
    $reconGated = $gatingCensus['reconciliation_wp_vs_contents'];
    // Because post 101 has a password, expectedStatus is 'draft', but contents has 'published', so mismatch is reported
    test_assert($reconGated['state_mismatch_count'] === 1, '1 state mismatch expected due to password protection');
    test_assert($reconGated['state_aligned_count'] === 1, '1 state aligned');
    echo "  -> TEST 14 PASSED\n";

    // TEST 15: Taxonomy resolution: source URL regex and fallback kind inference
    echo "Running TEST 15: Multi-facet taxonomy resolution...\n";
    $taxDb = clone $db;
    // Story 101 without explicit _weact_board_tab, but with _weact_cms_import_source_url for press
    $taxDb->postmeta = array_filter($taxDb->postmeta, fn($pm) => !($pm['post_id'] === 101 && $pm['meta_key'] === '_weact_board_tab'));
    $taxDb->postmeta[] = [
        'post_id' => 101,
        'meta_key' => '_weact_cms_import_source_url',
        'meta_value' => 'https://weactkorea.org/base/board/press_read.php?com_board_basic=read_form&com_board_idx=10&com_board_id=19'
    ];
    $taxCensus = run_census_isolated($validEnv, $taxDb);
    $resolvedCats = [];
    foreach ($taxCensus['taxonomy_and_tabs']['resolved_categories'] as $rc) {
        $resolvedCats[$rc['category']] = $rc['count'];
    }
    test_assert(($resolvedCats['press'] ?? 0) === 1, 'Story 101 resolved to press via import source url');
    test_assert(($resolvedCats['notice'] ?? 0) === 1, 'Story 102 resolved to notice via explicit tab');
    echo "  -> TEST 15 PASSED\n";

    // TEST 16: Regression: invalid source URL patterns (evil.example, board 191, idx 0, extraquery) reject and empty importsource fallback via ?:
    echo "Running TEST 16: Source URL security and empty fallback regression...\n";
    $invalidUrls = [
        'https://evil.example/base/board/press_read.php?com_board_basic=read_form&com_board_idx=10&com_board_id=19',
        'https://weactkorea.org/base/board/press_read.php?com_board_basic=read_form&com_board_idx=10&com_board_id=191',
        'https://weactkorea.org/base/board/press_read.php?com_board_basic=read_form&com_board_idx=0&com_board_id=19',
        'https://weactkorea.org/base/board/press_read.php?com_board_basic=read_form&com_board_idx=10&com_board_id=19&extra=1'
    ];

    foreach ($invalidUrls as $badUrl) {
        $regDb = clone $db;
        $regDb->postmeta = array_filter($regDb->postmeta, fn($pm) => !($pm['post_id'] === 101 && $pm['meta_key'] === '_weact_board_tab'));
        $regDb->postmeta[] = [
            'post_id' => 101,
            'meta_key' => '_weact_cms_import_source_url',
            'meta_value' => $badUrl
        ];
        $regDb->postmeta[] = [
            'post_id' => 101,
            'meta_key' => '_weact_content_kind',
            'meta_value' => 'notice'
        ];
        $regCensus = run_census_isolated($validEnv, $regDb);
        $resCats = [];
        foreach ($regCensus['taxonomy_and_tabs']['resolved_categories'] as $rc) {
            $resCats[$rc['category']] = $rc['count'];
        }
        // Because badUrl is rejected by CmsCategory::fromSource, it falls back to _weact_content_kind ('notice'), NOT 'press'
        test_assert(($resCats['press'] ?? 0) === 0, "Bad URL must not resolve to press: {$badUrl}");
        test_assert(($resCats['notice'] ?? 0) === 2, "Must fall back to notice for story 101 and story 102: {$badUrl}");
    }

    // Test empty import source fallback to legacy source via ?:
    $fbDb = clone $db;
    $fbDb->postmeta = array_filter($fbDb->postmeta, fn($pm) => !($pm['post_id'] === 101 && $pm['meta_key'] === '_weact_board_tab'));
    $fbDb->postmeta[] = [
        'post_id' => 101,
        'meta_key' => '_weact_cms_import_source_url',
        'meta_value' => '' // Empty string
    ];
    $fbDb->postmeta[] = [
        'post_id' => 101,
        'meta_key' => '_weact_source_url',
        'meta_value' => 'https://weactkorea.org/base/board/press_read.php?com_board_basic=read_form&com_board_idx=10&com_board_id=19'
    ];
    $fbCensus = run_census_isolated($validEnv, $fbDb);
    $fbCats = [];
    foreach ($fbCensus['taxonomy_and_tabs']['resolved_categories'] as $rc) {
        $fbCats[$rc['category']] = $rc['count'];
    }
    test_assert(($fbCats['press'] ?? 0) === 1, 'Empty import source must fall back to legacy source via ?: and resolve to press');
    echo "  -> TEST 16 PASSED\n";

    echo "\nALL 16 OFFLINE UNIT TESTS PASSED SUCCESSFULLY!\n";
}
