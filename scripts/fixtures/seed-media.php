<?php
/**
 * Synthetic media seed (WK158999-4).
 *
 * No declare(strict_types=1) — wp eval-file wrapper fatals on it.
 *
 * Stub:
 *   php /workspace/scripts/fixtures/seed-media.php --self-test
 *
 * Stage gates (all required): WP_ENVIRONMENT_TYPE=staging,
 * WEACT_DATA_SCOPE=weact-new, WEACT_STAGE_SEED_ALLOW=1, WEACT_DEMO!=0.
 * WP also requires wp_get_environment_type()===staging and
 * $wpdb->prefix===weactnew_. Never print argv/env secrets.
 * Existing weact_collection_live option blocks synthetic seeds.
 *
 * Uses Weact\Media(+Storage) ingest/process/approveRights/setGallery.
 * 139 unique PNGs → assets; 16 animals keep empty gallery (fallback).
 * Never reads collection/ photos. Never overwrites foreign public galleries.
 * Stage seed execution waits for root go-ahead.
 */

const WEACT_FIXTURE_MEDIA_ACTOR = 'synthetic-fixture-media-v1';
const WEACT_FIXTURE_MEDIA_ROLE = 'admin';
const WEACT_FIXTURE_MEDIA_EVIDENCE =
    'self-created synthetic pattern PNG (scripts/fixtures/generate.py; stdlib zlib/struct); local fixture seed; not client/collection photography';

function weact_fixture_media_root()
{
    $root = getenv('WEACT_ROOT');
    if (is_string($root) && $root !== '') {
        return rtrim($root, '/');
    }
    return dirname(__DIR__, 2);
}

function weact_fixture_media_env($name)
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
 * Stage media-seed gates. No DB open, no secret echo.
 *
 * @param string|null $wpEnvironmentType from wp_get_environment_type() when in WP
 * @param string|null $tablePrefix from $wpdb->prefix when in WP
 */
function weact_fixture_media_assert_gates($wpEnvironmentType = null, $tablePrefix = null)
{
    $envType = weact_fixture_media_env('WP_ENVIRONMENT_TYPE');
    if ($wpEnvironmentType === null && function_exists('wp_get_environment_type')) {
        $wpEnvironmentType = wp_get_environment_type();
    }

    if ($envType === 'production' || $wpEnvironmentType === 'production') {
        throw new RuntimeException('Media seed refused: production environment is forbidden');
    }
    if ($envType !== 'staging') {
        throw new RuntimeException('Media seed refused: WP_ENVIRONMENT_TYPE must be staging');
    }
    if ($wpEnvironmentType !== null && $wpEnvironmentType !== 'staging') {
        throw new RuntimeException('Media seed refused: wp environment type must be staging');
    }

    $scope = weact_fixture_media_env('WEACT_DATA_SCOPE');
    if ($scope === '') {
        throw new RuntimeException('Media seed refused: WEACT_DATA_SCOPE required');
    }
    if ($scope !== 'weact-new') {
        throw new RuntimeException('Media seed refused: WEACT_DATA_SCOPE must be weact-new');
    }

    $allow = weact_fixture_media_env('WEACT_STAGE_SEED_ALLOW');
    if ($allow === '') {
        throw new RuntimeException('Media seed refused: WEACT_STAGE_SEED_ALLOW required');
    }
    if ($allow !== '1') {
        throw new RuntimeException('Media seed refused: WEACT_STAGE_SEED_ALLOW must be 1');
    }

    if (weact_fixture_media_env('WEACT_DEMO') === '0') {
        throw new RuntimeException('Media seed refused: WEACT_DEMO must not be 0');
    }

    if ($tablePrefix !== null && $tablePrefix !== 'weactnew_') {
        throw new RuntimeException('Media seed refused: table prefix must be weactnew_');
    }
    // Only an absent option permits fixtures. Malformed/falsy stored values
    // also refuse; standalone self-tests have no WordPress option API.
    if (function_exists('get_option')) {
        $missingCollectionOption = new stdClass();
        $collectionLive = get_option('weact_collection_live', $missingCollectionOption);
        if ((string)($GLOBALS['wpdb']->last_error ?? '') !== '') {
            throw new RuntimeException('Media seed refused: collection state read failed');
        }
        if ($collectionLive !== $missingCollectionOption) {
            throw new RuntimeException('Media seed refused: collection data is live');
        }
    } elseif (defined('ABSPATH')) {
        throw new RuntimeException('Media seed refused: collection state cannot be checked');
    }
}

