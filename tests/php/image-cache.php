<?php
declare(strict_types=1);

require_once __DIR__ . '/../../wp-content/plugins/weact-core/src/HtmlCache.php';
require_once __DIR__ . '/../../wp-content/plugins/weact-core/src/ImageCache.php';

use Weact\HtmlCache;
use Weact\ImageCache;

$assertions = 0;
function verify(bool $condition, string $message): void {
    global $assertions;
    $assertions++;
    if (!$condition) {
        throw new RuntimeException("Assertion failed: {$message}");
    }
}

function make_webp(int $payloadSize = 32, string $fill = 'a'): string {
    return 'RIFF' . pack('V', $payloadSize) . 'WEBP' . str_repeat($fill, $payloadSize);
}

// =============================================================================
// 1. Class and Constructor Contract
// =============================================================================

// 1.1 Final class in Weact namespace
$ref = new ReflectionClass(ImageCache::class);
verify($ref->isFinal(), 'ImageCache is a final class');
verify($ref->getNamespaceName() === 'Weact', 'ImageCache namespace is Weact');

// 1.2 Constructor TTL boundaries (1..60 seconds)
$testDir = sys_get_temp_dir() . '/weact-image-unit-' . bin2hex(random_bytes(8));
try {
    // Valid TTL boundaries
    $cMin = new ImageCache($testDir, 1);
    verify($cMin instanceof ImageCache, 'TTL 1 is accepted');
    $cMax = new ImageCache($testDir, 60);
    verify($cMax instanceof ImageCache, 'TTL 60 is accepted');
    $cMid = new ImageCache($testDir, 30);
    verify($cMid instanceof ImageCache, 'TTL 30 is accepted');

    // Invalid TTL below minimum
    try {
        new ImageCache($testDir, 0);
        verify(false, 'TTL 0 must throw DomainException');
    } catch (DomainException $e) {
        verify(true, 'TTL 0 rejected with DomainException');
    }

    try {
        new ImageCache($testDir, -1);
        verify(false, 'TTL -1 must throw DomainException');
    } catch (DomainException $e) {
        verify(true, 'TTL -1 rejected with DomainException');
    }

    // Invalid TTL above maximum
    try {
        new ImageCache($testDir, 61);
        verify(false, 'TTL 61 must throw DomainException');
    } catch (DomainException $e) {
        verify(true, 'TTL 61 rejected with DomainException');
    }

    try {
        new ImageCache($testDir, 3600);
        verify(false, 'TTL 3600 must throw DomainException');
    } catch (DomainException $e) {
        verify(true, 'TTL 3600 rejected with DomainException');
    }

    // Custom clock callable
    $fixedTime = 1700000000;
    $cClock = new ImageCache($testDir, 60, fn() => $fixedTime);
    verify($cClock instanceof ImageCache, 'Custom clock callable is accepted');
} finally {
    if (is_dir($testDir)) {
        @rmdir($testDir);
    }
}

// =============================================================================
// 2. Eligibility Contract (ImageCache::eligible)
// =============================================================================

// 2.1 HTTP Method: ONLY GET is eligible
verify(ImageCache::eligible(['REQUEST_METHOD' => 'GET'], [], false), 'GET is eligible');
verify(!ImageCache::eligible(['REQUEST_METHOD' => 'POST'], [], false), 'POST is not eligible');
verify(!ImageCache::eligible(['REQUEST_METHOD' => 'PUT'], [], false), 'PUT is not eligible');
verify(!ImageCache::eligible(['REQUEST_METHOD' => 'DELETE'], [], false), 'DELETE is not eligible');
verify(!ImageCache::eligible(['REQUEST_METHOD' => 'HEAD'], [], false), 'HEAD is not eligible');
verify(!ImageCache::eligible(['REQUEST_METHOD' => 'OPTIONS'], [], false), 'OPTIONS is not eligible');
verify(!ImageCache::eligible([], [], false), 'Missing REQUEST_METHOD is not eligible');

