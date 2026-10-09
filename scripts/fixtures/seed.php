<?php
/**
 * Synthetic fixture animal seed (WK158999-4).
 *
 * NOTE: no declare(strict_types=1) — wp eval-file wraps the file so a declare
 * as the first statement fatals ("strict_types declaration must be the very
 * first statement in the script").
 *
 * Stub self-test (no WordPress / no DB):
 *   php /workspace/scripts/fixtures/seed.php --self-test
 *
 * Stage gates (all required):
 *   WP_ENVIRONMENT_TYPE=staging
 *   WEACT_DATA_SCOPE=weact-new
 *   WEACT_STAGE_SEED_ALLOW=1
 *   WEACT_DEMO != 0
 * WP runtime also requires wp_get_environment_type()===staging and
 * $wpdb->prefix===weactnew_. Never print argv/env secrets.
 * Existing weact_collection_live option blocks synthetic seeds.
 *
 * Reads fixtures/animals.json (fixture_origin=synthetic) only.
 * No collection/ photos. Stage seed execution waits for root go-ahead.
 */

const WEACT_FIXTURE_SEED_REASON = 'synthetic-fixture-seed';
const WEACT_FIXTURE_SEED_ACTOR = 'synthetic-fixture-seed';

/** Fields accepted by Weact\Animal::normalize (plus public_id/slug). */
const WEACT_FIXTURE_ANIMAL_FIELDS = [
    'public_id', 'slug', 'name', 'species_code', 'sex',
    'neuter_status', 'breed_label', 'size_label',
    'birth_date', 'birth_precision',
    'age_observed_months', 'age_observed_on',
    'weight_kg', 'weight_measured_on',
    'health_text', 'personality_text', 'care_notes',
    'rescue_background', 'rescue_date', 'rescue_location', 'rescue_project',
    'protection_status', 'adoption_status', 'application_status', 'publication_status',
    'is_hall_of_fame',
    'adoption_application_url', 'foster_application_url',
];

function weact_fixture_root()
{
    $root = getenv('WEACT_ROOT');
    if (is_string($root) && $root !== '') {
        return rtrim($root, '/');
    }
    return dirname(__DIR__, 2);
}

function weact_fixture_env($name)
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

/**
 * Stage seed gates. Does not open a DB connection or print secrets.
 *
 * @param string|null $wpEnvironmentType from wp_get_environment_type() when in WP
 * @param string|null $tablePrefix from $wpdb->prefix when in WP
 */