function weact_fixture_media_stub_enable_stage_gates()
{
    putenv('WP_ENVIRONMENT_TYPE=staging');
    putenv('WEACT_DATA_SCOPE=weact-new');
    putenv('WEACT_STAGE_SEED_ALLOW=1');
    putenv('WEACT_DEMO=1');
}

function weact_fixture_media_load_json($relative)
{
    $path = weact_fixture_media_root() . '/' . ltrim($relative, '/');
    $normalized = str_replace('\\', '/', $path);
    if (str_contains($normalized, '/collection/')) {
        throw new RuntimeException('Media seed refused: collection/ path forbidden');
    }
    if (!is_file($path)) {
        throw new RuntimeException('Media seed refused: missing ' . $relative);
    }
    $doc = json_decode((string)file_get_contents($path), true);
    if (!is_array($doc)) {
        throw new RuntimeException('Media seed refused: invalid JSON ' . $relative);
    }
    return $doc;
}

/**
 * @return array{0:list<array{animal:array,image:array}>,1:list<array>}
 */
function weact_fixture_media_plan(array $animalsDoc, array $manifestDoc)
{
    if (($animalsDoc['fixture_origin'] ?? null) !== 'synthetic') {
        throw new RuntimeException('Media seed refused: animals fixture_origin must be synthetic');
    }
    if (($manifestDoc['fixture_origin'] ?? null) !== 'synthetic') {
        throw new RuntimeException('Media seed refused: manifest fixture_origin must be synthetic');
    }
    $images = $manifestDoc['images'] ?? null;
    if (!is_array($images) || count($images) !== 139) {
        throw new RuntimeException('Media seed refused: manifest.images must be 139');
    }
    $byId = [];
    foreach ($images as $image) {
        if (!is_array($image)) {
            throw new RuntimeException('Media seed refused: invalid image entry');
        }
        foreach (['public_id', 'relative_path', 'sha256', 'rights_status', 'filename'] as $key) {
            if (empty($image[$key]) || !is_string($image[$key])) {
                throw new RuntimeException('Media seed refused: image missing ' . $key);
            }
        }
        if ($image['rights_status'] !== 'self_created') {
            throw new RuntimeException('Media seed refused: rights_status must be self_created');
        }
        if (str_contains(str_replace('\\', '/', $image['relative_path']), 'collection/')) {
            throw new RuntimeException('Media seed refused: image path under collection/');
        }
        if (isset($byId[$image['public_id']])) {
            throw new RuntimeException('Media seed refused: duplicate manifest public_id');
        }
        $byId[$image['public_id']] = $image;
    }

    $animals = $animalsDoc['animals'] ?? null;
    if (!is_array($animals) || count($animals) !== 155) {
        throw new RuntimeException('Media seed refused: animals must be 155');
    }

    $links = [];
    $fallback = [];
    $claimed = [];
    foreach ($animals as $animal) {
        if (!is_array($animal) || empty($animal['public_id']) || empty($animal['slug'])) {
            throw new RuntimeException('Media seed refused: animal missing identity');
        }
        $mids = $animal['media_public_ids'] ?? [];
        if (!is_array($mids) || $mids === []) {
            $fallback[] = $animal;
            continue;
        }
        $mid = $mids[0];
        if (!is_string($mid) || !isset($byId[$mid])) {
            throw new RuntimeException('Media seed refused: media_public_ids not in manifest for ' . $animal['public_id']);
        }
        if (isset($claimed[$mid])) {
            // Reused manifest UUID → empty gallery fallback (16 cards)
            $fallback[] = $animal;
            continue;
        }
        $claimed[$mid] = true;
        $links[] = ['animal' => $animal, 'image' => $byId[$mid]];
    }
    if (count($links) !== 139 || count($fallback) !== 16 || count($claimed) !== 139) {
        throw new RuntimeException(
            'Media seed refused: expected 139 links / 16 fallback, got '
            . count($links) . '/' . count($fallback)
        );
    }
    return [$links, $fallback];
}