// 2.2 Authentication: Authenticated requests must bypass cache
verify(!ImageCache::eligible(['REQUEST_METHOD' => 'GET'], [], true), 'Authenticated user bypasses cache');

// 2.3 Credentials & Headers: Any Cookie, Auth header, or Basic Auth bypasses cache
verify(!ImageCache::eligible(['REQUEST_METHOD' => 'GET', 'HTTP_COOKIE' => 'PHPSESSID=session123'], [], false), 'Session cookie bypasses cache');
verify(!ImageCache::eligible(['REQUEST_METHOD' => 'GET', 'HTTP_COOKIE' => 'wordpress_logged_in=user'], [], false), 'WordPress auth cookie bypasses cache');
verify(!ImageCache::eligible(['REQUEST_METHOD' => 'GET', 'HTTP_COOKIE' => 'unrelated=value'], [], false), 'Any cookie bypasses cache');
verify(ImageCache::eligible(['REQUEST_METHOD' => 'GET', 'HTTP_COOKIE' => ''], [], false), 'Empty cookie string allows cache');

verify(!ImageCache::eligible(['REQUEST_METHOD' => 'GET', 'HTTP_AUTHORIZATION' => 'Bearer token'], [], false), 'HTTP_AUTHORIZATION bypasses cache');
verify(!ImageCache::eligible(['REQUEST_METHOD' => 'GET', 'REDIRECT_HTTP_AUTHORIZATION' => 'Bearer token'], [], false), 'REDIRECT_HTTP_AUTHORIZATION bypasses cache');
verify(!ImageCache::eligible(['REQUEST_METHOD' => 'GET', 'PHP_AUTH_USER' => 'admin'], [], false), 'PHP_AUTH_USER bypasses cache');
verify(!ImageCache::eligible(['REQUEST_METHOD' => 'GET', 'PHP_AUTH_PW' => 'secret'], [], false), 'PHP_AUTH_PW bypasses cache');
verify(!ImageCache::eligible(['REQUEST_METHOD' => 'GET', 'HTTP_X_WP_NONCE' => 'nonce12345'], [], false), 'HTTP_X_WP_NONCE header bypasses cache');
verify(ImageCache::eligible(['REQUEST_METHOD' => 'GET', 'HTTP_X_WP_NONCE' => ''], [], false), 'Empty HTTP_X_WP_NONCE allows cache');

// 2.4 Query Whitelist: Only rest_route starting with /weact/v1/media/ is allowed
// Empty query is eligible
verify(ImageCache::eligible(['REQUEST_METHOD' => 'GET'], [], false), 'Empty query is eligible');

// Valid rest_route paths
$validMediaRoute = '/weact/v1/media/animal/00000000-0000-4000-8000-000000000001/1/11111111-1111-4111-8111-111111111111/v1/card_320.webp';
verify(ImageCache::eligible(['REQUEST_METHOD' => 'GET'], ['rest_route' => $validMediaRoute], false), 'Public media REST route is eligible');
verify(ImageCache::eligible(['REQUEST_METHOD' => 'GET'], ['rest_route' => '/weact/v1/media/detail_960.webp'], false), 'Public media variant is eligible');

// Non-media or restricted routes
verify(!ImageCache::eligible(['REQUEST_METHOD' => 'GET'], ['rest_route' => '/weact/v1/manage/preview-media/example'], false), 'Manage preview media route is NOT public cache eligible');
verify(!ImageCache::eligible(['REQUEST_METHOD' => 'GET'], ['rest_route' => '/weact/v1/animals'], false), 'Animals REST route is not media');
verify(!ImageCache::eligible(['REQUEST_METHOD' => 'GET'], ['rest_route' => '/wp/v2/media'], false), 'WordPress core media route is not Weact media');
verify(!ImageCache::eligible(['REQUEST_METHOD' => 'GET'], ['rest_route' => 'weact/v1/media/no-leading-slash'], false), 'Missing leading slash in rest_route is not eligible');
verify(!ImageCache::eligible(['REQUEST_METHOD' => 'GET'], ['rest_route' => ''], false), 'Empty rest_route is not eligible');

