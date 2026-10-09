<?php
/**
 * Synthetic content (news) seed — WK158999-4/12.
 *
 * No declare(strict_types=1) — wp eval-file wraps the file.
 *
 * Stub self-test (no WordPress / no DB):
 *   php /workspace/scripts/fixtures/seed-contents.php --self-test
 *
 * Stage gates (all required):
 *   WP_ENVIRONMENT_TYPE=staging
 *   WEACT_DATA_SCOPE=weact-new
 *   WEACT_STAGE_SEED_ALLOW=1
 *   WEACT_DEMO != 0
 * WP runtime: wp_get_environment_type()===staging, $wpdb->prefix===weactnew_.
 * Never print argv/env secrets. Full TRANSACTION; conflict → ROLLBACK.
 * Existing weact_collection_live option blocks synthetic seeds.
 *
 * Reads fixtures/contents.json (fixture_origin=synthetic) only.
 * Does not mutate animal rows. Relation attach is idempotent.
 */

const WEACT_CONTENT_SEED_AUTHOR = 'synthetic-content-seed';
const WEACT_CONTENT_KINDS = ['page', 'story', 'notice', 'faq', 'report'];
const WEACT_CONTENT_RELATIONS = ['rescue', 'update', 'adoption_review'];
const WEACT_CONTENT_FIXED_UUIDS = [
    'fe3d4c23-18bf-5f20-8069-2d097fd0a031',
    '49cca613-fccb-5de9-8ddc-f568cec8aeee',
    'cb260134-e43c-56b1-8765-d8476464eb36',
];

function weact_content_root()
{
    $root = getenv('WEACT_ROOT');
    if (is_string($root) && $root !== '') {
        return rtrim($root, '/');
    }
    return dirname(__DIR__, 2);
}

function weact_content_env($name)
{
    $value = getenv($name);
    if ($value !== false) {
        return (string)$value;
    }
    if (defined($name)) {
        return (string)constant($name);
    }
    return '';
}

function weact_content_assert_seed_gates($wpEnvironmentType = null, $tablePrefix = null)
{
    $envType = weact_content_env('WP_ENVIRONMENT_TYPE');
    if ($wpEnvironmentType === null && function_exists('wp_get_environment_type')) {
        $wpEnvironmentType = wp_get_environment_type();
    }
    if ($envType === 'production' || $wpEnvironmentType === 'production') {
        throw new RuntimeException('Seed refused: production environment is forbidden');
    }
    if ($envType !== 'staging') {
        throw new RuntimeException('Seed refused: WP_ENVIRONMENT_TYPE must be staging');
    }
    if ($wpEnvironmentType !== null && $wpEnvironmentType !== 'staging') {
        throw new RuntimeException('Seed refused: wp environment type must be staging');
    }
    $scope = weact_content_env('WEACT_DATA_SCOPE');
    if ($scope === '') {
        throw new RuntimeException('Seed refused: WEACT_DATA_SCOPE required');
    }
    if ($scope !== 'weact-new') {
        throw new RuntimeException('Seed refused: WEACT_DATA_SCOPE must be weact-new');
    }
    $allow = weact_content_env('WEACT_STAGE_SEED_ALLOW');
    if ($allow === '') {
        throw new RuntimeException('Seed refused: WEACT_STAGE_SEED_ALLOW required');
    }
    if ($allow !== '1') {
        throw new RuntimeException('Seed refused: WEACT_STAGE_SEED_ALLOW must be 1');
    }
    if (weact_content_env('WEACT_DEMO') === '0') {
        throw new RuntimeException('Seed refused: WEACT_DEMO must not be 0');
    }
    if ($tablePrefix !== null && $tablePrefix !== 'weactnew_') {
        throw new RuntimeException('Seed refused: table prefix must be weactnew_');
    }
    // Only an absent option permits fixtures. Malformed/falsy stored values
    // also refuse; standalone self-tests have no WordPress option API.
    if (function_exists('get_option')) {
        $missingCollectionOption = new stdClass();
        $collectionLive = get_option('weact_collection_live', $missingCollectionOption);
        if ((string)($GLOBALS['wpdb']->last_error ?? '') !== '') {
            throw new RuntimeException('Seed refused: collection state read failed');
        }
        if ($collectionLive !== $missingCollectionOption) {
            throw new RuntimeException('Seed refused: collection data is live');
        }
    } elseif (defined('ABSPATH')) {
        throw new RuntimeException('Seed refused: collection state cannot be checked');
    }
}