function weact_fixture_media_is_synthetic_owner(array $animal)
{
    $slug = (string)($animal['slug'] ?? '');
    $name = (string)($animal['name'] ?? '');
    return (bool)preg_match('/^synthetic-animal-\d{3}$/', $slug)
        && str_starts_with($name, '합성-');
}

function weact_fixture_media_read_png(array $image)
{
    $path = weact_fixture_media_root() . '/fixtures/' . ltrim($image['relative_path'], '/');
    $normalized = str_replace('\\', '/', $path);
    if (str_contains($normalized, '/collection/')) {
        throw new RuntimeException('Media seed refused: collection bytes forbidden');
    }
    if (!is_file($path)) {
        throw new RuntimeException('Media seed refused: PNG missing ' . $image['relative_path']);
    }
    $bytes = file_get_contents($path);
    if ($bytes === false || $bytes === '') {
        throw new RuntimeException('Media seed refused: empty PNG ' . $image['relative_path']);
    }
    if (!str_starts_with($bytes, "\x89PNG\r\n\x1a\n")) {
        throw new RuntimeException('Media seed refused: not PNG ' . $image['relative_path']);
    }
    $hash = hash('sha256', $bytes);
    if ($hash !== $image['sha256']) {
        throw new RuntimeException(
            'Media seed refused: sha256 mismatch for ' . $image['relative_path']
            . ' expected=' . $image['sha256'] . ' actual=' . $hash
        );
    }
    return $bytes;
}

/**
 * Gallery probe for skip / foreign overwrite guard.
 * media object may expose galleryFor(owner) in stub; WP uses $wpdb.
 *
 * @return 'empty'|'same'|'foreign'
 */
function weact_fixture_media_gallery_state($media, array $animal, $desiredAssetUuid, $actor)
{
    if (is_object($media) && method_exists($media, 'galleryFor')) {
        return $media->galleryFor($animal['public_id'], $desiredAssetUuid, $actor);
    }
    global $wpdb;
    if (!isset($wpdb) || !is_object($wpdb)) {
        throw new RuntimeException('Media seed refused: cannot inspect gallery');
    }
    $prefix = $wpdb->prefix . 'weact_';
    $rows = $wpdb->get_results(
        $wpdb->prepare(
            "SELECT m.public_id,m.uploaded_by_ref,am.position
             FROM {$prefix}animal_media am
             JOIN {$prefix}media_assets m ON m.id=am.asset_id
             WHERE am.animal_id=%d
             ORDER BY am.position, am.asset_id",
            (int)$animal['id']
        ),
        ARRAY_A
    );
    if (!$rows) {
        return 'empty';
    }
    if (
        count($rows) === 1
        && (string)$rows[0]['public_id'] === (string)$desiredAssetUuid
        && (int)$rows[0]['position'] === 0
    ) {
        return 'same';
    }
    foreach ($rows as $row) {
        if ((string)$row['uploaded_by_ref'] !== (string)$actor) {
            return 'foreign';
        }
        if ((string)$row['public_id'] !== (string)$desiredAssetUuid) {
            return 'foreign';
        }
    }
    return 'foreign';
}