// Unknown queries or unexpected parameters bypass
verify(!ImageCache::eligible(['REQUEST_METHOD' => 'GET'], ['_wpnonce' => 'abcdef123456'], false), 'Nonce query parameter bypasses cache');
verify(!ImageCache::eligible(['REQUEST_METHOD' => 'GET'], ['preview' => '1'], false), 'Preview query parameter bypasses cache');
verify(!ImageCache::eligible(['REQUEST_METHOD' => 'GET'], ['v' => '1'], false), 'Version query parameter bypasses cache');
verify(!ImageCache::eligible(['REQUEST_METHOD' => 'GET'], ['view' => 'adopt'], false), 'HTML cache query parameter bypasses image cache');
verify(!ImageCache::eligible(['REQUEST_METHOD' => 'GET'], ['rest_route' => $validMediaRoute, '_wpnonce' => 'abc'], false), 'rest_route with nonce bypasses cache');
verify(!ImageCache::eligible(['REQUEST_METHOD' => 'GET'], ['rest_route' => $validMediaRoute, 'v' => '2'], false), 'rest_route with extra query bypasses cache');

// Non-string or oversized rest_route
verify(!ImageCache::eligible(['REQUEST_METHOD' => 'GET'], ['rest_route' => [$validMediaRoute]], false), 'Array rest_route is not eligible');
verify(!ImageCache::eligible(['REQUEST_METHOD' => 'GET'], ['rest_route' => 12345], false), 'Integer rest_route is not eligible');

$exact512 = '/weact/v1/media/' . str_repeat('a', 512 - strlen('/weact/v1/media/'));
verify(ImageCache::eligible(['REQUEST_METHOD' => 'GET'], ['rest_route' => $exact512], false), 'Exact 512 byte rest_route is eligible');
$over512 = '/weact/v1/media/' . str_repeat('a', 513 - strlen('/weact/v1/media/'));
verify(!ImageCache::eligible(['REQUEST_METHOD' => 'GET'], ['rest_route' => $over512], false), '513 byte rest_route is not eligible');

// =============================================================================
// 3. Validation Contract (ImageCache::valid)
// =============================================================================

$sampleWebp = make_webp(64, 'w');
$sampleSha = hash('sha256', $sampleWebp);

verify(ImageCache::valid($sampleWebp, $sampleSha), 'Valid WebP with matching SHA256 passes');
verify(!ImageCache::valid($sampleWebp, hash('sha256', 'mismatch')), 'Checksum mismatch fails');
verify(!ImageCache::valid(substr($sampleWebp, 0, 11), hash('sha256', substr($sampleWebp, 0, 11))), 'Less than 12 bytes fails');

// Magic header checks
$fakeHeader1 = 'RIF_' . substr($sampleWebp, 4);
verify(!ImageCache::valid($fakeHeader1, hash('sha256', $fakeHeader1)), 'Invalid RIFF magic fails');

$fakeHeader2 = substr($sampleWebp, 0, 8) . 'PNG_' . substr($sampleWebp, 12);
verify(!ImageCache::valid($fakeHeader2, hash('sha256', $fakeHeader2)), 'Invalid WEBP magic fails');

$jpegBytes = "\xFF\xD8\xFF\xE0" . str_repeat('x', 60);
verify(!ImageCache::valid($jpegBytes, hash('sha256', $jpegBytes)), 'JPEG magic fails');

$gifBytes = "GIF89a" . str_repeat('x', 60);
verify(!ImageCache::valid($gifBytes, hash('sha256', $gifBytes)), 'GIF magic fails');

$pngBytes = "\x89PNG\r\n\x1a\n" . str_repeat('x', 60);
verify(!ImageCache::valid($pngBytes, hash('sha256', $pngBytes)), 'PNG magic fails');