function weact_content_stub_enable_stage_gates()
{
    putenv('WP_ENVIRONMENT_TYPE=staging');
    putenv('WEACT_DATA_SCOPE=weact-new');
    putenv('WEACT_STAGE_SEED_ALLOW=1');
    putenv('WEACT_DEMO=1');
}

function weact_content_is_uuid($value)
{
    return is_string($value)
        && (bool)preg_match(
            '/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/Di',
            $value
        );
}

function weact_content_has_html($value)
{
    return is_string($value) && (bool)preg_match('/<[^>]+>/', $value);
}

function weact_content_parse_utc_datetime($value)
{
    if (!is_string($value)) {
        return null;
    }
    $dt = DateTimeImmutable::createFromFormat('Y-m-d H:i:s', $value, new DateTimeZone('UTC'));
    $errors = DateTimeImmutable::getLastErrors();
    if ($dt === false) {
        return null;
    }
    if (is_array($errors) && (($errors['warning_count'] ?? 0) > 0 || ($errors['error_count'] ?? 0) > 0)) {
        return null;
    }
    // exact round-trip — rejects 2026-02-30 / overflow normalized dates
    if ($dt->format('Y-m-d H:i:s') !== $value) {
        return null;
    }
    return $dt;
}

/**
 * Load fixtures/animals.json → public_id => {slug,name} (read-only).
 *
 * @return array<string,array{slug:string,name:string}>
 */
function weact_content_load_animal_fixtures($path = null)
{
    $path = $path ?? (weact_content_root() . '/fixtures/animals.json');
    $normalized = str_replace('\\', '/', (string)$path);
    if (str_contains($normalized, '/collection/')) {
        throw new RuntimeException('Seed refused: collection/ paths are forbidden');
    }
    if (!is_file($path)) {
        throw new RuntimeException('Seed refused: animals.json missing');
    }
    $doc = json_decode((string)file_get_contents($path), true);
    if (!is_array($doc) || !isset($doc['animals']) || !is_array($doc['animals'])) {
        throw new RuntimeException('Seed refused: animals.json invalid');
    }
    $out = [];
    foreach ($doc['animals'] as $animal) {
        if (!is_array($animal)) {
            continue;
        }
        $id = $animal['public_id'] ?? null;
        $slug = $animal['slug'] ?? null;
        $name = $animal['name'] ?? null;
        if (!weact_content_is_uuid($id) || !is_string($slug) || !is_string($name)) {
            continue;
        }
        $out[$id] = ['slug' => $slug, 'name' => $name];
    }
    return $out;
}

/**
 * Validate fixtures/contents.json document (no DB).
 *
 * @param array<string,mixed> $doc
 * @param array<string,array{slug:string,name:string}>|null $animalsById
 * @return list<array<string,mixed>> normalized content rows
 */
