<?php
declare(strict_types=1);

require_once __DIR__ . '/../../wp-content/plugins/weact-core/src/HtmlCache.php';

use Weact\HtmlCache;

$assertions = 0;
function verify(bool $condition, string $message): void {
    global $assertions;
    $assertions++;
    if (!$condition) {
        throw new RuntimeException("Assertion failed: {$message}");
    }
}

// -----------------------------------------------------------------------------
// 1. Eligibility Contract Tests
// -----------------------------------------------------------------------------

// 1.1 HTTP Method Contract: Only GET is eligible
verify(HtmlCache::eligible(['REQUEST_METHOD' => 'GET'], [], false, 200), 'GET is eligible');
verify(!HtmlCache::eligible(['REQUEST_METHOD' => 'POST'], [], false, 200), 'POST is not eligible');
verify(!HtmlCache::eligible(['REQUEST_METHOD' => 'PUT'], [], false, 200), 'PUT is not eligible');
verify(!HtmlCache::eligible(['REQUEST_METHOD' => 'DELETE'], [], false, 200), 'DELETE is not eligible');
verify(!HtmlCache::eligible(['REQUEST_METHOD' => 'HEAD'], [], false, 200), 'HEAD is not eligible');
verify(!HtmlCache::eligible(['REQUEST_METHOD' => 'OPTIONS'], [], false, 200), 'OPTIONS is not eligible');
verify(!HtmlCache::eligible([], [], false, 200), 'Missing REQUEST_METHOD is not eligible');

// 1.2 HTTP Status Contract: Only 200 is eligible
verify(!HtmlCache::eligible(['REQUEST_METHOD' => 'GET'], [], false, 201), '201 is not eligible');
verify(!HtmlCache::eligible(['REQUEST_METHOD' => 'GET'], [], false, 301), '301 is not eligible');
verify(!HtmlCache::eligible(['REQUEST_METHOD' => 'GET'], [], false, 302), '302 is not eligible');
verify(!HtmlCache::eligible(['REQUEST_METHOD' => 'GET'], [], false, 400), '400 is not eligible');
verify(!HtmlCache::eligible(['REQUEST_METHOD' => 'GET'], [], false, 403), '403 is not eligible');
verify(!HtmlCache::eligible(['REQUEST_METHOD' => 'GET'], [], false, 404), '404 is not eligible');
verify(!HtmlCache::eligible(['REQUEST_METHOD' => 'GET'], [], false, 500), '500 is not eligible');
verify(!HtmlCache::eligible(['REQUEST_METHOD' => 'GET'], [], false, 503), '503 is not eligible');

// 1.3 Authentication & Credentials: Any credentials bypass cache
verify(!HtmlCache::eligible(['REQUEST_METHOD' => 'GET'], [], true, 200), 'Authenticated user bypasses cache');
verify(!HtmlCache::eligible(['REQUEST_METHOD' => 'GET', 'HTTP_COOKIE' => 'PHPSESSID=abc123'], [], false, 200), 'Cookie bypasses cache');
verify(!HtmlCache::eligible(['REQUEST_METHOD' => 'GET', 'HTTP_COOKIE' => 'wordpress_logged_in=1'], [], false, 200), 'WP cookie bypasses cache');
verify(!HtmlCache::eligible(['REQUEST_METHOD' => 'GET', 'HTTP_COOKIE' => 'unrelated=1'], [], false, 200), 'Unrelated cookie bypasses cache');
verify(HtmlCache::eligible(['REQUEST_METHOD' => 'GET', 'HTTP_COOKIE' => ''], [], false, 200), 'Empty cookie string allows cache');
verify(!HtmlCache::eligible(['REQUEST_METHOD' => 'GET', 'HTTP_AUTHORIZATION' => 'Bearer token'], [], false, 200), 'Authorization header bypasses cache');
verify(!HtmlCache::eligible(['REQUEST_METHOD' => 'GET', 'REDIRECT_HTTP_AUTHORIZATION' => 'Bearer token'], [], false, 200), 'Redirect auth header bypasses cache');
verify(!HtmlCache::eligible(['REQUEST_METHOD' => 'GET', 'PHP_AUTH_USER' => 'admin'], [], false, 200), 'Basic auth user bypasses cache');
verify(!HtmlCache::eligible(['REQUEST_METHOD' => 'GET', 'PHP_AUTH_PW' => 'secret'], [], false, 200), 'Basic auth password bypasses cache');