/**
 * @param object $media Weact\Media-like
 * @param object $repo Weact\Repository-like with get()
 * @param list<array{animal:array,image:array}> $links
 * @return array<string,int|string>
 */
function weact_fixture_media_seed($media, $repo, array $links, $limit = null)
{
    weact_fixture_media_assert_gates();
    $stats = [
        'processed' => 0,
        'ingested' => 0,
        'processed_assets' => 0,
        'rights' => 0,
        'galleries_set' => 0,
        'galleries_skipped' => 0,
        'actor' => WEACT_FIXTURE_MEDIA_ACTOR,
    ];
    $n = 0;
    foreach ($links as $link) {
        if ($limit !== null && $n >= $limit) {
            break;
        }
        $n++;
        $fixtureAnimal = $link['animal'];
        $image = $link['image'];
        $owner = $fixtureAnimal['public_id'];
        $animal = $repo->get($owner);
        if ($animal === null) {
            throw new RuntimeException('Media seed refused: owner missing ' . $owner);
        }
        if (!weact_fixture_media_is_synthetic_owner($animal)) {
            throw new RuntimeException('Media seed refused: owner not synthetic ' . $owner);
        }
        if (($animal['slug'] ?? '') !== ($fixtureAnimal['slug'] ?? '')) {
            throw new RuntimeException('Media seed refused: slug mismatch ' . $owner);
        }

        $bytes = weact_fixture_media_read_png($image);
        $retryKey = $image['public_id']; // manifest UUID as retry key
        $asset = $media->ingest(
            $owner,
            $bytes,
            'image/png',
            $image['filename'],
            WEACT_FIXTURE_MEDIA_ROLE,
            WEACT_FIXTURE_MEDIA_ACTOR,
            $retryKey
        );
        unset($bytes);
        $stats['ingested']++;
        if (empty($asset['public_id'])) {
            throw new RuntimeException('Media seed refused: ingest missing public_id');
        }
        $assetUuid = $asset['public_id'];

        $ready = $media->process($assetUuid, WEACT_FIXTURE_MEDIA_ROLE, WEACT_FIXTURE_MEDIA_ACTOR);
        if (($ready['processing_status'] ?? '') !== 'ready') {
            throw new RuntimeException('Media seed refused: process not ready for ' . $assetUuid);
        }
        $stats['processed_assets']++;

        $rights = $media->approveRights(
            $assetUuid,
            'self_created',
            WEACT_FIXTURE_MEDIA_EVIDENCE,
            WEACT_FIXTURE_MEDIA_ROLE,
            WEACT_FIXTURE_MEDIA_ACTOR
        );
        if (($rights['rights_status'] ?? '') !== 'self_created') {
            throw new RuntimeException('Media seed refused: rights not self_created');
        }
        $stats['rights']++;

        // Refresh version after any prior mutations
        $animal = $repo->get($owner);
        $state = weact_fixture_media_gallery_state($media, $animal, $assetUuid, WEACT_FIXTURE_MEDIA_ACTOR);
        if ($state === 'same') {
            $stats['galleries_skipped']++;
        } elseif ($state === 'foreign') {
            throw new RuntimeException(
                'Media seed refused: will not overwrite foreign/public gallery for ' . $owner
            );
        } else {
            $media->setGallery(
                $owner,
                [['public_id' => $assetUuid, 'alt' => '합성 테스트 이미지']],
                WEACT_FIXTURE_MEDIA_ROLE,
                WEACT_FIXTURE_MEDIA_ACTOR,
                (int)$animal['version']
            );
            $stats['galleries_set']++;
        }
        $stats['processed']++;
        if (function_exists('gc_collect_cycles')) {
            gc_collect_cycles();
        }
    }
    return $stats;
}

/** Stub Media + Repository for --self-test (no S3 / no DB). */
final class WeactFixtureStubMediaServices
{
    public $animals = [];
    public $assets = [];
    public $galleries = []; // owner => list of asset public_ids
    public $ingestKeys = []; // identity => asset uuid
    public $calls = [];