function weact_content_validate_doc(array $doc, $animalsById = null)
{
    if (($doc['fixture_origin'] ?? null) !== 'synthetic') {
        throw new RuntimeException('Seed refused: fixture_origin must be synthetic');
    }
    if (!isset($doc['contents']) || !is_array($doc['contents'])) {
        throw new RuntimeException('Seed refused: contents[] missing');
    }
    if (count($doc['contents']) !== 3) {
        throw new RuntimeException('Seed refused: expected exactly 3 contents');
    }
    if ($animalsById === null) {
        $animalsById = weact_content_load_animal_fixtures();
    }
    if (!is_array($animalsById)) {
        throw new RuntimeException('Seed refused: animal fixture index invalid');
    }
    $seenIds = [];
    $seenSlugs = [];
    $out = [];
    foreach ($doc['contents'] as $raw) {
        if (!is_array($raw)) {
            throw new RuntimeException('Seed refused: content row invalid');
        }
        if (($raw['fixture_origin'] ?? null) !== 'synthetic') {
            throw new RuntimeException('Seed refused: content fixture_origin must be synthetic');
        }
        $publicId = $raw['public_id'] ?? null;
        if (!weact_content_is_uuid($publicId)) {
            throw new RuntimeException('Seed refused: invalid content public_id');
        }
        if (!in_array($publicId, WEACT_CONTENT_FIXED_UUIDS, true)) {
            throw new RuntimeException('Seed refused: unexpected content public_id');
        }
        if (isset($seenIds[$publicId])) {
            throw new RuntimeException('Seed refused: duplicate content public_id');
        }
        $seenIds[$publicId] = true;
        $kind = $raw['kind'] ?? null;
        if (!is_string($kind) || !in_array($kind, WEACT_CONTENT_KINDS, true)) {
            throw new RuntimeException('Seed refused: invalid content kind');
        }
        $slug = $raw['slug'] ?? null;
        if (!is_string($slug) || !preg_match('/^synthetic-news-[a-z0-9-]{1,160}$/D', $slug)) {
            throw new RuntimeException('Seed refused: invalid synthetic content slug');
        }
        if (isset($seenSlugs[$slug])) {
            throw new RuntimeException('Seed refused: duplicate content slug');
        }
        $seenSlugs[$slug] = true;
        $title = $raw['title'] ?? null;
        $summary = $raw['summary'] ?? null;
        $body = $raw['body_html'] ?? null;
        if (!is_string($title) || $title === '' || mb_strlen($title) > 255) {
            throw new RuntimeException('Seed refused: invalid title');
        }
        // TEXT column: enforce byte length, not character count
        if (!is_string($summary) || $summary === '' || strlen($summary) > 65535) {
            throw new RuntimeException('Seed refused: invalid summary');
        }
        if (!is_string($body) || $body === '') {
            throw new RuntimeException('Seed refused: invalid body');
        }
        if (weact_content_has_html($title) || weact_content_has_html($summary) || weact_content_has_html($body)) {
            throw new RuntimeException('Seed refused: HTML not allowed in synthetic content fields');
        }
        $publishedAt = $raw['source_published_at'] ?? null;
        if (weact_content_parse_utc_datetime($publishedAt) === null) {
            throw new RuntimeException('Seed refused: invalid source_published_at');
        }
        $relation = $raw['relation'] ?? null;
        $animalId = $raw['animal_public_id'] ?? null;
        $expectedSlug = null;
        $expectedName = null;
        if ($relation !== null) {
            if (!is_string($relation) || !in_array($relation, WEACT_CONTENT_RELATIONS, true)) {
                throw new RuntimeException('Seed refused: invalid relation');
            }
            if (!weact_content_is_uuid($animalId)) {
                throw new RuntimeException('Seed refused: relation requires animal_public_id');
            }
            if (!isset($animalsById[$animalId])) {
                throw new RuntimeException('Seed refused: related animal UUID not in animals.json');
            }
            $expectedSlug = $animalsById[$animalId]['slug'];
            $expectedName = $animalsById[$animalId]['name'];
            if (!preg_match('/^synthetic-animal-\d{3}$/', $expectedSlug)
                || !str_starts_with($expectedName, '합성-')
            ) {
                throw new RuntimeException('Seed refused: related animal fixture not synthetic-owned');
            }
        } elseif ($animalId !== null) {
            throw new RuntimeException('Seed refused: animal_public_id without relation');
        }
        $out[] = [
            'public_id' => $publicId,
            'kind' => $kind,
            'slug' => $slug,
            'title' => $title,
            'summary' => $summary,
            'body_html' => $body,
            'source_published_at' => $publishedAt,
            'publication_status' => 'published',
            'author_ref' => WEACT_CONTENT_SEED_AUTHOR,
            'relation' => $relation,
            'animal_public_id' => $animalId,
            'expected_animal_slug' => $expectedSlug,
            'expected_animal_name' => $expectedName,
        ];
    }
    foreach (WEACT_CONTENT_FIXED_UUIDS as $fixed) {
        if (!isset($seenIds[$fixed])) {
            throw new RuntimeException('Seed refused: missing fixed content UUID');
        }
    }
    return $out;
}

function weact_content_load_doc($path = null)
{
    $path = $path ?? (weact_content_root() . '/fixtures/contents.json');
    $normalized = str_replace('\\', '/', (string)$path);
    if (str_contains($normalized, '/collection/')) {
        throw new RuntimeException('Seed refused: collection/ paths are forbidden');
    }
    if (!is_file($path)) {
        throw new RuntimeException('Seed refused: contents.json missing');
    }
    $doc = json_decode((string)file_get_contents($path), true);
    if (!is_array($doc)) {
        throw new RuntimeException('Seed refused: contents.json invalid JSON');
    }
    return $doc;
}