// 1.4 Query Whitelist & Scalar Contract:
// Allowed keys: view, animal, content, tab, q, species, sex, min_age, max_age, min_weight, max_weight, page, per_page, lang
$validAllQuery = [
    'view' => 'adopt',
    'animal' => '00000000-0000-4000-8000-000000000001',
    'content' => 'story-1',
    'tab' => 'available',
    'q' => 'dog search',
    'species' => 'dog',
    'sex' => 'female',
    'min_age' => '1',
    'max_age' => '5',
    'min_weight' => '3.5',
    'max_weight' => '12.0',
    'page' => '2',
    'per_page' => '15',
    'lang' => 'ko'
];
verify(HtmlCache::eligible(['REQUEST_METHOD' => 'GET'], $validAllQuery, false, 200), 'All allowed query keys with valid values are eligible');

// Allowed views
foreach (['home', 'adopt', 'about', 'stories', 'volunteer', 'donate', 'donation'] as $view) {
    verify(HtmlCache::eligible(['REQUEST_METHOD' => 'GET'], ['view' => $view], false, 200), "Valid view '$view' is eligible");
}
verify(!HtmlCache::eligible(['REQUEST_METHOD' => 'GET'], ['view' => 'admin'], false, 200), 'Disallowed view is rejected');
verify(!HtmlCache::eligible(['REQUEST_METHOD' => 'GET'], ['view' => 'dashboard'], false, 200), 'Disallowed view is rejected');

// Allowed lang
verify(HtmlCache::eligible(['REQUEST_METHOD' => 'GET'], ['lang' => 'ko'], false, 200), "Lang ko is eligible");
verify(HtmlCache::eligible(['REQUEST_METHOD' => 'GET'], ['lang' => 'en'], false, 200), "Lang en is eligible");
verify(!HtmlCache::eligible(['REQUEST_METHOD' => 'GET'], ['lang' => 'ja'], false, 200), 'Disallowed lang ja is rejected');
verify(!HtmlCache::eligible(['REQUEST_METHOD' => 'GET'], ['lang' => 'fr'], false, 200), 'Disallowed lang fr is rejected');

// Unknown / bypass query parameters
verify(!HtmlCache::eligible(['REQUEST_METHOD' => 'GET'], ['preview' => 'true'], false, 200), 'preview query bypasses cache');
verify(!HtmlCache::eligible(['REQUEST_METHOD' => 'GET'], ['nonce' => 'abc'], false, 200), 'nonce query bypasses cache');
verify(!HtmlCache::eligible(['REQUEST_METHOD' => 'GET'], ['wp_nonce' => 'abc'], false, 200), 'wp_nonce query bypasses cache');
verify(!HtmlCache::eligible(['REQUEST_METHOD' => 'GET'], ['debug' => '1'], false, 200), 'debug query bypasses cache');
verify(!HtmlCache::eligible(['REQUEST_METHOD' => 'GET'], ['unknown_param' => 'val'], false, 200), 'unknown query bypasses cache');

// Non-scalar / array values bypass
verify(!HtmlCache::eligible(['REQUEST_METHOD' => 'GET'], ['tab' => ['a', 'b']], false, 200), 'Array query value bypasses cache');
verify(!HtmlCache::eligible(['REQUEST_METHOD' => 'GET'], ['animal' => ['id' => '1']], false, 200), 'Nested array value bypasses cache');

// Length limit: max 480 bytes scalar string
$exact480 = str_repeat('a', 480);
$tooLong481 = str_repeat('a', 481);
verify(HtmlCache::eligible(['REQUEST_METHOD' => 'GET'], ['q' => $exact480], false, 200), '480 bytes query string is eligible');
verify(!HtmlCache::eligible(['REQUEST_METHOD' => 'GET'], ['q' => $tooLong481], false, 200), '481 bytes query string is rejected');

// Control characters in query values
verify(!HtmlCache::eligible(['REQUEST_METHOD' => 'GET'], ['q' => "test\x00null"], false, 200), 'Null byte in query is rejected');
verify(!HtmlCache::eligible(['REQUEST_METHOD' => 'GET'], ['q' => "test\nnewline"], false, 200), 'Newline in query is rejected');
verify(!HtmlCache::eligible(['REQUEST_METHOD' => 'GET'], ['q' => "test\x1fctrl"], false, 200), 'Control char in query is rejected');

// -----------------------------------------------------------------------------
// 2. Key Generation & Normalization Contract Tests
// -----------------------------------------------------------------------------

$q1 = ['page' => '2', 'tab' => 'available'];
$q2 = ['tab' => 'available', 'page' => '2'];
$cfg1 = ['can_apply' => true, 'view' => 'adopt'];
$cfg2 = ['view' => 'adopt', 'can_apply' => true];

$key1 = HtmlCache::key($q1, $cfg1, 'v1');
$key2 = HtmlCache::key($q2, $cfg2, 'v1');

verify((bool)preg_match('/^[a-f0-9]{64}$/D', $key1), 'Key is SHA-256 64-hex string');
verify($key1 === $key2, 'Key normalizes query and config key order');

