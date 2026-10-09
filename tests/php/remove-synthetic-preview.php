<?php
// Offline dedicated unit tests for remove-synthetic-preview.php with mocked WPDB.
declare(strict_types=1);

namespace {
    function wp_get_environment_type(): string {
        return $GLOBALS['test_env_type'] ?? 'staging';
    }

    function get_option(string $key, mixed $default = null): mixed {
        return $GLOBALS['test_options'][$key] ?? $default;
    }

    function update_option(string $key, mixed $value, mixed $autoload = null): bool {
        $GLOBALS['test_options'][$key] = $value;
        return true;
    }

    final class MockWpdb {
        public string $prefix = 'weactnew_';
        public string $last_error = '';
        public array $queries = [];
        public array $updates = [];
        public array $inserts = [];
        public array $animals = [];
        public array $contents = [];
        public array $source_records = [];
        public array $animal_media = [];
        public array $animal_state_events = [];
        public array $native_leaks = [];
        public bool $transaction_active = false;
        public bool $committed = false;
        public bool $rolled_back = false;
        public ?int $override_update_count = null;
        public ?bool $fail_next_insert = false;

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
            if (str_starts_with($query, 'START TRANSACTION')) {
                $this->transaction_active = true;
                return true;
            }
            if ($query === 'COMMIT') {
                $this->committed = true;
                $this->transaction_active = false;
                return true;
            }
            if ($query === 'ROLLBACK') {
                $this->rolled_back = true;
                $this->transaction_active = false;
                return true;
            }
            if (str_starts_with($query, 'UPDATE')) {
                $this->updates[] = $query;
                if ($this->override_update_count !== null) {
                    return $this->override_update_count;
                }
                if (str_contains($query, 'weact_animals') && preg_match("/WHERE id = ([0-9]+)/", $query, $mId)) {
                    $id = (int)$mId[1];
                    if (preg_match("/SET deleted_at = '([^']+)'/", $query, $mDel)) {
                        $delAt = $mDel[1];
                        foreach ($this->animals as &$a) {
                            if ((int)$a['id'] === $id) {
                                $a['deleted_at'] = $delAt;
                                $a['publication_status'] = 'hidden';
                                $a['version'] = (string)((int)$a['version'] + 1);
                                $a['updated_at'] = $delAt;
                                break;
                            }
                        }
                        unset($a);
                    }
                }
                if (str_contains($query, 'weact_contents') && preg_match("/WHERE id = ([0-9]+)/", $query, $mId)) {
                    $id = (int)$mId[1];
                    if (preg_match("/SET deleted_at = '([^']+)'/", $query, $mDel)) {
                        $delAt = $mDel[1];
                        foreach ($this->contents as &$c) {
                            if ((int)$c['id'] === $id) {
                                $c['deleted_at'] = $delAt;
                                $c['publication_status'] = 'hidden';
                                $c['updated_at'] = $delAt;
                                break;
                            }
                        }
                        unset($c);
                    }
                }
                return 1;
            }
            return true;
        }

        public function get_row(string $query, string $output = 'OBJECT'): mixed {
            $this->queries[] = $query;
            if (!empty($this->last_error)) {
                return null;
            }
            if (str_contains($query, 'weactnew_weact_animals')) {
                if (preg_match("/public_id = '([^']+)'/", $query, $m)) {
                    $uuid = $m[1];
                    return $this->animals[$uuid] ?? null;
                }
                if (preg_match("/id = ([0-9]+)/", $query, $m)) {
                    $aid = (int)$m[1];
                    foreach ($this->animals as $a) {
                        if ((int)$a['id'] === $aid) return $a;
                    }
                    return null;
                }
            }
            if (str_contains($query, 'weactnew_weact_contents')) {
                if (preg_match("/public_id = '([^']+)'/", $query, $m)) {
                    $uuid = $m[1];
                    return $this->contents[$uuid] ?? null;
                }
                if (preg_match("/id = ([0-9]+)/", $query, $m)) {
                    $cid = (int)$m[1];
                    foreach ($this->contents as $c) {
                        if ((int)$c['id'] === $cid) return $c;
                    }
                    return null;
                }
            }
            return null;
        }

