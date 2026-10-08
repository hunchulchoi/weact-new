<?php
/**
 * No-DB unit checks for fixtures/contents.json (WK158999-4/12).
 * Run: php /workspace/tests/php/content-fixtures.php
 * Does not open MariaDB/MinIO. Never prints secrets.
 */
$root = getenv('WEACT_ROOT');
if (!is_string($root) || $root === '') {
    $root = dirname(__DIR__, 2);
}
$seed = $root . '/scripts/fixtures/seed-contents.php';
if (!is_file($seed)) {
    fwrite(STDERR, "missing seed-contents.php\n");
    exit(1);
}

// Load helpers without executing seed entrypoints: temporarily clear argv self-test/ABSPATH.
$argvBackup = $argv ?? [];
$argv = ['content-fixtures.php'];
require $seed;
$argv = $argvBackup;

$assertions = 0;
$fail = static function ($message) {
    echo 'CONTENT_FIXTURE_FAIL ' . $message . "\n";
    exit(1);
};
$ok = static function ($cond, $message) use (&$assertions, $fail) {
    $assertions++;
    if (!$cond) {
        $fail($message);
    }
};

putenv('WEACT_ROOT=' . $root);
$doc = weact_content_load_doc($root . '/fixtures/contents.json');
$rows = weact_content_validate_doc($doc);

$ok(count($rows) === 3, 'exactly 3 contents');
$ok(($doc['fixture_origin'] ?? null) === 'synthetic', 'doc origin synthetic');

$ids = array_column($rows, 'public_id');
foreach (WEACT_CONTENT_FIXED_UUIDS as $fixed) {
    $ok(in_array($fixed, $ids, true), 'fixed uuid present');
}

$bySlug = [];
foreach ($rows as $row) {
    $ok($row['author_ref'] === WEACT_CONTENT_SEED_AUTHOR, 'author_ref seed actor');
    $ok($row['publication_status'] === 'published', 'normalized published');
    $ok(!weact_content_has_html($row['body_html']), 'body html-free');
    $ok(str_starts_with($row['slug'], 'synthetic-news-'), 'synthetic slug prefix');
    $bySlug[$row['slug']] = $row;
}

$ok(isset($bySlug['synthetic-news-new-home']), 'story slug');
$ok(($bySlug['synthetic-news-new-home']['kind'] ?? null) === 'story', 'story kind');
$ok(($bySlug['synthetic-news-new-home']['relation'] ?? null) === 'adoption_review', 'adoption_review');
$ok(
    ($bySlug['synthetic-news-new-home']['animal_public_id'] ?? null)
    === '5f662280-656e-56a5-9b5b-2dae498e8a05',
    'linked animal uuid'
);
$ok(isset($bySlug['synthetic-news-volunteer']) && $bySlug['synthetic-news-volunteer']['kind'] === 'notice', 'notice');
$ok(isset($bySlug['synthetic-news-care']) && $bySlug['synthetic-news-care']['kind'] === 'report', 'report');
$ok(($bySlug['synthetic-news-volunteer']['relation'] ?? null) === null, 'notice no relation');
$ok(($bySlug['synthetic-news-care']['relation'] ?? null) === null, 'report no relation');

// animals.json ownership check (read-only; no DB)
$animalsPath = $root . '/fixtures/animals.json';
$ok(is_file($animalsPath), 'animals.json present');
$animalsDoc = json_decode((string)file_get_contents($animalsPath), true);
$ok(is_array($animalsDoc), 'animals.json parse');
$animal = null;
foreach (($animalsDoc['animals'] ?? []) as $candidate) {
    if (($candidate['public_id'] ?? null) === '5f662280-656e-56a5-9b5b-2dae498e8a05') {
        $animal = $candidate;
        break;
    }
}
$ok(is_array($animal), 'linked animal in fixtures');
$ok(($animal['slug'] ?? null) === 'synthetic-animal-044', 'linked animal synthetic slug');
$ok(($animal['name'] ?? null) === '합성-044', 'linked animal exact name');

$index = weact_content_load_animal_fixtures($animalsPath);
$ok(isset($index['5f662280-656e-56a5-9b5b-2dae498e8a05']), 'animal index has linked uuid');
$ok($index['5f662280-656e-56a5-9b5b-2dae498e8a05']['slug'] === 'synthetic-animal-044', 'index slug');
$ok($index['5f662280-656e-56a5-9b5b-2dae498e8a05']['name'] === '합성-044', 'index name');

foreach ($rows as $row) {
    $ok(weact_content_parse_utc_datetime($row['source_published_at']) !== null, 'utc datetime');
    $ok(strlen($row['summary']) <= 65535, 'summary bytes');
    if ($row['relation'] !== null) {
        $ok($row['expected_animal_slug'] === 'synthetic-animal-044', 'expected slug from animals.json');
        $ok($row['expected_animal_name'] === '합성-044', 'expected name from animals.json');
    }
}

$ok(weact_content_parse_utc_datetime('2026-02-30 00:00:00') === null, 'reject invalid calendar date');

echo $assertions . " content fixture assertions passed\n";
exit(0);