// Nested config key order normalization
$cfgNested1 = ['outer' => ['b' => '2', 'a' => '1']];
$cfgNested2 = ['outer' => ['a' => '1', 'b' => '2']];
verify(HtmlCache::key($q1, $cfgNested1, 'v1') === HtmlCache::key($q1, $cfgNested2, 'v1'), 'Recursive key normalization for nested arrays');

// Dimension isolation
verify(HtmlCache::key(['page' => '1'], $cfg1, 'v1') !== HtmlCache::key(['page' => '2'], $cfg1, 'v1'), 'Page change changes key');
verify(HtmlCache::key(['lang' => 'ko'], $cfg1, 'v1') !== HtmlCache::key(['lang' => 'en'], $cfg1, 'v1'), 'Lang change changes key');
verify(HtmlCache::key(['species' => 'dog'], $cfg1, 'v1') !== HtmlCache::key(['species' => 'cat'], $cfg1, 'v1'), 'Filter change changes key');
verify(HtmlCache::key($q1, ['can_apply' => true], 'v1') !== HtmlCache::key($q1, ['can_apply' => false], 'v1'), 'Projection change changes key');
verify(HtmlCache::key($q1, $cfg1, 'v1') !== HtmlCache::key($q1, $cfg1, 'v2'), 'Template version change changes key');

// -----------------------------------------------------------------------------
// 3. Constructor & TTL Contract Tests
// -----------------------------------------------------------------------------

$testDir = sys_get_temp_dir() . '/weact-cache-unit-' . bin2hex(random_bytes(8));
try {
    // Valid TTL 1..60
    $cMin = new HtmlCache($testDir, 1);
    $cMax = new HtmlCache($testDir, 60);
    verify($cMin instanceof HtmlCache && $cMax instanceof HtmlCache, 'TTL 1 and 60 are accepted');

    // Invalid TTL out of bounds
    $threw = false;
    try { new HtmlCache($testDir, 0); } catch (DomainException $e) { $threw = true; }
    verify($threw, 'TTL 0 throws DomainException');

    $threw = false;
    try { new HtmlCache($testDir, -1); } catch (DomainException $e) { $threw = true; }
    verify($threw, 'TTL -1 throws DomainException');

    $threw = false;
    try { new HtmlCache($testDir, 61); } catch (DomainException $e) { $threw = true; }
    verify($threw, 'TTL 61 throws DomainException');
} finally {
    if (is_dir($testDir)) { rmdir($testDir); }
}

// -----------------------------------------------------------------------------
// 4. Storage, Expiration & Invalidation Contract Tests
// -----------------------------------------------------------------------------

$dir = sys_get_temp_dir() . '/weact-cache-unit-' . bin2hex(random_bytes(8));
$simTime = 1710000000;
$clock = function() use (&$simTime) { return $simTime; };
$cache = new HtmlCache($dir, 60, $clock);