        public function get_results(string $query, string $output = 'OBJECT'): array {
            $this->queries[] = $query;
            if (!empty($this->last_error)) {
                return [];
            }
            if (str_contains($query, 'weactnew_posts') && str_contains($query, '_weact_public_id')) {
                return $this->native_leaks;
            }
            if (str_contains($query, 'weactnew_weact_animal_media')) {
                if (preg_match("/animal_id = ([0-9]+)/", $query, $m)) {
                    $aid = (int)$m[1];
                    return $this->animal_media[$aid] ?? [];
                }
            }
            if (str_contains($query, 'weactnew_weact_animal_state_events')) {
                if (preg_match("/animal_id = ([0-9]+)/", $query, $m)) {
                    $aid = (int)$m[1];
                    return $this->animal_state_events[$aid] ?? [];
                }
            }
            return [];
        }

        public function get_var(string $query): mixed {
            $this->queries[] = $query;
            if (!empty($this->last_error)) {
                return null;
            }
            if (str_contains($query, 'weactnew_weact_source_records')) {
                if (preg_match("/animal_id = ([0-9]+)/", $query, $m)) {
                    $aid = (int)$m[1];
                    return count(array_filter($this->source_records, fn($r) => (int)($r['animal_id'] ?? 0) === $aid));
                }
                if (preg_match("/content_id = ([0-9]+)/", $query, $m)) {
                    $cid = (int)$m[1];
                    return count(array_filter($this->source_records, fn($r) => (int)($r['content_id'] ?? 0) === $cid));
                }
            }
            return 0;
        }

        public function insert(string $table, array $data): bool {
            if ($this->fail_next_insert) {
                return false;
            }
            $this->inserts[] = ['table' => $table, 'data' => $data];
            return true;
        }
    }
}

namespace {
    function test_assert(bool $condition, string $message): void {
        if (!$condition) {
            throw new RuntimeException("Assertion failed: {$message}");
        }
    }

    function run_migration_isolated(array $env, MockWpdb $db, array $options): array {
        global $wpdb;
        $wpdb = $db;
        $GLOBALS['test_options'] = $options;
        $GLOBALS['test_env_type'] = $env['WP_ENVIRONMENT_TYPE'] ?? 'staging';

        foreach ($env as $k => $v) {
            putenv("{$k}={$v}");
        }

        ob_start();
        try {
            require __DIR__ . '/../../scripts/migration/remove-synthetic-preview.php';
            $output = ob_get_clean();
            return json_decode($output, true, 512, JSON_THROW_ON_ERROR);
        } catch (Throwable $e) {
            ob_end_clean();
            throw $e;
        }
    }

    $workspace = dirname(__DIR__, 2);
    putenv("WEACT_WORKSPACE_ROOT={$workspace}");

    $fixtureAnimals = json_decode(file_get_contents($workspace . '/fixtures/animals.json'), true)['animals'];
    $fixtureContents = json_decode(file_get_contents($workspace . '/fixtures/contents.json'), true)['contents'];

    function digest(array $v): string {
        $ordered = static function(array $v) use (&$ordered): array {
            if (!array_is_list($v)) ksort($v, SORT_STRING);
            foreach ($v as &$item) if (is_array($item)) $item = $ordered($item);
            return $v;
        };
        return hash('sha256', json_encode($ordered($v), JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES));
    }

    // Build baseline fixtures
    $mockAnimals = [];
    $mockAnimalMedia = [];
    $mockAnimalEvents = [];
    $mockHiddenBaseline = [];