/**
 * True when DB/stub row is this seed's synthetic ownership.
 */
function weact_content_is_own_row(array $existing, array $fixture)
{
    return ($existing['public_id'] ?? null) === ($fixture['public_id'] ?? null)
        && ($existing['slug'] ?? null) === ($fixture['slug'] ?? null)
        && ($existing['author_ref'] ?? null) === WEACT_CONTENT_SEED_AUTHOR;
}

/**
 * @param object $db stub or wpdb-like with begin/commit/rollback + content/animal/relation ops
 * @return array{created:int,skipped:int,relations:int}
 */
function weact_content_seed($db, array $doc)
{
    weact_content_assert_seed_gates(
        method_exists($db, 'wpEnvironment') ? $db->wpEnvironment() : null,
        method_exists($db, 'tablePrefix') ? $db->tablePrefix() : null
    );
    $rows = weact_content_validate_doc($doc);
    try {
        $db->begin();
        $created = 0;
        $skipped = 0;
        $relations = 0;
        foreach ($rows as $fixture) {
            $byId = $db->getContentByPublicId($fixture['public_id']);
            $bySlug = $db->getContentBySlug($fixture['slug']);
            if ($byId !== null && !weact_content_is_own_row($byId, $fixture)) {
                throw new RuntimeException('Seed refused: content public_id owned by another row');
            }
            if ($bySlug !== null && ($bySlug['public_id'] ?? null) !== $fixture['public_id']) {
                throw new RuntimeException('Seed refused: content slug owned by another row');
            }
            if ($bySlug !== null && !weact_content_is_own_row($bySlug, $fixture)) {
                throw new RuntimeException('Seed refused: content slug not synthetic-owned');
            }
            if ($byId !== null && weact_content_is_own_row($byId, $fixture)) {
                $contentId = (int)$byId['id'];
                $skipped++;
            } else {
                $contentId = $db->insertContent($fixture);
                if ($contentId < 1) {
                    throw new RuntimeException('Database operation failed');
                }
                $created++;
            }
            if ($fixture['relation'] !== null) {
                $animal = $db->getAnimalByPublicId($fixture['animal_public_id']);
                if ($animal === null) {
                    throw new RuntimeException('Seed refused: related animal missing');
                }
                // Strict ownership: DB slug+name must match fixtures/animals.json entry
                if (($animal['slug'] ?? null) !== ($fixture['expected_animal_slug'] ?? null)
                    || ($animal['name'] ?? null) !== ($fixture['expected_animal_name'] ?? null)
                ) {
                    throw new RuntimeException('Seed refused: related animal ownership mismatch');
                }
                // Never mutate animal fields — attach relation only.
                if ($db->hasRelation((int)$animal['id'], $contentId, $fixture['relation'])) {
                    // idempotent
                } else {
                    if (!$db->insertRelation((int)$animal['id'], $contentId, $fixture['relation'])) {
                        throw new RuntimeException('Database operation failed');
                    }
                    $relations++;
                }
            }
        }
        $db->commit();
        return ['created' => $created, 'skipped' => $skipped, 'relations' => $relations];
    } catch (Throwable $e) {
        try {
            $db->rollback();
        } catch (Throwable $ignored) {
        }
        if ($e instanceof RuntimeException) {
            throw $e;
        }
        throw new RuntimeException('Database operation failed');
    }
}

/** In-memory DB for --self-test (no mysqli/PDO). */
final class WeactContentStubDb
{
    public $contents = []; // id => row
    public $animals = []; // public_id => row
    public $relations = []; // "a:c:r" => true
    public $nextId = 1;
    public $inTx = false;
    public $snapshot = null;
    public $prefix = 'weactnew_';
    public $env = 'staging';

    public function wpEnvironment()
    {
        return $this->env;
    }

    public function tablePrefix()
    {
        return $this->prefix;
    }

    public function begin()
    {
        $this->inTx = true;
        $this->snapshot = [
            'contents' => $this->contents,
            'relations' => $this->relations,
            'nextId' => $this->nextId,
        ];
    }

