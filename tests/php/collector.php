<?php
// WK158999-16 collector dry-run — wp eval-file inside wpcli.
// Evaluates orphanPlan + scoped inventory; never deletes anything.
// Synthetic rows/objects under this run's uuid only, cleaned in finally.
global $wpdb;
$run = getenv('WEACT_TEST_RUN_ID');
if (wp_get_environment_type() !== 'staging'
    || getenv('WEACT_STAGE_TEST_ALLOW') !== '1'
    || $wpdb->prefix !== 'weactnew_'
    || !preg_match('/^[0-9a-f-]{36}$/D', $run ?: '')) {
    throw new RuntimeException('Explicit WEACT stage scope required');
}
global $assertions;
$assertions = 0;
function weact_assert($actual, $expected, $message) {
    global $assertions;
    $assertions++;
    if ($actual !== $expected) {
        throw new RuntimeException($message . ': ' . json_encode([$actual, $expected], JSON_UNESCAPED_UNICODE));
    }
}
foreach (['Storage', 'ImageProcessor', 'Media', 'Maintenance', 'Collector', 'Animal'] as $class) {
    if (!class_exists('Weact\\' . $class)) {
        require_once WP_CONTENT_DIR . '/plugins/weact-core/src/' . $class . '.php';
    }
}
$tag = 'col-' . substr(str_replace('-', '', $run), 0, 12);

// ---- evaluate() pure unit --------------------------------------------------
$now = new DateTimeImmutable('2025-06-10T00:00:00Z');
$old = '2025-05-01T00:00:00.000Z';       // >7d ago
$recent = '2025-06-09T00:00:00.000Z';  // inside grace
$plan = [
    'dry_run' => true, 'grace_days' => 7,
    'derivatives' => [['asset' => 'a1', 'key' => 'derivatives/old.webp'],
                      ['asset' => 'a2', 'key' => 'derivatives/fresh.webp'],
                      ['asset' => 'a3', 'key' => 'derivatives/gone.webp']],
    'staging' => [['upload' => 'u1', 'key' => 'staging/old.bin']],
];
$registered = [
    'derivatives' => ['derivatives/old.webp' => true,
                      'derivatives/fresh.webp' => true,
                      'derivatives/gone.webp' => true],
    'originals' => ['originals/live.bin' => true],
    'staging' => ['staging/old.bin' => true],
];
$inventory = [
    'derivatives' => ['derivatives/old.webp' => $old,
                      'derivatives/fresh.webp' => $recent,
                      'derivatives/unknown.webp' => $old],
    'originals' => ['originals/live.bin' => $old,
                    'originals/mystery.bin' => $old],
    'staging' => ['staging/old.bin' => $old],
];
$report = Weact\Collector::evaluate($plan, $registered, $inventory, $now);
weact_assert($report['dry_run'], true, 'evaluate is always dry-run');
weact_assert(array_column($report['candidates'], 'key'),
    ['derivatives/old.webp', 'staging/old.bin'],
    'candidates = present + past grace');
weact_assert(array_column($report['skipped_recent'], 'key'),
    ['derivatives/fresh.webp'], 'inside grace skipped');
weact_assert(array_column($report['missing'], 'key'),
    ['derivatives/gone.webp'], 'absent key reported missing');
$unknown = [];
foreach ($report['unknowns'] as $kind => $keys) {
    foreach ($keys as $k) { $unknown[] = $k; }
}
sort($unknown);
weact_assert($unknown, ['derivatives/unknown.webp', 'originals/mystery.bin'],
    'unregistered inventory objects retained as unknowns');
weact_assert(in_array('originals/live.bin', $unknown), false,
    'registered original never reported unknown');