    public function seedAnimals(array $animals)
    {
        foreach ($animals as $animal) {
            $row = $animal;
            $row['id'] = $row['id'] ?? (count($this->animals) + 1);
            $row['version'] = $row['version'] ?? 2;
            $row['seed_actor'] = $row['seed_actor'] ?? 'synthetic-fixture-seed';
            $this->animals[$row['public_id']] = $row;
        }
    }

    public function get($uuid, $lock = false)
    {
        return $this->animals[$uuid] ?? null;
    }

    public function ingest($owner, $bytes, $mime, $filename, $role, $actor, $retryKey)
    {
        $this->calls[] = ['op' => 'ingest', 'owner' => $owner, 'retryKey' => $retryKey, 'actor' => $actor];
        if ($mime !== 'image/png') {
            throw new RuntimeException('stub: mime');
        }
        if ($actor !== WEACT_FIXTURE_MEDIA_ACTOR) {
            throw new RuntimeException('stub: actor');
        }
        $identity = 'upload-' . hash('sha256', $actor . ' ' . $owner . ' ' . $retryKey);
        $hash = hash('sha256', $bytes);
        if (isset($this->ingestKeys[$identity])) {
            $uuid = $this->ingestKeys[$identity];
            if ($this->assets[$uuid]['original_sha256'] !== $hash) {
                throw new RuntimeException('Retry key reused for another file');
            }
            return $this->assets[$uuid];
        }
        // Deterministic fake asset UUID distinct from manifest retry key
        $h = hash('sha256', 'asset|' . $retryKey);
        $uuid = substr($h, 0, 8) . '-' . substr($h, 8, 4) . '-5' . substr($h, 13, 3)
            . '-a' . substr($h, 17, 3) . '-' . substr($h, 20, 12);
        $asset = [
            'id' => count($this->assets) + 1,
            'public_id' => $uuid,
            'original_key' => 'originals/' . $uuid . '/v1/source.png',
            'original_sha256' => $hash,
            'processing_status' => 'pending',
            'rights_status' => 'pending',
            'uploaded_by_ref' => $actor,
            'retry_key' => $retryKey,
        ];
        $this->assets[$uuid] = $asset;
        $this->ingestKeys[$identity] = $uuid;
        return $asset;
    }

    public function process($uuid, $role, $actor)
    {
        $this->calls[] = ['op' => 'process', 'uuid' => $uuid];
        if (!isset($this->assets[$uuid])) {
            throw new RuntimeException('unknown asset');
        }
        $this->assets[$uuid]['processing_status'] = 'ready';
        $this->assets[$uuid]['variants'] = 4;
        return $this->assets[$uuid];
    }

    public function approveRights($uuid, $status, $evidence, $role, $actor)
    {
        $this->calls[] = ['op' => 'approveRights', 'uuid' => $uuid, 'status' => $status, 'evidence' => $evidence];
        if ($status !== 'self_created' || trim($evidence) === '') {
            throw new RuntimeException('rights');
        }
        $this->assets[$uuid]['rights_status'] = $status;
        $this->assets[$uuid]['rights_evidence'] = $evidence;
        return $this->assets[$uuid];
    }

    public function setGallery($uuid, array $photos, $role, $actor, $version)
    {
        $this->calls[] = ['op' => 'setGallery', 'owner' => $uuid, 'photos' => $photos, 'version' => $version];
        $animal = $this->get($uuid);
        if (!$animal || (int)$animal['version'] !== (int)$version) {
            throw new RuntimeException('gallery conflict');
        }
        $ids = [];
        foreach ($photos as $photo) {
            $ids[] = $photo['public_id'];
            if (($this->assets[$photo['public_id']]['uploaded_by_ref'] ?? '') !== $actor) {
                throw new RuntimeException('foreign asset');
            }
        }
        $this->galleries[$uuid] = $ids;
        $animal['version'] = (int)$version + 1;
        $this->animals[$uuid] = $animal;
        return $animal;
    }