function weact_fixture_assert_seed_gates($wpEnvironmentType = null, $tablePrefix = null)
{
    $envType = weact_fixture_env('WP_ENVIRONMENT_TYPE');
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

    $scope = weact_fixture_env('WEACT_DATA_SCOPE');
    if ($scope === '') {
        throw new RuntimeException('Seed refused: WEACT_DATA_SCOPE required');
    }
    if ($scope !== 'weact-new') {
        throw new RuntimeException('Seed refused: WEACT_DATA_SCOPE must be weact-new');
    }

    $allow = weact_fixture_env('WEACT_STAGE_SEED_ALLOW');
    if ($allow === '') {
        throw new RuntimeException('Seed refused: WEACT_STAGE_SEED_ALLOW required');
    }
    if ($allow !== '1') {
        throw new RuntimeException('Seed refused: WEACT_STAGE_SEED_ALLOW must be 1');
    }

    if (weact_fixture_env('WEACT_DEMO') === '0') {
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

/** Configure staging allow env for stub tests only (never logs values). */
function weact_fixture_stub_enable_stage_gates()
{
    putenv('WP_ENVIRONMENT_TYPE=staging');
    putenv('WEACT_DATA_SCOPE=weact-new');
    putenv('WEACT_STAGE_SEED_ALLOW=1');
    putenv('WEACT_DEMO=1');
}

/**
 * Load synthetic animals.json only. Rejects collection/ paths.
 *
 * @return array{fixture_origin:string,animals:list<array<string,mixed>>}
 */
function weact_fixture_load_animals($path = null)
{
    $path = $path ?? (weact_fixture_root() . '/fixtures/animals.json');
    $normalized = str_replace('\\', '/', $path);
    if (str_contains($normalized, '/collection/')) {
        throw new RuntimeException('Seed refused: collection/ paths are forbidden');
    }
    if (!is_file($path)) {
        throw new RuntimeException('Seed refused: animals.json missing at ' . $path);
    }
    $raw = file_get_contents($path);
    if ($raw === false) {
        throw new RuntimeException('Seed refused: cannot read animals.json');
    }
    $doc = json_decode($raw, true);
    if (!is_array($doc)) {
        throw new RuntimeException('Seed refused: animals.json is not an object');
    }
    if (($doc['fixture_origin'] ?? null) !== 'synthetic') {
        throw new RuntimeException('Seed refused: fixture_origin must be synthetic');
    }
    if (!isset($doc['animals']) || !is_array($doc['animals'])) {
        throw new RuntimeException('Seed refused: animals[] missing');
    }
    return $doc;
}

/**
 * Map fixture card → Animal::normalize-allowed fields only.
 * Drops fixture_tab / initial_active / media_public_ids and other meta.
 *
 * @param array<string,mixed> $fixture
 * @return array<string,mixed>
 */
function weact_fixture_allowed_fields(array $fixture)
{
    $out = [];
    foreach (WEACT_FIXTURE_ANIMAL_FIELDS as $key) {
        if (!array_key_exists($key, $fixture)) {
            continue;
        }
        $out[$key] = $fixture[$key];
    }
    if (array_key_exists('age_observed_months', $out) && $out['age_observed_months'] !== null) {
        $out['age_observed_months'] = (int)$out['age_observed_months'];
    }
    if (array_key_exists('weight_kg', $out) && $out['weight_kg'] !== null && $out['weight_kg'] !== '') {
        $out['weight_kg'] = (float)$out['weight_kg'];
    }
    if (array_key_exists('is_hall_of_fame', $out)) {
        // Animal::normalize requires strict bool (JSON true/false → PHP bool).
        $out['is_hall_of_fame'] = $out['is_hall_of_fame'] === true || $out['is_hall_of_fame'] === 1
            || $out['is_hall_of_fame'] === '1';
    }
    return $out;
}

/**
 * First save: draft / available / closed / in_care (Repository create rule).
 *
 * @param array<string,mixed> $fixture
 * @return array<string,mixed>
 */
function weact_fixture_create_payload(array $fixture)
{
    $data = weact_fixture_allowed_fields($fixture);
    $data['protection_status'] = 'in_care';
    $data['adoption_status'] = 'available';
    $data['application_status'] = 'closed';
    $data['publication_status'] = 'draft';
    // schema 1.5: honorary flag independent of create axes; keep fixture value
    if (!array_key_exists('is_hall_of_fame', $data)) {
        $data['is_hall_of_fame'] = false;
    }
    return $data;
}

/**
 * Second save: target fixture axes (+ application URLs). Reason required by caller.
 *
 * @param array<string,mixed> $fixture
 * @return array<string,mixed>
 */
function weact_fixture_state_payload(array $fixture)
{
    $data = weact_fixture_allowed_fields($fixture);
    return [
        'public_id' => $data['public_id'],
        'protection_status' => 'in_care',
        'adoption_status' => $data['adoption_status'],
        'application_status' => $data['application_status'],
        'publication_status' => $data['publication_status'],
        'is_hall_of_fame' => $data['is_hall_of_fame'] ?? false,
        'adoption_application_url' => $data['adoption_application_url'] ?? null,
        'foster_application_url' => $data['foster_application_url'] ?? null,
    ];
}

/**
 * Synthetic ownership: fixed UUID + matching synthetic slug/name (+ optional seed_actor).
 *
 * @param array<string,mixed> $existing
 * @param array<string,mixed> $fixture
 */
function weact_fixture_is_synthetic_owned(array $existing, array $fixture, $actor = WEACT_FIXTURE_SEED_ACTOR)
{
    if (($existing['public_id'] ?? '') !== ($fixture['public_id'] ?? '')) {
        return false;
    }
    if (($existing['slug'] ?? '') !== ($fixture['slug'] ?? '')) {
        return false;
    }
    $slug = (string)($existing['slug'] ?? '');
    $name = (string)($existing['name'] ?? '');
    if (!preg_match('/^synthetic-animal-\d{3}$/', $slug)) {
        return false;
    }
    if (!str_starts_with($name, '합성-')) {
        return false;
    }
    if (isset($existing['seed_actor']) && (string)$existing['seed_actor'] !== (string)$actor) {
        return false;
    }
    return true;
}

/**
 * True when existing row has not yet reached fixture target axes (e.g. draft-only after crash).
 *
 * @param array<string,mixed> $existing
 * @param array<string,mixed> $fixture
 */
function weact_fixture_bool_flag($value)
{
    return $value === true || $value === 1 || $value === '1';
}

function weact_fixture_needs_state_recovery(array $existing, array $fixture)
{
    $target = weact_fixture_state_payload($fixture);
    foreach (['protection_status', 'adoption_status', 'application_status', 'publication_status'] as $axis) {
        if (($existing[$axis] ?? null) !== $target[$axis]) {
            return true;
        }
    }
    if (weact_fixture_bool_flag($existing['is_hall_of_fame'] ?? false)
        !== weact_fixture_bool_flag($target['is_hall_of_fame'] ?? false)
    ) {
        return true;
    }
    return false;
}

/**
 * Seed synthetic animals through Repository-like get/save.
 * Incomplete synthetic drafts are recovered; completed rows skipped. Never seeds media.
 *
 * @param object $repo object with get(string,?bool):?array and save(array,string,string,?int,string):array
 * @param array{animals:list<array<string,mixed>>} $doc
 * @return array{created:int,skipped:int,updated:int,recovered:int}
 */
function weact_fixture_seed_animals(
    $repo,
    array $doc,
    $role = 'admin',
    $actor = WEACT_FIXTURE_SEED_ACTOR
) {
    weact_fixture_assert_seed_gates();
    $created = 0;
    $skipped = 0;
    $updated = 0;
    $recovered = 0;
    foreach ($doc['animals'] as $fixture) {
        if (!is_array($fixture) || empty($fixture['public_id']) || !is_string($fixture['public_id'])) {
            throw new RuntimeException('Seed refused: animal missing public_id');
        }
        $uuid = $fixture['public_id'];
        $existing = $repo->get($uuid);
        if ($existing !== null) {
            if (!weact_fixture_is_synthetic_owned($existing, $fixture, $actor)) {
                throw new RuntimeException(
                    'Seed refused: public_id ' . $uuid . ' exists but is not synthetic fixture-owned'
                );
            }
            if (!weact_fixture_needs_state_recovery($existing, $fixture)) {
                $skipped++;
                continue;
            }
            $version = (int)($existing['version'] ?? 1);
            $repo->save(weact_fixture_state_payload($fixture), $role, $actor, $version, WEACT_FIXTURE_SEED_REASON);
            $recovered++;
            continue;
        }
        $createdRow = $repo->save(weact_fixture_create_payload($fixture), $role, $actor, null, '');
        $created++;
        $version = (int)($createdRow['version'] ?? 1);
        $repo->save(weact_fixture_state_payload($fixture), $role, $actor, $version, WEACT_FIXTURE_SEED_REASON);
        $updated++;
    }
    return [
        'created' => $created,
        'skipped' => $skipped,
        'updated' => $updated,
        'recovered' => $recovered,
    ];
}

/**
 * Verify every fixture UUID via Repository::get + target axes (no media).
 *
 * @param object $repo
 * @param array{animals:list<array<string,mixed>>} $doc
 * @return int verified count
 */
function weact_fixture_verify_animals($repo, array $doc)
{
    $ok = 0;
    foreach ($doc['animals'] as $fixture) {
        $row = $repo->get($fixture['public_id']);
        if ($row === null) {
            throw new RuntimeException('Verify failed: missing ' . $fixture['public_id']);
        }
        if (!weact_fixture_is_synthetic_owned($row, $fixture)) {
            throw new RuntimeException('Verify failed: not synthetic-owned ' . $fixture['public_id']);
        }
        if (weact_fixture_needs_state_recovery($row, $fixture)) {
            throw new RuntimeException('Verify failed: incomplete state ' . $fixture['public_id']);
        }
        $ok++;
    }
    return $ok;
}

/**
 * In-memory Repository stub for --self-test (mirrors create/update constraints lightly).
 */
final class WeactFixtureStubRepository
{
    /** @var array<string,array<string,mixed>> */
    public $store = [];
    /** @var list<array<string,mixed>> */
    public $calls = [];

    public function get($uuid, $lock = false)
    {
        return $this->store[$uuid] ?? null;
    }

    public function save(array $input, $role, $actor, $expectedVersion, $reason = '')
    {
        if (!in_array($role, ['operator', 'admin'], true)) {
            throw new RuntimeException('Mutation forbidden');
        }
        foreach (['fixture_tab', 'initial_active', 'media_public_ids'] as $forbidden) {
            if (array_key_exists($forbidden, $input)) {
                throw new RuntimeException("Forbidden field in save: $forbidden");
            }
        }
        $uuid = $input['public_id'] ?? '';
        if (!is_string($uuid) || $uuid === '') {
            throw new RuntimeException('public_id required');
        }
        $old = $this->get($uuid);
        $this->calls[] = [
            'input' => $input,
            'role' => $role,
            'actor' => $actor,
            'expectedVersion' => $expectedVersion,
            'reason' => $reason,
            'mode' => $old ? 'update' : 'create',
        ];
        if ($old) {
            if ($expectedVersion === null || (int)$old['version'] !== (int)$expectedVersion) {
                throw new RuntimeException('Conflict');
            }
            $next = array_replace($old, $input);
            $next['version'] = (int)$old['version'] + 1;
            $next['seed_actor'] = $actor;
            $this->store[$uuid] = $next;
            return $next;
        }
        if ($expectedVersion !== null) {
            throw new RuntimeException('Conflict create');
        }
        foreach (
            [
                'protection_status' => 'in_care',
                'adoption_status' => 'available',
                'publication_status' => 'draft',
            ] as $axis => $allowed
        ) {
            if (($input[$axis] ?? $allowed) !== $allowed) {
                throw new RuntimeException("Create a draft before changing state ($axis)");
            }
        }
        if (($input['application_status'] ?? 'closed') !== 'closed') {
            throw new RuntimeException('Create a draft before changing state (application_status)');
        }
        $row = array_replace($input, ['version' => 1, 'seed_actor' => $actor]);
        $this->store[$uuid] = $row;
        return $row;
    }
}

function weact_fixture_selftest()
{
    $failures = 0;
    $say = static function ($line) {
        echo $line, "\n";
    };
    $fail = static function ($message) use (&$failures) {
        echo "SELFTEST_FAIL $message\n";
        $failures++;
    };

    // Gate matrix (pure PHP; no DB). Never echo env/secret values.
    putenv('WP_ENVIRONMENT_TYPE=production');
    putenv('WEACT_DATA_SCOPE=weact-new');
    putenv('WEACT_STAGE_SEED_ALLOW=1');
    putenv('WEACT_DEMO=1');
    try {
        weact_fixture_assert_seed_gates();
        $fail('expected production reject');
    } catch (Throwable $e) {
        $say('GATE_REJECT_PRODUCTION');
    }

    putenv('WP_ENVIRONMENT_TYPE=local');
    try {
        weact_fixture_assert_seed_gates();
        $fail('expected local reject');
    } catch (Throwable $e) {
        $say('GATE_REJECT_LOCAL');
    }

    weact_fixture_stub_enable_stage_gates();
    putenv('WEACT_DEMO=0');
    try {
        weact_fixture_assert_seed_gates();
        $fail('expected demo0 reject');
    } catch (Throwable $e) {
        $say('GATE_REJECT_DEMO0');
    }

    weact_fixture_stub_enable_stage_gates();
    putenv('WEACT_DATA_SCOPE');
    try {
        weact_fixture_assert_seed_gates();
        $fail('expected scope missing reject');
    } catch (Throwable $e) {
        $say('GATE_REJECT_SCOPE_MISSING');
    }

    weact_fixture_stub_enable_stage_gates();
    putenv('WEACT_STAGE_SEED_ALLOW');
    try {
        weact_fixture_assert_seed_gates();
        $fail('expected allow missing reject');
    } catch (Throwable $e) {
        $say('GATE_REJECT_ALLOW_MISSING');
    }

    weact_fixture_stub_enable_stage_gates();
    putenv('WEACT_STAGE_SEED_ALLOW=0');
    try {
        weact_fixture_assert_seed_gates();
        $fail('expected allow off reject');
    } catch (Throwable $e) {
        $say('GATE_REJECT_ALLOW_OFF');
    }

    weact_fixture_stub_enable_stage_gates();
    try {
        weact_fixture_assert_seed_gates('staging', 'weactnew_');
        $say('GATE_ACCEPT_STAGING');
        $say('GATE_ACCEPT_WP_PREFIX');
    } catch (Throwable $e) {
        $fail('expected staging accept');
    }

    weact_fixture_stub_enable_stage_gates();
    try {
        weact_fixture_assert_seed_gates('staging', 'wp_');
        $fail('expected bad prefix reject');
    } catch (Throwable $e) {
        $say('GATE_REJECT_BAD_PREFIX');
    }

    // collection path forbidden
    weact_fixture_stub_enable_stage_gates();
    try {
        weact_fixture_load_animals(weact_fixture_root() . '/collection/animals.json');
        $fail('expected collection path reject');
    } catch (Throwable $e) {
        $say('GATE_REJECT_COLLECTION');
    }

    weact_fixture_stub_enable_stage_gates();

    $doc = weact_fixture_load_animals();
    if (($doc['fixture_origin'] ?? '') !== 'synthetic') {
        $fail('fixture_origin');
    }
    if (count($doc['animals']) !== 155) {
        $fail('expected 155 animals, got ' . count($doc['animals']));
    }

    $repo = new WeactFixtureStubRepository();
    $first = weact_fixture_seed_animals($repo, $doc);
    $say(
        'created=' . $first['created']
        . ' skipped=' . $first['skipped']
        . ' updated=' . $first['updated']
        . ' recovered=' . $first['recovered']
    );
    if ($first['created'] !== 155 || $first['skipped'] !== 0 || $first['updated'] !== 155 || $first['recovered'] !== 0) {
        $fail('first seed counts');
    }
    try {
        $verified = weact_fixture_verify_animals($repo, $doc);
        $say('verified=' . $verified);
        if ($verified !== 155) {
            $fail('verify count');
        }
    } catch (Throwable $e) {
        $fail('verify: ' . $e->getMessage());
    }

    // schema 1.5 hall-of-fame: honorary 37 true, rest false (stub store)
    $hofTrue = 0;
    $hofFalse = 0;
    foreach ($doc['animals'] as $fixture) {
        $row = $repo->get($fixture['public_id']);
        $flag = weact_fixture_bool_flag($row['is_hall_of_fame'] ?? false);
        $want = !empty($fixture['is_hall_of_fame']);
        if ($flag !== $want) {
            $fail('hall_of_fame mismatch ' . $fixture['public_id']);
        }
        if (($fixture['fixture_tab'] ?? '') === 'honorary') {
            if (($row['adoption_status'] ?? '') !== 'available'
                || ($row['application_status'] ?? '') !== 'closed'
            ) {
                $fail('honorary axes ' . $fixture['public_id']);
            }
            if (!$flag) {
                $fail('honorary flag false ' . $fixture['public_id']);
            }
            $hofTrue++;
        } elseif ($flag) {
            $fail('non-honorary flag true ' . $fixture['public_id']);
        } else {
            $hofFalse++;
        }
    }
    $say('hall_of_fame_true=' . $hofTrue . ' hall_of_fame_false=' . $hofFalse);
    if ($hofTrue !== 37 || $hofFalse !== 118) {
        $fail('hall_of_fame counts');
    } else {
        $say('HALL_OF_FAME_OK');
    }

    $second = weact_fixture_seed_animals($repo, $doc);
    $say(
        'created=' . $second['created']
        . ' skipped=' . $second['skipped']
        . ' updated=' . $second['updated']
        . ' recovered=' . $second['recovered']
    );
    if ($second['created'] !== 0 || $second['skipped'] !== 155 || $second['updated'] !== 0 || $second['recovered'] !== 0) {
        $fail('rerun skip counts');
    }

    // Incomplete draft recovery: create-only then re-seed one card
    $partial = new WeactFixtureStubRepository();
    $one = $doc['animals'][0];
    $partial->save(weact_fixture_create_payload($one), 'admin', WEACT_FIXTURE_SEED_ACTOR, null, '');
    if (($partial->get($one['public_id'])['publication_status'] ?? '') !== 'draft') {
        $fail('partial setup');
    }
    $recover = weact_fixture_seed_animals($partial, ['animals' => [$one]]);
    $say(
        'recover_created=' . $recover['created']
        . ' recover_skipped=' . $recover['skipped']
        . ' recover_updated=' . $recover['updated']
        . ' recover_recovered=' . $recover['recovered']
    );
    if ($recover['recovered'] !== 1 || $recover['created'] !== 0 || $recover['skipped'] !== 0) {
        $fail('draft recovery counts');
    }
    $after = $partial->get($one['public_id']);
    if (($after['publication_status'] ?? '') !== 'published') {
        $fail('draft recovery did not publish');
    } else {
        $say('DRAFT_RECOVERED');
    }

    $createOk = false;
    $reasonOk = false;
    $noMeta = true;
    $noMedia = true;
    foreach ($repo->calls as $call) {
        $input = $call['input'];
        foreach (['fixture_tab', 'initial_active', 'media_public_ids'] as $bad) {
            if (array_key_exists($bad, $input)) {
                $noMeta = false;
            }
        }
        if (isset($input['media']) || isset($input['gallery']) || isset($input['asset_id'])) {
            $noMedia = false;
        }
        if ($call['mode'] === 'create') {
            if (
                ($input['publication_status'] ?? '') === 'draft'
                && ($input['adoption_status'] ?? '') === 'available'
                && ($input['application_status'] ?? '') === 'closed'
                && ($input['protection_status'] ?? '') === 'in_care'
            ) {
                $createOk = true;
            }
        }
        if ($call['mode'] === 'update' && $call['reason'] === WEACT_FIXTURE_SEED_REASON) {
            $reasonOk = true;
            if (($input['publication_status'] ?? '') !== 'published') {
                $fail('update should publish');
            }
        }
    }
    if ($createOk) {
        $say('CREATE_DRAFT_AVAILABLE_CLOSED_IN_CARE');
    } else {
        $fail('create draft axes');
    }
    if ($reasonOk) {
        $say('REASON_synthetic-fixture-seed');
    } else {
        $fail('missing seed reason');
    }
    if ($noMeta) {
        $say('NO_FIXTURE_TAB_META');
    } else {
        $fail('fixture meta leaked into save');
    }
    if ($noMedia) {
        $say('NO_MEDIA_SEED');
    } else {
        $fail('media seed attempted');
    }
    $say('STUB_ONLY_NO_DB');
    $say('NO_STRICT_TYPES_DECLARE');

    if ($failures === 0) {
        $say('SELFTEST_PASSED');
        return 0;
    }
    $say('SELFTEST_FAILED count=' . $failures);
    return 1;
}

function weact_fixture_run_wp_seed()
{
    if (!isset($GLOBALS['wpdb']) || !is_object($GLOBALS['wpdb'])) {
        throw new RuntimeException('Seed refused: $wpdb missing (use wp eval-file)');
    }
    $wpEnv = function_exists('wp_get_environment_type') ? wp_get_environment_type() : null;
    weact_fixture_assert_seed_gates($wpEnv, (string)$GLOBALS['wpdb']->prefix);
    if (!class_exists('\\Weact\\Repository')) {
        throw new RuntimeException('Seed refused: Weact\\Repository not loaded');
    }
    // eval-file runs inside WP; prefer /workspace when mounted
    if (is_dir('/workspace/fixtures')) {
        putenv('WEACT_ROOT=/workspace');
    }
    $repo = new \Weact\Repository($GLOBALS['wpdb']);
    $doc = weact_fixture_load_animals();
    $stats = weact_fixture_seed_animals($repo, $doc);
    $stats['verified'] = weact_fixture_verify_animals($repo, $doc);
    echo json_encode($stats, JSON_UNESCAPED_UNICODE), "\n";
}

// Entrypoints
if (PHP_SAPI === 'cli' && in_array('--self-test', $argv ?? [], true)) {
    putenv('WEACT_ROOT=' . (getenv('WEACT_ROOT') ?: weact_fixture_root()));
    exit(weact_fixture_selftest());
}

if (defined('ABSPATH')) {
    weact_fixture_run_wp_seed();
}