$aviBytes = 'RIFF' . pack('V', 32) . 'AVI ' . str_repeat('x', 32);
verify(!ImageCache::valid($aviBytes, hash('sha256', $aviBytes)), 'RIFF AVI format fails');

// Upper size boundary (20MiB = 20971520 bytes)
$oversizeBinary = 'RIFF' . pack('V', 20971520 - 11) . 'WEBP' . str_repeat('x', 20971520 - 12 + 1);
verify(strlen($oversizeBinary) === 20971521, 'Oversize binary is 20MiB + 1 byte');
verify(!ImageCache::valid($oversizeBinary, hash('sha256', $oversizeBinary)), 'Over 20MiB payload fails');

// =============================================================================
// 4. Cache Load and Lifecycle Contract (ImageCache::load)
// =============================================================================

$cacheDir = sys_get_temp_dir() . '/weact-image-unit-' . bin2hex(random_bytes(8));
$simTime = 1710000000;
$clock = function() use (&$simTime) { return $simTime; };
$cache = new ImageCache($cacheDir, 60, $clock);

try {
    $validKey = hash('sha256', 'media-key-1');
    $validSha = hash('sha256', $sampleWebp);

    // 4.1 Key and checksum format validation (must be 64 lowercase hex)
    try {
        $cache->load('not-a-sha256-key', $validSha, fn() => $sampleWebp);
        verify(false, 'Invalid key length must throw DomainException');
    } catch (DomainException $e) {
        verify(true, 'Short key rejected with DomainException');
    }

    try {
        $cache->load(strtoupper($validKey), $validSha, fn() => $sampleWebp);
        verify(false, 'Uppercase key must throw DomainException');
    } catch (DomainException $e) {
        verify(true, 'Uppercase key rejected with DomainException');
    }

    try {
        $cache->load('../traversal/' . substr($validKey, 13), $validSha, fn() => $sampleWebp);
        verify(false, 'Path traversal key must throw DomainException');
    } catch (DomainException $e) {
        verify(true, 'Path traversal key rejected with DomainException');
    }

    try {
        $cache->load($validKey, 'invalid-checksum', fn() => $sampleWebp);
        verify(false, 'Invalid checksum must throw DomainException');
    } catch (DomainException $e) {
        verify(true, 'Invalid checksum rejected with DomainException');
    }

    try {
        $cache->load($validKey, strtoupper($validSha), fn() => $sampleWebp);
        verify(false, 'Uppercase checksum must throw DomainException');
    } catch (DomainException $e) {
        verify(true, 'Uppercase checksum rejected with DomainException');
    }

    // 4.2 Cold MISS: invokes loader, caches derivative, returns MISS
    $loaderCalls = 0;
    $result = $cache->load($validKey, $validSha, function() use (&$loaderCalls, $sampleWebp) {
        $loaderCalls++;
        return $sampleWebp;
    });
    verify($loaderCalls === 1, 'Cold miss calls loader once');
    verify($result['status'] === 'MISS', 'Cold miss returns status MISS');
    verify($result['bytes'] === $sampleWebp, 'Cold miss returns expected bytes');

    // 4.3 Warm HIT: returns cached bytes without calling loader
    $resultHit = $cache->load($validKey, $validSha, function() {
        throw new RuntimeException('Loader must not be called on warm HIT');
    });
    verify($resultHit['status'] === 'HIT', 'Warm lookup returns status HIT');
    verify($resultHit['bytes'] === $sampleWebp, 'Warm lookup returns identical cached bytes');

    // 4.4 Loader exception propagation (stale data strictly prohibited)
    $keyFail = hash('sha256', 'media-failure');
    $shaFail = hash('sha256', 'dummy');
    try {
        $cache->load($keyFail, $shaFail, function() {
            throw new RuntimeException('Upstream storage unavailable');
        });
        verify(false, 'Loader exception must propagate');
    } catch (RuntimeException $e) {
        verify($e->getMessage() === 'Upstream storage unavailable', 'Loader exception propagates with original message');
    }

    // 4.5 Loader checksum or format mismatch throws RuntimeException without caching
    $keyMismatch = hash('sha256', 'media-mismatch');
    $expectedSha = hash('sha256', 'expected-content');
    try {
        $cache->load($keyMismatch, $expectedSha, fn() => $sampleWebp);
        verify(false, 'Checksum mismatch from loader must throw RuntimeException');
    } catch (RuntimeException $e) {
        verify($e->getMessage() === 'Derivative checksum or format mismatch', 'Checksum mismatch rejected with RuntimeException');
    }

    // Confirm nothing was cached under keyMismatch
    $storedCheck = (new HtmlCache($cacheDir, 60, $clock))->get($keyMismatch);
    verify($storedCheck === null, 'Failed checksum is not persisted to cache');

    // Loader returns non-string (e.g. invalid type)
    try {
        $cache->load($keyMismatch, $expectedSha, fn() => ['invalid', 'array']);
        verify(false, 'Non-string return from loader must throw RuntimeException');
    } catch (RuntimeException $e) {
        verify(true, 'Non-string loader return rejected with RuntimeException');
    }

    // Loader returns invalid format (non-WebP)
    $textPayload = 'this is plain text and not webp binary';
    $textSha = hash('sha256', $textPayload);
    try {
        $cache->load($keyMismatch, $textSha, fn() => $textPayload);
        verify(false, 'Non-WebP payload from loader must throw RuntimeException');
    } catch (RuntimeException $e) {
        verify(true, 'Non-WebP payload rejected with RuntimeException');
    }

    // 4.6 Cache entry validation on HIT: Tampered checksum triggers fresh fetch
    // If cached bytes no longer match the requested checksum (e.g. revision changed)
    $newWebp = make_webp(64, 'z');
    $newSha = hash('sha256', $newWebp);
    $freshCalls = 0;
    $refreshed = $cache->load($validKey, $newSha, function() use (&$freshCalls, $newWebp) {
        $freshCalls++;
        return $newWebp;
    });
    verify($freshCalls === 1, 'Checksum mismatch on cached entry invokes loader');
    verify($refreshed['status'] === 'MISS', 'Replaced entry reports MISS');
    verify($refreshed['bytes'] === $newWebp, 'Replaced entry returns updated bytes');

    // 4.7 Corrupted cache entry recovery: Malformed base64 falls back to fresh fetch
    $corruptKey = hash('sha256', 'corrupt-entry');
    $htmlStorage = new HtmlCache($cacheDir, 60, $clock);
    $htmlStorage->put($corruptKey, '!!!not-valid-base64-content???');
    $recovered = $cache->load($corruptKey, $validSha, fn() => $sampleWebp);
    verify($recovered['status'] === 'MISS', 'Corrupt base64 in cache recovered via fresh loader');
    verify($recovered['bytes'] === $sampleWebp, 'Fresh bytes returned upon corrupt cache recovery');

    // 4.8 Storage failure: Blocked or unwritable directory yields FALLBACK
    $blockedCache = new ImageCache('/proc/weact-blocked-cache', 60, $clock);
    $fallbackResult = $blockedCache->load($validKey, $validSha, fn() => $sampleWebp);
    verify($fallbackResult['status'] === 'FALLBACK', 'Unwritable storage yields status FALLBACK');
    verify($fallbackResult['bytes'] === $sampleWebp, 'Unwritable storage retains fresh valid bytes');

    // 4.9 Size boundary: Payload exceeding HtmlCache 2MiB base64 bound yields FALLBACK
    // 2,097,152 bytes binary produces ~2.79MiB base64, which exceeds HtmlCache 2MiB ceiling
    $largeWebp = make_webp(2097152, 'L');
    $largeKey = hash('sha256', 'large-file-key');
    $largeSha = hash('sha256', $largeWebp);
    $largeResult = $cache->load($largeKey, $largeSha, fn() => $largeWebp);
    verify($largeResult['status'] === 'FALLBACK', 'Derivative exceeding HtmlCache bound falls back without crash');
    verify($largeResult['bytes'] === $largeWebp, 'Large derivative returns full byte payload intact');

    // Derivative within HtmlCache 2MiB boundary caches successfully
    // 1000000 bytes binary -> base64 is ~1.33MB <= 2,097,152 bytes
    $fitWebp = make_webp(1000000, 'F');
    $fitKey = hash('sha256', 'fit-file-key');
    $fitSha = hash('sha256', $fitWebp);
    $fitMiss = $cache->load($fitKey, $fitSha, fn() => $fitWebp);
    verify($fitMiss['status'] === 'MISS', 'Derivative within limit is cached with status MISS');
    $fitHit = $cache->load($fitKey, $fitSha, function() {
        throw new RuntimeException('Should not be called');
    });
    verify($fitHit['status'] === 'HIT', 'Subsequent lookup of fitting derivative is a HIT');
    verify($fitHit['bytes'] === $fitWebp, 'Cached fitting derivative bytes match exactly');

    // 4.10 Deterministic TTL Expiration (hard 60-second lifetime)
    $ttlWebp = make_webp(48, 't');
    $ttlKey = hash('sha256', 'ttl-test-key');
    $ttlSha = hash('sha256', $ttlWebp);

    $cache->load($ttlKey, $ttlSha, fn() => $ttlWebp);

    // At +30 seconds: still cached HIT
    $simTime += 30;
    $hit30 = $cache->load($ttlKey, $ttlSha, function() {
        throw new RuntimeException('Unexpected fetch at 30s');
    });
    verify($hit30['status'] === 'HIT', 'Cache remains HIT at 30 seconds');

    // At +59 seconds: still cached HIT
    $simTime += 29;
    $hit59 = $cache->load($ttlKey, $ttlSha, function() {
        throw new RuntimeException('Unexpected fetch at 59s');
    });
    verify($hit59['status'] === 'HIT', 'Cache remains HIT at 59 seconds');

    // At +60 seconds: expired, invokes loader and returns MISS
    $simTime += 1;
    $ttlCalls = 0;
    $miss60 = $cache->load($ttlKey, $ttlSha, function() use (&$ttlCalls, $ttlWebp) {
        $ttlCalls++;
        return $ttlWebp;
    });
    verify($ttlCalls === 1, 'Expired entry after 60 seconds calls loader');
    verify($miss60['status'] === 'MISS', 'Expired entry after 60 seconds returns MISS');

    // 4.11 Clock Rollback Protection
    $rollbackCalls = 0;
    $simTime -= 10;
    $rollbackResult = $cache->load($ttlKey, $ttlSha, function() use (&$rollbackCalls, $ttlWebp) {
        $rollbackCalls++;
        return $ttlWebp;
    });
    verify($rollbackCalls === 1, 'Clock rollback rejects future entry and calls loader');
    verify($rollbackResult['status'] === 'MISS', 'Clock rollback returns fresh MISS');

    // 4.12 Storage Security & File Permissions
    $persistedFile = $cacheDir . '/' . $ttlKey . '.json';
    verify(file_exists($persistedFile), 'Cache file is persisted as <key>.json');
    $perms = fileperms($persistedFile) & 0777;
    verify($perms === 0600, 'Cache file permissions are strictly 0600 (private to app)');

    $fileContent = file_get_contents($persistedFile);
    $decodedJson = json_decode($fileContent, true);
    verify(is_array($decodedJson), 'Stored file is valid JSON');
    verify(isset($decodedJson['body']), 'Stored file contains base64 encoded body');
    verify(base64_decode($decodedJson['body'], true) === $ttlWebp, 'Decoded base64 matches original WebP bytes');

    echo "{$assertions} image cache contract assertions passed\n";
} finally {
    // Clean up temporary cache directory
    foreach (glob($cacheDir . '/*') ?: [] as $f) {
        if (is_file($f)) {
            @unlink($f);
        }
    }
    if (is_dir($cacheDir)) {
        @rmdir($cacheDir);
    }
}