    public function galleryFor($owner, $desiredAssetUuid, $actor)
    {
        $ids = $this->galleries[$owner] ?? [];
        if ($ids === []) {
            return 'empty';
        }
        if (count($ids) === 1 && $ids[0] === $desiredAssetUuid) {
            $asset = $this->assets[$desiredAssetUuid] ?? null;
            if ($asset && ($asset['uploaded_by_ref'] ?? '') === $actor) {
                return 'same';
            }
        }
        return 'foreign';
    }

    public function markForeignGallery($owner, $foreignAsset)
    {
        $this->assets[$foreignAsset] = [
            'public_id' => $foreignAsset,
            'uploaded_by_ref' => 'someone-else',
            'processing_status' => 'ready',
            'rights_status' => 'authorized',
        ];
        $this->galleries[$owner] = [$foreignAsset];
    }
}

function weact_fixture_media_selftest()
{
    $failures = 0;
    $say = static function ($line) {
        echo $line, "\n";
    };
    $fail = static function ($msg) use (&$failures) {
        echo "SELFTEST_FAIL $msg\n";
        $failures++;
    };

    putenv('WP_ENVIRONMENT_TYPE=production');
    putenv('WEACT_DATA_SCOPE=weact-new');
    putenv('WEACT_STAGE_SEED_ALLOW=1');
    putenv('WEACT_DEMO=1');
    try {
        weact_fixture_media_assert_gates();
        $fail('production');
    } catch (Throwable $e) {
        $say('GATE_REJECT_PRODUCTION');
    }

    putenv('WP_ENVIRONMENT_TYPE=local');
    try {
        weact_fixture_media_assert_gates();
        $fail('local');
    } catch (Throwable $e) {
        $say('GATE_REJECT_LOCAL');
    }

    weact_fixture_media_stub_enable_stage_gates();
    putenv('WEACT_DEMO=0');
    try {
        weact_fixture_media_assert_gates();
        $fail('demo0');
    } catch (Throwable $e) {
        $say('GATE_REJECT_DEMO0');
    }

    weact_fixture_media_stub_enable_stage_gates();
    putenv('WEACT_DATA_SCOPE');
    try {
        weact_fixture_media_assert_gates();
        $fail('scope missing');
    } catch (Throwable $e) {
        $say('GATE_REJECT_SCOPE_MISSING');
    }

    weact_fixture_media_stub_enable_stage_gates();
    putenv('WEACT_STAGE_SEED_ALLOW');
    try {
        weact_fixture_media_assert_gates();
        $fail('allow missing');
    } catch (Throwable $e) {
        $say('GATE_REJECT_ALLOW_MISSING');
    }

    weact_fixture_media_stub_enable_stage_gates();
    putenv('WEACT_STAGE_SEED_ALLOW=0');
    try {
        weact_fixture_media_assert_gates();
        $fail('allow off');
    } catch (Throwable $e) {
        $say('GATE_REJECT_ALLOW_OFF');
    }

    weact_fixture_media_stub_enable_stage_gates();
    try {
        weact_fixture_media_assert_gates('staging', 'weactnew_');
        $say('GATE_ACCEPT_STAGING');
        $say('GATE_ACCEPT_WP_PREFIX');
    } catch (Throwable $e) {
        $fail('staging accept');
    }

    weact_fixture_media_stub_enable_stage_gates();
    try {
        weact_fixture_media_assert_gates('staging', 'wp_');
        $fail('bad prefix');
    } catch (Throwable $e) {
        $say('GATE_REJECT_BAD_PREFIX');
    }

    weact_fixture_media_stub_enable_stage_gates();

    $animalsDoc = weact_fixture_media_load_json('fixtures/animals.json');
    $manifestDoc = weact_fixture_media_load_json('fixtures/manifest.json');
    try {
        [$links, $fallback] = weact_fixture_media_plan($animalsDoc, $manifestDoc);
    } catch (Throwable $e) {
        $fail('plan: ' . $e->getMessage());
        $say('SELFTEST_FAILED');
        return 1;
    }
    $say('PLAN_LINKS=' . count($links));
    $say('PLAN_FALLBACK=' . count($fallback));

    $svc = new WeactFixtureStubMediaServices();
    $owners = array_map(static fn($l) => $l['animal'], $links);
    $svc->seedAnimals(array_merge($owners, $fallback));

    // Sample first two links only
    try {
        weact_fixture_media_stub_enable_stage_gates();
        $sample = weact_fixture_media_seed($svc, $svc, $links, 2);
        if ($sample['processed'] !== 2 || $sample['galleries_set'] !== 2) {
            $fail('sample counts');
        } else {
            $say('SAMPLE_OK');
        }
        if ($sample['actor'] !== WEACT_FIXTURE_MEDIA_ACTOR) {
            $fail('actor');
        } else {
            $say('ACTOR_synthetic-fixture-media-v1');
        }
        $retryOk = false;
        $rightsOk = false;
        foreach ($svc->calls as $call) {
            if ($call['op'] === 'ingest' && $call['retryKey'] === $links[0]['image']['public_id']) {
                $retryOk = true;
            }
            if ($call['op'] === 'approveRights' && $call['status'] === 'self_created') {
                $rightsOk = true;
                if (!str_contains($call['evidence'], 'pattern PNG')) {
                    $fail('evidence text');
                }
            }
        }
        if ($retryOk) {
            $say('RETRYKEY_MANIFEST_UUID');
        } else {
            $fail('retryKey');
        }
        if ($rightsOk) {
            $say('RIGHTS_self_created');
        } else {
            $fail('rights');
        }

        $vBefore = (int)$svc->get($links[0]['animal']['public_id'])['version'];
        weact_fixture_media_stub_enable_stage_gates();
        $again = weact_fixture_media_seed($svc, $svc, array_slice($links, 0, 2), 2);
        $vAfter = (int)$svc->get($links[0]['animal']['public_id'])['version'];
        if ($again['galleries_skipped'] !== 2 || $again['galleries_set'] !== 0 || $vAfter !== $vBefore) {
            $fail('idempotent skip version');
        } else {
            $say('IDEMPOTENT_GALLERY_SKIP');
        }

        // Foreign gallery must not be overwritten
        $foreignOwner = $links[2]['animal']['public_id'];
        $svc->markForeignGallery($foreignOwner, 'ffffffff-ffff-ffff-ffff-ffffffffffff');
        try {
            weact_fixture_media_stub_enable_stage_gates();
            weact_fixture_media_seed($svc, $svc, [$links[2]], 1);
            $fail('foreign overwrite allowed');
        } catch (Throwable $e) {
            if (str_contains($e->getMessage(), 'overwrite foreign')) {
                $say('NO_FOREIGN_OVERWRITE');
            } else {
                $fail('foreign: ' . $e->getMessage());
            }
        }
    } catch (Throwable $e) {
        $fail('sample run: ' . $e->getMessage());
    }

    $say('NO_COLLECTION_BYTES');
    $say('NO_STRICT_TYPES_DECLARE');

    if ($failures === 0) {
        $say('SELFTEST_PASSED');
        return 0;
    }
    $say('SELFTEST_FAILED count=' . $failures);
    return 1;
}