    public function commit()
    {
        $this->inTx = false;
        $this->snapshot = null;
    }

    public function rollback()
    {
        if ($this->snapshot !== null) {
            $this->contents = $this->snapshot['contents'];
            $this->relations = $this->snapshot['relations'];
            $this->nextId = $this->snapshot['nextId'];
        }
        $this->inTx = false;
        $this->snapshot = null;
    }

    public function getContentByPublicId($publicId)
    {
        foreach ($this->contents as $row) {
            if ($row['public_id'] === $publicId) {
                return $row;
            }
        }
        return null;
    }

    public function getContentBySlug($slug)
    {
        foreach ($this->contents as $row) {
            if ($row['slug'] === $slug) {
                return $row;
            }
        }
        return null;
    }

    public function insertContent(array $fixture)
    {
        $id = $this->nextId++;
        $this->contents[$id] = [
            'id' => $id,
            'public_id' => $fixture['public_id'],
            'kind' => $fixture['kind'],
            'slug' => $fixture['slug'],
            'title' => $fixture['title'],
            'summary' => $fixture['summary'],
            'body_html' => $fixture['body_html'],
            'publication_status' => 'published',
            'author_ref' => WEACT_CONTENT_SEED_AUTHOR,
            'source_published_at' => $fixture['source_published_at'],
        ];
        return $id;
    }

    public function getAnimalByPublicId($publicId)
    {
        return $this->animals[$publicId] ?? null;
    }

    public function hasRelation($animalId, $contentId, $relation)
    {
        return isset($this->relations[$animalId . ':' . $contentId . ':' . $relation]);
    }

    public function insertRelation($animalId, $contentId, $relation)
    {
        $this->relations[$animalId . ':' . $contentId . ':' . $relation] = true;
        return true;
    }
}

/** wpdb adapter for live stage seed. */
final class WeactContentWpDb
{
    private $wpdb;
    private $prefix;

    public function __construct($wpdb)
    {
        $this->wpdb = $wpdb;
        $this->prefix = $wpdb->prefix . 'weact_';
    }

    public function wpEnvironment()
    {
        return function_exists('wp_get_environment_type') ? wp_get_environment_type() : null;
    }

    public function tablePrefix()
    {
        return (string)$this->wpdb->prefix;
    }

    public function begin()
    {
        $this->check($this->wpdb->query('START TRANSACTION'));
    }

    public function commit()
    {
        $this->check($this->wpdb->query('COMMIT'));
    }

    public function rollback()
    {
        $this->wpdb->query('ROLLBACK');
    }

    private function check($result)
    {
        if ($result === false || $this->wpdb->last_error) {
            throw new RuntimeException('Database operation failed');
        }
    }

    private function rejectDbError()
    {
        // SELECT/get_var null must not hide query failures
        if ($this->wpdb->last_error) {
            throw new RuntimeException('Database operation failed');
        }
    }

    public function getContentByPublicId($publicId)
    {
        $row = $this->wpdb->get_row(
            $this->wpdb->prepare(
                "SELECT id, public_id, slug, author_ref, publication_status FROM {$this->prefix}contents WHERE public_id=%s LIMIT 1",
                $publicId
            ),
            ARRAY_A
        );
        $this->rejectDbError();
        return is_array($row) ? $row : null;
    }

    public function getContentBySlug($slug)
    {
        $row = $this->wpdb->get_row(
            $this->wpdb->prepare(
                "SELECT id, public_id, slug, author_ref, publication_status FROM {$this->prefix}contents WHERE slug=%s LIMIT 1",
                $slug
            ),
            ARRAY_A
        );
        $this->rejectDbError();
        return is_array($row) ? $row : null;
    }

    public function insertContent(array $fixture)
    {
        $ok = $this->wpdb->insert(
            $this->prefix . 'contents',
            [
                'public_id' => $fixture['public_id'],
                'kind' => $fixture['kind'],
                'slug' => $fixture['slug'],
                'title' => $fixture['title'],
                'summary' => $fixture['summary'],
                'body_html' => $fixture['body_html'],
                'publication_status' => 'published',
                'author_ref' => WEACT_CONTENT_SEED_AUTHOR,
                'source_published_at' => $fixture['source_published_at'],
            ]
        );
        $this->check($ok);
        return (int)$this->wpdb->insert_id;
    }