try {
    $k = HtmlCache::key(['view' => 'home'], ['title' => 'Home'], 'tpl-1');

    // Basic put and get
    verify($cache->get($k) === null, 'Non-existent key returns null');
    verify($cache->put($k, '<html>Hello</html>'), 'Put returns true on success');
    verify($cache->get($k) === '<html>Hello</html>', 'Get returns exact body');

    // TTL 60 seconds hard boundary
    $simTime += 59;
    verify($cache->get($k) === '<html>Hello</html>', 'Cache is valid at 59 seconds');
    $simTime += 1;
    verify($cache->get($k) === null, 'Cache expires at exactly 60 seconds');

    // Future timestamp rejection (clock rollback)
    $cache->put($k, 'Fresh Content');
    $simTime -= 5; // clock rewinds into the past relative to entry created time
    verify($cache->get($k) === null, 'Future created timestamp is rejected as invalid');
    $simTime += 5; // restore clock
    verify($cache->get($k) === 'Fresh Content', 'Restored clock retrieves content');

    // Corrupted file handling
    $cachePath = $dir . '/' . $k . '.json';
    verify(file_exists($cachePath), 'Cache file exists on disk');
    file_put_contents($cachePath, '{invalid-json');
    verify($cache->get($k) === null, 'Broken JSON is rejected as null');

    // Corrupted checksum handling
    file_put_contents($cachePath, json_encode([
        'created' => $simTime,
        'body' => 'Tampered Body',
        'sha256' => hash('sha256', 'Original Body')
    ]));
    verify($cache->get($k) === null, 'Checksum mismatch is rejected as null');

    // Oversize boundary: max 2MiB (2,097,152 bytes)
    $maxBody = str_repeat('B', 2097152);
    $oversizeBody = str_repeat('B', 2097153);
    $kMax = HtmlCache::key(['view' => 'adopt'], ['size' => 'max'], 'v1');
    $kOver = HtmlCache::key(['view' => 'adopt'], ['size' => 'over'], 'v1');

    verify($cache->put($kMax, $maxBody), 'Exact 2MiB body can be cached');
    verify(strlen($cache->get($kMax) ?? '') === 2097152, 'Get returns exact 2MiB body');
    verify(!$cache->put($kOver, $oversizeBody), 'Oversize 2MiB+1 body cannot be cached (put returns false)');

    // Path traversal rejection
    verify(!$cache->put('../escape', 'unsafe'), 'Directory traversal in key rejected on put');
    verify($cache->get('../escape') === null, 'Directory traversal in key rejected on get');
    verify(!$cache->put('invalid-hex-key', 'data'), 'Non-hex key rejected on put');
    verify($cache->get('invalid-hex-key') === null, 'Non-hex key rejected on get');

    // Purge contract
    $unrelatedFile = $dir . '/unrelated.txt';
    file_put_contents($unrelatedFile, 'keep-me');
    verify($cache->purge(), 'Purge returns true on success');
    verify(!file_exists($dir . '/' . $kMax . '.json'), 'Purge removes cache json files');
    verify(file_exists($unrelatedFile), 'Purge retains unrelated non-cache files');
    unlink($unrelatedFile);

    // -----------------------------------------------------------------------------
    // 5. Remember Contract Tests (HIT, MISS, FALLBACK, Error Propagation)
    // -----------------------------------------------------------------------------

    $remKey = HtmlCache::key(['view' => 'about'], ['v' => '1'], 'v1');
    $renderCalls = 0;
    $renderer = function() use (&$renderCalls) {
        $renderCalls++;
        return '<p>Rendered About</p>';
    };

    // First call: MISS
    $res1 = $cache->remember($remKey, $renderer);
    verify($res1['status'] === 'MISS', 'First remember call returns MISS');
    verify($res1['body'] === '<p>Rendered About</p>', 'First remember call returns rendered body');
    verify($renderCalls === 1, 'Renderer executed exactly once on MISS');

    // Second call: HIT
    $res2 = $cache->remember($remKey, function() {
        throw new RuntimeException('Unexpected render invocation on HIT');
    });
    verify($res2['status'] === 'HIT', 'Second remember call returns HIT');
    verify($res2['body'] === '<p>Rendered About</p>', 'Second remember call returns cached body');

    // Render error propagation
    $renderErrorThrew = false;
    $kErr = HtmlCache::key(['view' => 'stories'], ['err' => '1'], 'v1');
    try {
        $cache->remember($kErr, function() {
            throw new InvalidArgumentException('Render failed intentionally');
        });
    } catch (InvalidArgumentException $e) {
        $renderErrorThrew = true;
    }
    verify($renderErrorThrew, 'Render exceptions propagate without being swallowed');

    // Storage failure FALLBACK (e.g. read-only or invalid directory)
    $blockedCache = new HtmlCache('/proc/weact-blocked-cache-test', 60);
    $fallbackCalls = 0;
    $kFb = HtmlCache::key(['view' => 'volunteer'], ['mode' => 'fallback'], 'v1');
    $resFb = $blockedCache->remember($kFb, function() use (&$fallbackCalls) {
        $fallbackCalls++;
        return '<div>Fresh Fallback Content</div>';
    });
    verify($resFb['status'] === 'FALLBACK', 'Storage failure returns FALLBACK status');
    verify($resFb['body'] === '<div>Fresh Fallback Content</div>', 'FALLBACK returns fresh rendered body');
    verify($fallbackCalls === 1, 'Renderer called once for fresh fallback');

    // Purge failure stale isolation
    // When purge fails, changed projection key must render fresh with FALLBACK, not stale
    $blockedDir = $dir . '-blocked-purge';
    rename($dir, $blockedDir);
    file_put_contents($dir, 'dir-blocked');
    try {
        verify(!$cache->purge(), 'Blocked purge reports false');
        $kNewProjection = HtmlCache::key(['view' => 'home'], ['changed' => 'new-projection'], 'tpl-2');
        $resStaleIsolated = $cache->remember($kNewProjection, function() {
            return '<div>New Projection Fresh Body</div>';
        });
        verify($resStaleIsolated['status'] === 'FALLBACK', 'Purge failure renders fresh projection with FALLBACK');
        verify($resStaleIsolated['body'] === '<div>New Projection Fresh Body</div>', 'Purge failure returns fresh content');
    } finally {
        unlink($dir);
        rename($blockedDir, $dir);
    }

    echo "{$assertions} html cache contract assertions passed\n";
} finally {
    // Cleanup temporary test directory
    foreach (glob($dir . '/*') ?: [] as $f) {
        if (is_file($f) || is_link($f)) {
            @unlink($f);
        }
    }
    if (is_dir($dir)) {
        @rmdir($dir);
    }
}