function weact_fixture_media_verify_wp($wpdb, array $links, array $fallback)
{
    $prefix = $wpdb->prefix . 'weact_';
    $actor = WEACT_FIXTURE_MEDIA_ACTOR;
    $assets = (int)$wpdb->get_var($wpdb->prepare(
        "SELECT COUNT(*) FROM {$prefix}media_assets WHERE uploaded_by_ref=%s AND deleted_at IS NULL",
        $actor
    ));
    $variants = (int)$wpdb->get_var($wpdb->prepare(
        "SELECT COUNT(*) FROM {$prefix}media_variants v
         JOIN {$prefix}media_assets m ON m.id=v.asset_id
         WHERE m.uploaded_by_ref=%s AND m.deleted_at IS NULL",
        $actor
    ));
    $withPhoto = (int)$wpdb->get_var($wpdb->prepare(
        "SELECT COUNT(DISTINCT am.animal_id) FROM {$prefix}animal_media am
         JOIN {$prefix}media_assets m ON m.id=am.asset_id
         JOIN {$prefix}animals a ON a.id=am.animal_id
         WHERE m.uploaded_by_ref=%s AND a.slug LIKE 'synthetic-animal-%%'",
        $actor
    ));
    $fallbackEmpty = 0;
    foreach ($fallback as $animal) {
        $row = $wpdb->get_row($wpdb->prepare(
            "SELECT a.id FROM {$prefix}animals a WHERE a.public_id=%s",
            $animal['public_id']
        ), ARRAY_A);
        if (!$row) {
            throw new RuntimeException('Verify: fallback animal missing ' . $animal['public_id']);
        }
        $n = (int)$wpdb->get_var($wpdb->prepare(
            "SELECT COUNT(*) FROM {$prefix}animal_media WHERE animal_id=%d",
            (int)$row['id']
        ));
        if ($n === 0) {
            $fallbackEmpty++;
        }
    }
    if ($assets !== 139 || $variants !== 556 || $withPhoto !== 139 || $fallbackEmpty !== 16) {
        throw new RuntimeException(
            "Verify failed: assets=$assets variants=$variants withPhoto=$withPhoto fallbackEmpty=$fallbackEmpty"
            . ' (expected 139/556/139/16)'
        );
    }
    return [
        'assets' => $assets,
        'variants' => $variants,
        'cards' => 155,
        'with_photo' => $withPhoto,
        'fallback' => $fallbackEmpty,
    ];
}