    foreach ($fixtureAnimals as $idx => $f) {
        $id = $idx + 1;
        $row = [
            'id' => (string)$id,
            'public_id' => $f['public_id'],
            'slug' => $f['slug'],
            'name' => $f['name'],
            'publication_status' => 'hidden',
            'version' => '2',
            'created_at' => '2026-10-08 14:39:47.000000',
            'updated_at' => '2026-10-08 14:39:47.000000',
            'deleted_at' => null
        ];
        $mockAnimals[$f['public_id']] = $row;
        $gallery = [
            ['animal_id' => (string)$id, 'asset_id' => (string)($id * 10), 'position' => '0']
        ];
        $mockAnimalMedia[$id] = $gallery;
        $mockAnimalEvents[$id] = [
            ['actor_ref' => 'synthetic-fixture-seed'],
            ['actor_ref' => 'weact-public-import-2026-10-09']
        ];
        $mockHiddenBaseline[$f['public_id']] = [
            'row_sha256' => digest($row),
            'gallery_sha256' => digest($gallery)
        ];
    }

    $mockContents = [];
    $mockHiddenContentBaseline = [];
    foreach ($fixtureContents as $idx => $f) {
        $id = $idx + 500;
        $row = [
            'id' => (string)$id,
            'public_id' => $f['public_id'],
            'slug' => $f['slug'],
            'title' => $f['title'],
            'publication_status' => 'hidden',
            'author_ref' => 'synthetic-content-seed',
            'created_at' => '2026-10-08 22:58:30.000000',
            'updated_at' => '2026-10-08 22:58:30.000000',
            'deleted_at' => null
        ];
        $mockContents[$f['public_id']] = $row;
        $mockHiddenContentBaseline[$f['public_id']] = [
            'row_sha256' => digest($row)
        ];
    }

    $baseOptions = [
        'weact_collection_hidden_baseline' => $mockHiddenBaseline,
        'weact_collection_hidden_content_baseline' => $mockHiddenContentBaseline
    ];

    $validEnv = [
        'WP_ENVIRONMENT_TYPE' => 'staging',
        'WEACT_DATA_SCOPE' => 'weact-new',
        'WEACT_MIGRATION_MODE' => 'dry-run'
    ];

    // TEST 1: Default dry-run succeeds and executes 0 DML
    echo "Running TEST 1: Default dry-run...\n";
    $db = new MockWpdb();
    $db->animals = $mockAnimals;
    $db->contents = $mockContents;
    $db->animal_media = $mockAnimalMedia;
    $db->animal_state_events = $mockAnimalEvents;
    $res = run_migration_isolated($validEnv, $db, $baseOptions);
    test_assert($res['mode'] === 'dry-run', 'Mode must be dry-run');
    test_assert($res['status'] === 'dry_run_preflight_passed', 'Status must be dry_run_preflight_passed');
    test_assert($res['animals']['ready_to_soft_delete'] === 155, 'All 155 animals ready to soft delete');
    test_assert($res['contents']['ready_to_soft_delete'] === 3, 'All 3 contents ready to soft delete');
    test_assert(count($db->updates) === 0, 'Dry run must execute 0 updates');
    test_assert(count($db->inserts) === 0, 'Dry run must execute 0 inserts');
    test_assert(!$db->transaction_active, 'Dry run must not keep transaction open');
    echo "  -> TEST 1 PASSED\n";

    // TEST 2: Environment guard rejects non-staging
    echo "Running TEST 2: Environment guard...\n";
    $caught = false;
    try {
        $env = $validEnv;
        $env['WP_ENVIRONMENT_TYPE'] = 'production';
        run_migration_isolated($env, $db, $baseOptions);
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
        $env = $validEnv;
        $env['WEACT_DATA_SCOPE'] = 'foreign';
        run_migration_isolated($env, $db, $baseOptions);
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
        run_migration_isolated($validEnv, $badDb, $baseOptions);
    } catch (RuntimeException $e) {
        $caught = true;
        test_assert(str_contains($e->getMessage(), 'Explicit scoped staging'), 'Guard message mismatch');
    }
    test_assert($caught, 'Must reject foreign prefix');
    echo "  -> TEST 4 PASSED\n";