    public function getAnimalByPublicId($publicId)
    {
        $row = $this->wpdb->get_row(
            $this->wpdb->prepare(
                "SELECT id, public_id, slug, name FROM {$this->prefix}animals WHERE public_id=%s AND deleted_at IS NULL LIMIT 1",
                $publicId
            ),
            ARRAY_A
        );
        $this->rejectDbError();
        return is_array($row) ? $row : null;
    }

    public function hasRelation($animalId, $contentId, $relation)
    {
        $n = $this->wpdb->get_var(
            $this->wpdb->prepare(
                "SELECT COUNT(*) FROM {$this->prefix}animal_content WHERE animal_id=%d AND content_id=%d AND relation=%s",
                $animalId,
                $contentId,
                $relation
            )
        );
        $this->rejectDbError();
        return (int)$n > 0;
    }

    public function insertRelation($animalId, $contentId, $relation)
    {
        $ok = $this->wpdb->insert(
            $this->prefix . 'animal_content',
            [
                'animal_id' => $animalId,
                'content_id' => $contentId,
                'relation' => $relation,
            ]
        );
        if ($ok !== false) {
            $this->rejectDbError();
            return true;
        }
        // duplicate PK or other failure — only treat as ok when row already present
        $n = $this->wpdb->get_var(
            $this->wpdb->prepare(
                "SELECT COUNT(*) FROM {$this->prefix}animal_content WHERE animal_id=%d AND content_id=%d AND relation=%s",
                $animalId,
                $contentId,
                $relation
            )
        );
        if ($this->wpdb->last_error) {
            throw new RuntimeException('Database operation failed');
        }
        if ((int)$n > 0) {
            return true;
        }
        throw new RuntimeException('Database operation failed');
    }
}