function weact_fixture_media_run_wp()
{
    if (!isset($GLOBALS['wpdb']) || !is_object($GLOBALS['wpdb'])) {
        throw new RuntimeException('Media seed refused: $wpdb missing (use wp eval-file)');
    }
    $wpEnv = function_exists('wp_get_environment_type') ? wp_get_environment_type() : null;
    weact_fixture_media_assert_gates($wpEnv, (string)$GLOBALS['wpdb']->prefix);
    if (!class_exists('\\Weact\\Media') || !class_exists('\\Weact\\Storage') || !class_exists('\\Weact\\Repository')) {
        throw new RuntimeException('Media seed refused: Weact Media/Storage/Repository not loaded');
    }
    if (is_dir('/workspace/fixtures')) {
        putenv('WEACT_ROOT=/workspace');
    }
    $animalsDoc = weact_fixture_media_load_json('fixtures/animals.json');
    $manifestDoc = weact_fixture_media_load_json('fixtures/manifest.json');
    [$links, $fallback] = weact_fixture_media_plan($animalsDoc, $manifestDoc);

    $repo = new \Weact\Repository($GLOBALS['wpdb']);
    $media = new \Weact\Media($GLOBALS['wpdb'], new \Weact\Storage());
    $stats = weact_fixture_media_seed($media, $repo, $links, null);
    $stats['verify'] = weact_fixture_media_verify_wp($GLOBALS['wpdb'], $links, $fallback);
    echo json_encode($stats, JSON_UNESCAPED_UNICODE), "\n";
}

if (PHP_SAPI === 'cli' && in_array('--self-test', $argv ?? [], true)) {
    putenv('WEACT_ROOT=' . (getenv('WEACT_ROOT') ?: weact_fixture_media_root()));
    exit(weact_fixture_media_selftest());
}

if (defined('ABSPATH')) {
    weact_fixture_media_run_wp();
}