// ---- stage path: real orphanPlan + real inventory ---------------------------
$storage = new Weact\Storage();
$maintenance = new Weact\Maintenance($wpdb, new Weact\Media($wpdb, $storage));
$prefix = $wpdb->prefix . 'weact_';
$sha = str_repeat('a', 64);
$objects = [];
$variantKey = 'derivatives/' . $tag . '-planned.webp';
$unknownKey = 'derivatives/' . $tag . '-unknown.webp';
try {
    // Registered, backdated asset+variant -> orphanPlan includes the key.
    $assetUuid=wp_generate_uuid4();
    $wpdb->insert($prefix . 'media_assets', [
        'public_id' => $assetUuid,
        'original_key' => 'originals/' . $tag . '-src.png',
        'original_sha256' => $sha, 'mime_type' => 'image/png',
        'byte_size' => 3, 'width_px' => 32, 'height_px' => 32,
        'processing_status' => 'ready', 'rights_status' => 'self_created',
        'uploaded_by_ref' => 'test:' . $tag, 'created_at' => '2000-01-01 00:00:00']);
    $assetId = $wpdb->insert_id;
    weact_assert($assetId > 0, true, 'asset insert');
    $wpdb->insert($prefix . 'media_variants', [
        'asset_id' => $assetId, 'variant' => 'card_320', 'version' => 1,
        'object_key' => $variantKey, 'mime_type' => 'image/webp',
        'byte_size' => 1, 'width_px' => 32, 'height_px' => 32,
        'sha256' => $sha, 'created_at' => '2000-01-01 00:00:00']);
    weact_assert($wpdb->insert_id > 0, true, 'variant insert');

    // Object exists but is fresh -> grace guard must skip it.
    $storage->put('derivatives', $variantKey, 'x', 'application/octet-stream');
    $objects[] = $variantKey;
    // Unregistered object -> must surface as unknown, never candidate.
    $storage->put('derivatives', $unknownKey, 'x', 'application/octet-stream');
    $objects[] = $unknownKey;

    $collector = new Weact\Collector($wpdb, $storage, $maintenance);
    $live = $collector->report(100);
    weact_assert($live['dry_run'], true, 'stage report is dry-run');
    weact_assert(in_array($variantKey,
        array_column($live['skipped_recent'], 'key')), true,
        'fresh object inside grace skipped even when planned');
    weact_assert(in_array($variantKey,
        array_column($live['candidates'], 'key')), false,
        'fresh object never a candidate');
    weact_assert(in_array($unknownKey,
        $live['unknowns']['derivatives'] ?? []), true,
        'unregistered object reported as unknown');
    weact_assert(in_array($unknownKey,
        array_column($live['candidates'], 'key')), false,
        'unknown object never a candidate');
    weact_assert(array_key_exists('originals', $live['unknowns']), true,
        'originals kind inventoried read-only');
    weact_assert($live['partial'], false,
        'stage scan complete (no pagination bound hit)');
    weact_assert(method_exists('Weact\Collector', 'apply'), false,
        'Collector has no physical apply path');
} finally {
    foreach ($objects as $key) {
        $storage->delete('derivatives', $key);
    }
    if (isset($assetId) && $assetId>0) {
        $own=$wpdb->get_row($wpdb->prepare("SELECT public_id,uploaded_by_ref,original_key FROM {$prefix}media_assets WHERE id=%d",$assetId),ARRAY_A);
        if($wpdb->last_error || !$own || $own['public_id']!==$assetUuid || $own['uploaded_by_ref']!=='test:'.$tag || $own['original_key']!=='originals/'.$tag.'-src.png')throw new RuntimeException('Collector test cleanup ownership failed');
        foreach(['animal_media','content_media','upload_sessions']as$table){
            $refs=$wpdb->get_var($wpdb->prepare("SELECT COUNT(*) FROM {$prefix}{$table} WHERE asset_id=%d",$assetId));
            if($wpdb->last_error || (int)$refs>0)throw new RuntimeException('Collector test shared asset protected');
        }
        foreach(['media_variants','media_jobs']as$table)if($wpdb->delete($prefix.$table,['asset_id'=>$assetId])===false)throw new RuntimeException('Collector test cleanup failed');
        if($wpdb->delete($prefix.'media_assets',['id'=>$assetId,'public_id'=>$assetUuid,'uploaded_by_ref'=>'test:'.$tag])===false)throw new RuntimeException('Collector test cleanup failed');
        if((int)$wpdb->get_var($wpdb->prepare("SELECT COUNT(*) FROM {$prefix}media_assets WHERE public_id=%s",$assetUuid))!==0 || $wpdb->last_error)throw new RuntimeException('Collector test cleanup residue');
    }
}
echo "$assertions collector assertions passed\n";