    // TEST 5: Apply mode requires explicit WEACT_REMOVE_SYNTHETIC_PREVIEW=1
    echo "Running TEST 5: Explicit apply token required...\n";
    $caught = false;
    try {
        $env = $validEnv;
        $env['WEACT_MIGRATION_MODE'] = 'apply';
        putenv('WEACT_REMOVE_SYNTHETIC_PREVIEW');
        run_migration_isolated($env, $db, $baseOptions);
    } catch (RuntimeException $e) {
        $caught = true;
        test_assert(str_contains($e->getMessage(), 'WEACT_REMOVE_SYNTHETIC_PREVIEW=1 required'), 'Guard message mismatch');
    }
    test_assert($caught, 'Apply mode must require WEACT_REMOVE_SYNTHETIC_PREVIEW=1');
    echo "  -> TEST 5 PASSED\n";

    // TEST 6: Real or foreign source record attachment blocks deletion before DML
    echo "Running TEST 6: Any source_records attachment guard...\n";
    $caught = false;
    try {
        $dirtyDb = clone $db;
        $dirtyDb->source_records = [
            ['animal_id' => 1, 'source_system' => 'foreign_client_source']
        ];
        run_migration_isolated($validEnv, $dirtyDb, $baseOptions);
    } catch (RuntimeException $e) {
        $caught = true;
        test_assert(str_contains($e->getMessage(), 'has source_records attached'), 'Guard message mismatch');
    }
    test_assert($caught, 'Must abort if animal has any source record attached');
    echo "  -> TEST 6 PASSED\n";

    // TEST 7: Renamed or altered animal identity blocks deletion
    echo "Running TEST 7: Altered fixture identity guard...\n";
    $caught = false;
    try {
        $alteredDb = clone $db;
        $alteredDb->animals[$fixtureAnimals[0]['public_id']]['name'] = '위조된이름';
        run_migration_isolated($validEnv, $alteredDb, $baseOptions);
    } catch (RuntimeException $e) {
        $caught = true;
        test_assert(str_contains($e->getMessage(), 'identity changed'), 'Guard message mismatch');
    }
    test_assert($caught, 'Must abort if animal identity was altered');
    echo "  -> TEST 7 PASSED\n";

    // TEST 8: Baseline digest mismatch (wrong snapshot) blocks deletion
    echo "Running TEST 8: Baseline digest mismatch (wrong snapshot) guard...\n";
    $caught = false;
    try {
        $tamperedOptions = $baseOptions;
        $tamperedOptions['weact_collection_hidden_baseline'][$fixtureAnimals[0]['public_id']]['row_sha256'] = 'tampered_hash_00000000000000000000000000000000000000000000000000000000';
        run_migration_isolated($validEnv, $db, $tamperedOptions);
    } catch (RuntimeException $e) {
        $caught = true;
        test_assert(str_contains($e->getMessage(), 'digest mismatch against hidden baseline'), 'Guard message mismatch');
    }
    test_assert($caught, 'Must abort on baseline digest mismatch');
    echo "  -> TEST 8 PASSED\n";

    // TEST 9: Native WP posts leak guard
    echo "Running TEST 9: Native WP post link audit guard...\n";
    $caught = false;
    try {
        $leakyDb = clone $db;
        $leakyDb->native_leaks = [
            ['ID' => 99, 'post_title' => 'leaked_post']
        ];
        run_migration_isolated($validEnv, $leakyDb, $baseOptions);
    } catch (RuntimeException $e) {
        $caught = true;
        test_assert(str_contains($e->getMessage(), 'Unexplained native CMS posts link'), 'Guard message mismatch');
    }
    test_assert($caught, 'Must abort if native WP posts link to synthetic UUIDs');
    echo "  -> TEST 9 PASSED\n";

    // TEST 10: Null check: Missing fixture animal in DB blocks deletion
    echo "Running TEST 10: Null / missing fixture animal in DB guard...\n";
    $caught = false;
    try {
        $missingDb = clone $db;
        unset($missingDb->animals[$fixtureAnimals[0]['public_id']]);
        run_migration_isolated($validEnv, $missingDb, $baseOptions);
    } catch (RuntimeException $e) {
        $caught = true;
        test_assert(str_contains($e->getMessage(), 'not found in database'), 'Guard message mismatch');
    }
    test_assert($caught, 'Must abort if fixture animal is missing from DB');
    echo "  -> TEST 10 PASSED\n";

