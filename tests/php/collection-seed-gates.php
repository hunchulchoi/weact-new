<?php
declare(strict_types=1);
// Offline only: load declarations before marking the stub as WordPress.
$mode = $argv[1] ?? 'live';
$optionCalls = 0;
$optionValue = match ($mode) {
    'missing', 'read-error', 'false-value' => false,
    'live' => ['manifest_sha256' => str_repeat('a', 64), 'animals' => 155, 'source_system' => 'weact_public'],
    'empty-array' => [],
    'zero' => '0',
    'empty-string' => '',
    'null' => null,
    default => true,
};
if (!in_array($mode, ['no-wordpress', 'missing-function'], true)) {
    function get_option($name, $default = false) {
        global $optionCalls, $optionValue;
        if ($name !== 'weact_collection_live' || !($default instanceof stdClass)) {
            throw new RuntimeException('Unexpected option lookup');
        }
        $optionCalls++;
        if (in_array($GLOBALS['mode'], ['missing', 'read-error'], true)) {
            return $default;
        }
        return $optionValue;
    }
}
require __DIR__ . '/../../scripts/fixtures/seed.php';
require __DIR__ . '/../../scripts/fixtures/seed-media.php';
require __DIR__ . '/../../scripts/fixtures/seed-contents.php';
weact_fixture_stub_enable_stage_gates();
if ($mode !== 'no-wordpress') {
    define('ABSPATH', '/offline-wordpress-stub/');
}
$wpdb = (object)['prefix' => 'weactnew_', 'last_error' => $mode === 'read-error' ? 'offline read failure' : ''];
$allowed = in_array($mode, ['missing', 'no-wordpress'], true);
foreach (['weact_fixture_assert_seed_gates', 'weact_fixture_media_assert_gates', 'weact_content_assert_seed_gates'] as $gate) {
    try {
        $gate('staging', 'weactnew_');
        if (!$allowed) {
            throw new LogicException($gate . ' accepted an unsafe collection state');
        }
    } catch (RuntimeException $e) {
        if ($allowed || !str_contains($e->getMessage(), 'collection')) {
            throw $e;
        }
    }
}
if (!$allowed) {
    // Each WP entrypoint must stop at its gate, before domain/file/DB work.
    foreach (['weact_fixture_run_wp_seed', 'weact_fixture_media_run_wp', 'weact_content_run_wp_seed'] as $run) {
        try {
            $run();
            throw new LogicException($run . ' did not refuse');
        } catch (RuntimeException $e) {
            if (!str_contains($e->getMessage(), 'collection')) {
                throw $e;
            }
        }
    }
}
$expectedCalls = in_array($mode, ['no-wordpress', 'missing-function'], true) ? 0 : ($allowed ? 3 : 6);
if ($optionCalls !== $expectedCalls) {
    throw new RuntimeException('Option was not checked at every gate');
}
echo "collection seed gates passed: $mode\n";