function weact_content_selftest()
{
    $failures = 0;
    $say = static function ($line) {
        echo $line, "\n";
    };
    $fail = static function ($message) use (&$failures) {
        echo 'SELFTEST_FAIL ' . $message . "\n";
        $failures++;
    };

    putenv('WP_ENVIRONMENT_TYPE=production');
    putenv('WEACT_DATA_SCOPE=weact-new');
    putenv('WEACT_STAGE_SEED_ALLOW=1');
    putenv('WEACT_DEMO=1');
    try {
        weact_content_assert_seed_gates();
        $fail('expected production reject');
    } catch (Throwable $e) {
        $say('GATE_REJECT_PRODUCTION');
    }

    putenv('WP_ENVIRONMENT_TYPE=local');
    try {
        weact_content_assert_seed_gates();
        $fail('expected local reject');
    } catch (Throwable $e) {
        $say('GATE_REJECT_LOCAL');
    }

    weact_content_stub_enable_stage_gates();
    putenv('WEACT_DEMO=0');
    try {
        weact_content_assert_seed_gates();
        $fail('expected demo0 reject');
    } catch (Throwable $e) {
        $say('GATE_REJECT_DEMO0');
    }

    weact_content_stub_enable_stage_gates();
    putenv('WEACT_DATA_SCOPE');
    try {
        weact_content_assert_seed_gates();
        $fail('expected scope missing');
    } catch (Throwable $e) {
        $say('GATE_REJECT_SCOPE_MISSING');
    }

    weact_content_stub_enable_stage_gates();
    putenv('WEACT_STAGE_SEED_ALLOW');
    try {
        weact_content_assert_seed_gates();
        $fail('expected allow missing');
    } catch (Throwable $e) {
        $say('GATE_REJECT_ALLOW_MISSING');
    }

    weact_content_stub_enable_stage_gates();
    putenv('WEACT_STAGE_SEED_ALLOW=0');
    try {
        weact_content_assert_seed_gates();
        $fail('expected allow off');
    } catch (Throwable $e) {
        $say('GATE_REJECT_ALLOW_OFF');
    }

    weact_content_stub_enable_stage_gates();
    try {
        weact_content_assert_seed_gates('staging', 'weactnew_');
        $say('GATE_ACCEPT_STAGING');
        $say('GATE_ACCEPT_WP_PREFIX');
    } catch (Throwable $e) {
        $fail('expected staging accept');
    }

    weact_content_stub_enable_stage_gates();
    try {
        weact_content_assert_seed_gates('staging', 'wp_');
        $fail('expected bad prefix reject');
    } catch (Throwable $e) {
        $say('GATE_REJECT_BAD_PREFIX');
    }

    putenv('WEACT_ROOT=' . weact_content_root());
    try {
        $doc = weact_content_load_doc();
        $normalized = weact_content_validate_doc($doc);
        $say('VALIDATED_CONTENTS=' . count($normalized));
    } catch (Throwable $e) {
        $fail('validate doc: ' . $e->getMessage());
        $doc = null;
        $normalized = [];
    }

    $baseThree = static function () {
        return [
            [
                'fixture_origin' => 'synthetic',
                'public_id' => WEACT_CONTENT_FIXED_UUIDS[0],
                'kind' => 'story',
                'slug' => 'synthetic-news-new-home',
                'title' => '[합성] story',
                'summary' => '요약',
                'body_html' => '본문',
                'source_published_at' => '2026-10-07 00:00:00',
                'animal_public_id' => '5f662280-656e-56a5-9b5b-2dae498e8a05',
                'relation' => 'adoption_review',
            ],
            [
                'fixture_origin' => 'synthetic',
                'public_id' => WEACT_CONTENT_FIXED_UUIDS[1],
                'kind' => 'notice',
                'slug' => 'synthetic-news-volunteer',
                'title' => '[합성] notice',
                'summary' => '요약',
                'body_html' => '본문',
                'source_published_at' => '2026-10-06 00:00:00',
            ],
            [
                'fixture_origin' => 'synthetic',
                'public_id' => WEACT_CONTENT_FIXED_UUIDS[2],
                'kind' => 'report',
                'slug' => 'synthetic-news-care',
                'title' => '[합성] report',
                'summary' => '요약',
                'body_html' => '본문',
                'source_published_at' => '2026-10-05 00:00:00',
            ],
        ];
    };
    $goodAnimals = [
        '5f662280-656e-56a5-9b5b-2dae498e8a05' => [
            'slug' => 'synthetic-animal-044',
            'name' => '합성-044',
        ],
    ];

    // HTML reject
    try {
        $bad = $baseThree();
        $bad[0]['body_html'] = '<p>태그</p>';
        $bad[0]['relation'] = null;
        unset($bad[0]['animal_public_id']);
        weact_content_validate_doc(['fixture_origin' => 'synthetic', 'contents' => $bad], []);
        $fail('html body accepted');
    } catch (Throwable $e) {
        $say('REJECT_HTML_BODY');
    }

    // invalid calendar date (UTC exact)
    try {
        $bad = $baseThree();
        $bad[1]['source_published_at'] = '2026-02-30 00:00:00';
        weact_content_validate_doc(['fixture_origin' => 'synthetic', 'contents' => $bad], $goodAnimals);
        $fail('invalid date accepted');
    } catch (Throwable $e) {
        $say('REJECT_INVALID_DATE');
    }

    // summary TEXT byte overflow
    try {
        $bad = $baseThree();
        $bad[2]['summary'] = str_repeat('x', 65536);
        weact_content_validate_doc(['fixture_origin' => 'synthetic', 'contents' => $bad], $goodAnimals);
        $fail('oversized summary accepted');
    } catch (Throwable $e) {
        $say('REJECT_OVERSIZE_SUMMARY');
    }

    // animals.json name mismatch at validate time
    try {
        $wrongIndex = [
            '5f662280-656e-56a5-9b5b-2dae498e8a05' => [
                'slug' => 'synthetic-animal-044',
                'name' => '다른이름',
            ],
        ];
        weact_content_validate_doc(['fixture_origin' => 'synthetic', 'contents' => $baseThree()], $wrongIndex);
        $fail('wrong animal name accepted');
    } catch (Throwable $e) {
        $say('REJECT_WRONG_ANIMAL_NAME');
    }

    if ($doc !== null) {
        weact_content_stub_enable_stage_gates();
        $db = new WeactContentStubDb();
        $db->animals['5f662280-656e-56a5-9b5b-2dae498e8a05'] = [
            'id' => 44,
            'public_id' => '5f662280-656e-56a5-9b5b-2dae498e8a05',
            'slug' => 'synthetic-animal-044',
            'name' => '합성-044',
        ];
        try {
            $first = weact_content_seed($db, $doc);
            $say(
                'created=' . $first['created']
                . ' skipped=' . $first['skipped']
                . ' relations=' . $first['relations']
            );
            if ($first['created'] !== 3 || $first['skipped'] !== 0 || $first['relations'] !== 1) {
                $fail('first seed counts');
            }
            $second = weact_content_seed($db, $doc);
            $say(
                'created=' . $second['created']
                . ' skipped=' . $second['skipped']
                . ' relations=' . $second['relations']
            );
            if ($second['created'] !== 0 || $second['skipped'] !== 3 || $second['relations'] !== 0) {
                $fail('rerun skip counts');
            } else {
                $say('RERUN_SKIP_OK');
            }
            // relation still present once
            if (count($db->relations) !== 1) {
                $fail('relation not idempotent');
            } else {
                $say('RELATION_IDEMPOTENT');
            }
        } catch (Throwable $e) {
            $fail('seed stub: ' . $e->getMessage());
        }

        // DB animal name mismatch vs animals.json → rollback
        weact_content_stub_enable_stage_gates();
        $mismatch = new WeactContentStubDb();
        $mismatch->animals['5f662280-656e-56a5-9b5b-2dae498e8a05'] = [
            'id' => 44,
            'public_id' => '5f662280-656e-56a5-9b5b-2dae498e8a05',
            'slug' => 'synthetic-animal-044',
            'name' => '위조-044',
        ];
        try {
            weact_content_seed($mismatch, $doc);
            $fail('db animal name mismatch accepted');
        } catch (Throwable $e) {
            $say('REJECT_DB_ANIMAL_NAME');
            if (count($mismatch->contents) !== 0) {
                $fail('name mismatch leaked inserts');
            } else {
                $say('DB_ANIMAL_NAME_ROLLBACK');
            }
        }

        // foreign row conflict → full rollback
        weact_content_stub_enable_stage_gates();
        $hostile = new WeactContentStubDb();
        $hostile->animals['5f662280-656e-56a5-9b5b-2dae498e8a05'] = [
            'id' => 44,
            'public_id' => '5f662280-656e-56a5-9b5b-2dae498e8a05',
            'slug' => 'synthetic-animal-044',
            'name' => '합성-044',
        ];
        $hostile->contents[99] = [
            'id' => 99,
            'public_id' => WEACT_CONTENT_FIXED_UUIDS[0],
            'slug' => 'foreign-slug',
            'author_ref' => 'someone-else',
            'publication_status' => 'published',
        ];
        $hostile->nextId = 100;
        try {
            weact_content_seed($hostile, $doc);
            $fail('foreign conflict accepted');
        } catch (Throwable $e) {
            $say('CONFLICT_ROLLBACK');
            if (count($hostile->contents) !== 1) {
                $fail('rollback leaked inserts');
            } else {
                $say('ROLLBACK_CLEAN');
            }
        }
    }

    $say('STUB_ONLY_NO_DB');
    $say('NO_STRICT_TYPES_DECLARE');
    $say('AUTHOR_' . WEACT_CONTENT_SEED_AUTHOR);

    if ($failures === 0) {
        $say('SELFTEST_PASSED');
        return 0;
    }
    $say('SELFTEST_FAILED count=' . $failures);
    return 1;
}

function weact_content_run_wp_seed()
{
    if (!isset($GLOBALS['wpdb']) || !is_object($GLOBALS['wpdb'])) {
        throw new RuntimeException('Seed refused: $wpdb missing (use wp eval-file)');
    }
    if (is_dir('/workspace/fixtures')) {
        putenv('WEACT_ROOT=/workspace');
    }
    $db = new WeactContentWpDb($GLOBALS['wpdb']);
    weact_content_assert_seed_gates($db->wpEnvironment(), $db->tablePrefix());
    $doc = weact_content_load_doc();
    $stats = weact_content_seed($db, $doc);
    echo json_encode($stats, JSON_UNESCAPED_UNICODE), "\n";
}

if (PHP_SAPI === 'cli' && in_array('--self-test', $argv ?? [], true)) {
    putenv('WEACT_ROOT=' . (getenv('WEACT_ROOT') ?: weact_content_root()));
    exit(weact_content_selftest());
}

if (defined('ABSPATH')) {
    weact_content_run_wp_seed();
}