    // TEST 11: DB error fail-closed guard
    echo "Running TEST 11: DB error fail-closed guard...\n";
    $caught = false;
    try {
        $errDb = clone $db;
        $errDb->last_error = 'Connection dropped or table locked';
        run_migration_isolated($validEnv, $errDb, $baseOptions);
    } catch (RuntimeException $e) {
        $caught = true;
        test_assert(str_contains($e->getMessage(), 'Connection dropped or table locked'), 'Guard message mismatch');
    }
    test_assert($caught, 'Must abort immediately if $wpdb->last_error occurs');
    echo "  -> TEST 11 PASSED\n";

    // TEST 12: Apply mode strict UPDATE === 1 check
    echo "Running TEST 12: Strict UPDATE === 1 affected rows check...\n";
    $caught = false;
    try {
        $zeroUpdateDb = clone $db;
        $zeroUpdateDb->override_update_count = 0; // Simulate 0 rows updated
        $applyEnv = $validEnv;
        $applyEnv['WEACT_MIGRATION_MODE'] = 'apply';
        $applyEnv['WEACT_REMOVE_SYNTHETIC_PREVIEW'] = '1';
        run_migration_isolated($applyEnv, $zeroUpdateDb, $baseOptions);
    } catch (RuntimeException $e) {
        $caught = true;
        test_assert(str_contains($e->getMessage(), 'expected exactly 1'), 'Guard message mismatch');
    }
    test_assert($caught, 'Must abort if UPDATE affected rows !== 1');
    test_assert($zeroUpdateDb->rolled_back, 'Transaction must be rolled back on UPDATE failure');
    echo "  -> TEST 12 PASSED\n";

    // TEST 13: Transaction rollback on failure during apply
    echo "Running TEST 13: Transaction rollback on audit insert error...\n";
    $caught = false;
    try {
        $insertFailDb = clone $db;
        $insertFailDb->fail_next_insert = true;
        $applyEnv = $validEnv;
        $applyEnv['WEACT_MIGRATION_MODE'] = 'apply';
        $applyEnv['WEACT_REMOVE_SYNTHETIC_PREVIEW'] = '1';
        run_migration_isolated($applyEnv, $insertFailDb, $baseOptions);
    } catch (RuntimeException $e) {
        $caught = true;
        test_assert(str_contains($e->getMessage(), 'Failed to record audit event'), 'Guard message mismatch');
    }
    test_assert($caught, 'Must abort if audit event insertion fails');
    test_assert($insertFailDb->rolled_back, 'Transaction must be rolled back on audit event failure');
    echo "  -> TEST 13 PASSED\n";

    // TEST 14: Apply mode soft-deletes and writes audit events atomically
    echo "Running TEST 14: Apply mode execution and transaction commit...\n";
    $applyDb = new MockWpdb();
    $applyDb->animals = $mockAnimals;
    $applyDb->contents = $mockContents;
    $applyDb->animal_media = $mockAnimalMedia;
    $applyDb->animal_state_events = $mockAnimalEvents;
    $applyEnv = $validEnv;
    $applyEnv['WEACT_MIGRATION_MODE'] = 'apply';
    $applyEnv['WEACT_REMOVE_SYNTHETIC_PREVIEW'] = '1';
    $applyRes = run_migration_isolated($applyEnv, $applyDb, $baseOptions);
    test_assert($applyRes['mode'] === 'apply', 'Mode must be apply');
    test_assert($applyRes['status'] === 'applied_successfully', 'Status must be applied_successfully');
    test_assert($applyRes['animals']['soft_deleted_count'] === 155, '155 animals soft deleted');
    test_assert($applyRes['contents']['soft_deleted_count'] === 3, '3 contents soft deleted');
    test_assert(count($applyDb->updates) === 158, 'Exact 158 update statements executed');
    test_assert(count($applyDb->inserts) === 155, 'Exact 155 audit events inserted');
    test_assert($applyDb->committed, 'Transaction must be committed');
    test_assert(!$applyDb->transaction_active, 'Transaction must be closed');
    $receiptSaved = $GLOBALS['test_options']['_weact_synthetic_preview_removed'] ?? null;
    test_assert(is_array($receiptSaved), '_weact_synthetic_preview_removed option must be saved');
    test_assert(count($receiptSaved['animals']) === 155, 'Receipt must contain 155 animals');
    test_assert(count($receiptSaved['contents']) === 3, 'Receipt must contain 3 contents');
    echo "  -> TEST 14 PASSED\n";

    // TEST 15: Exact receipt-verified idempotency skip on rerun
    echo "Running TEST 15: Exact receipt-verified idempotency on rerun...\n";
    $rerunDb = new MockWpdb();
    // Animals and contents are now marked deleted with the exact timestamps and versions saved in receipt
    $postAnimals = $mockAnimals;
    foreach ($receiptSaved['animals'] as $uuid => $rEntry) {
        $postAnimals[$uuid]['deleted_at'] = $rEntry['deleted_at'];
        $postAnimals[$uuid]['version'] = $rEntry['version'];
        $postAnimals[$uuid]['updated_at'] = $receiptSaved['removed_at'];
    }
    $postContents = $mockContents;
    foreach ($receiptSaved['contents'] as $uuid => $rEntry) {
        $postContents[$uuid]['deleted_at'] = $rEntry['deleted_at'];
        $postContents[$uuid]['updated_at'] = $receiptSaved['removed_at'];
    }
    $rerunDb->animals = $postAnimals;
    $rerunDb->contents = $postContents;
    $rerunDb->animal_media = $mockAnimalMedia;
    $rerunDb->animal_state_events = $mockAnimalEvents;
    $rerunOptions = array_merge($baseOptions, [
        '_weact_synthetic_preview_removed' => $receiptSaved
    ]);
    $rerunRes = run_migration_isolated($applyEnv, $rerunDb, $rerunOptions);
    test_assert($rerunRes['animals']['already_deleted'] === 155, 'All 155 reported already deleted');
    test_assert($rerunRes['animals']['ready_to_soft_delete'] === 0, '0 animals ready to soft delete');
    test_assert($rerunRes['contents']['already_deleted'] === 3, 'All 3 reported already deleted');
    test_assert($rerunRes['contents']['ready_to_soft_delete'] === 0, '0 contents ready to soft delete');
    test_assert(count($rerunDb->updates) === 0, '0 updates on idempotent rerun');
    test_assert(count($rerunDb->inserts) === 0, '0 inserts on idempotent rerun');
    echo "  -> TEST 15 PASSED\n";

    // TEST 16: Idempotent rerun aborts if _weact_synthetic_preview_removed receipt is missing
    echo "Running TEST 16: Rerun aborts when receipt option is missing...\n";
    $caught = false;
    try {
        $noReceiptOptions = $baseOptions; // Has baseline but NO _weact_synthetic_preview_removed
        run_migration_isolated($applyEnv, $rerunDb, $noReceiptOptions);
    } catch (RuntimeException $e) {
        $caught = true;
        test_assert(str_contains($e->getMessage(), 'missing from _weact_synthetic_preview_removed receipt'), 'Guard message mismatch');
    }
    test_assert($caught, 'Must abort if deleted row lacks removal receipt');
    echo "  -> TEST 16 PASSED\n";

    // TEST 17: Idempotent rerun aborts if post-delete digest does not match receipt
    echo "Running TEST 17: Rerun aborts when post-delete digest mismatches receipt...\n";
    $caught = false;
    try {
        $tamperedReceiptOptions = $rerunOptions;
        $tamperedReceiptOptions['_weact_synthetic_preview_removed']['animals'][$fixtureAnimals[0]['public_id']]['row_sha256'] = 'tampered_receipt_hash';
        run_migration_isolated($applyEnv, $rerunDb, $tamperedReceiptOptions);
    } catch (RuntimeException $e) {
        $caught = true;
        test_assert(str_contains($e->getMessage(), 'row digest mismatch against removal receipt'), 'Guard message mismatch');
    }
    test_assert($caught, 'Must abort if row digest mismatches receipt');
    echo "  -> TEST 17 PASSED\n";

    echo "\nALL 17 OFFLINE UNIT TESTS PASSED SUCCESSFULLY!\n";
}
