<?php
// WK158999-16 scoped S3 inventory — wp eval-file inside wpcli.
// Unit checks are pure; stage checks create tiny synthetic objects only
// under this run's uuid prefix and delete exactly those in finally.
// Never print endpoints, signatures, raw XML, or credentials.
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
function weact_throws(callable $fn, $message) {
    try { $fn(); } catch (\Throwable $expected) { weact_assert(true, true, $message); return; }
    weact_assert(false, true, $message . ' (no exception)');
}
foreach (['SigV4', 'Storage', 'ImageProcessor'] as $class) {
    if (!class_exists('Weact\\' . $class)) {
        require_once WP_CONTENT_DIR . '/plugins/weact-core/src/' . $class . '.php';
    }
}

// ---- SigV4 query canonicalization (pure) ----------------------------------
$now = new DateTimeImmutable('2024-01-02T03:04:05Z');
$h1 = Weact\SigV4::headers('GET', 'example.local', '/bucket/', 'us-east-1',
    'AKID', 'secret', '', $now, [],
    ['b' => '2', 'a' => '1']);
$h2 = Weact\SigV4::headers('GET', 'example.local', '/bucket/', 'us-east-1',
    'AKID', 'secret', '', $now, [],
    ['a' => '1', 'b' => '2']);
weact_assert($h1['authorization'], $h2['authorization'],
    'query order must not change the signature');
$h3 = Weact\SigV4::headers('GET', 'example.local', '/bucket/', 'us-east-1',
    'AKID', 'secret', '', $now);
weact_assert($h3['authorization'] !== $h1['authorization'], true,
    'query affects the signature');
weact_assert(Weact\SigV4::canonicalQuery(
    ['z' => '1', 'a' => 'x y']), 'a=x%20y&z=1',
    'canonical query sorted + RFC3986 encoded');
weact_assert(Weact\SigV4::canonicalQuery(
    ['continuation-token' => 'a/b+c=']), 'continuation-token=a%2Fb%2Bc%3D',
    'opaque continuation token encoded RFC3986');
weact_assert(Weact\SigV4::canonicalQuery([]), '', 'empty query');
weact_assert(Weact\SigV4::canonicalQuery(['2'=>'b','10'=>'a']),'10=a&2=b','canonical keys compare lexically even when numeric');

// ---- XML parser unit checks (pure) ----------------------------------------
$scope = 'weact-new/';
$xml = '<?xml version="1.0"?><ListBucketResult xmlns="http://s3.amazonaws.com/doc/2006-03-01/"><IsTruncated>false</IsTruncated>'
    . '<Contents><Key>weact-new/a.webp</Key><LastModified>2024-01-01T00:00:00.000Z</LastModified><ETag>&quot;abc123&quot;</ETag><Size>10</Size></Contents>'
    . '<Contents><Key>weact-new/b.webp</Key><LastModified>2024-01-02T00:00:00.000Z</LastModified><Size>11</Size></Contents>'
    . '</ListBucketResult>';
$parsed = Weact\Storage::parseListXml($xml, $scope, $scope);
weact_assert(count($parsed['items']), 2, 'parseListXml object count');
weact_assert($parsed['items'][0]['key'], 'a.webp', 'scope-relative key');
weact_assert($parsed['items'][0]['last_modified'], '2024-01-01T00:00:00.000Z',
    'last_modified parsed');
weact_assert($parsed['items'][0]['size'], 10, 'size parsed');
weact_assert($parsed['items'][0]['etag'], 'abc123', 'etag unquoted');
weact_assert($parsed['truncated'], false, 'truncated parsed');
$xmlNext = str_replace('<IsTruncated>false</IsTruncated>',
    '<IsTruncated>true</IsTruncated><NextContinuationToken>tok/1+x=</NextContinuationToken>', $xml);
$parsed2 = Weact\Storage::parseListXml($xmlNext, $scope, $scope);
weact_assert($parsed2['truncated'], true, 'truncated true parsed');
weact_assert($parsed2['next_token'], 'tok/1+x=', 'opaque token verbatim');

weact_throws(fn() => Weact\Storage::parseListXml(
    '<?xml version="1.0"?><!DOCTYPE x [<!ENTITY e "boom">]><ListBucketResult><Contents><Key>weact-new/a</Key></Contents></ListBucketResult>&e;',
    $scope, $scope), 'DOCTYPE/ENTITY (XXE) rejected');
weact_throws(fn() => Weact\Storage::parseListXml(
    str_repeat('x', 1024 * 1024 + 1), $scope, $scope), 'oversized XML rejected');
weact_throws(fn() => Weact\Storage::parseListXml(
    '<?xml version="1.0"?><ListBucketResult><Contents><Key>other-scope/x</Key></Contents></ListBucketResult>',
    $scope, $scope), 'out-of-scope key rejected');
weact_throws(fn() => Weact\Storage::parseListXml('not xml', $scope, $scope),
    'malformed XML rejected');
weact_throws(fn() => Weact\Storage::parseListXml(
    '<?xml version="1.0"?><OtherRoot></OtherRoot>', $scope, $scope),
    'wrong root element rejected');
weact_throws(fn() => Weact\Storage::parseListXml(
    str_replace('<IsTruncated>false</IsTruncated>',
        '<IsTruncated>yes</IsTruncated>', $xml), $scope, $scope),
    'non-boolean IsTruncated rejected');
weact_throws(fn() => Weact\Storage::parseListXml(
    str_replace('<Size>10</Size>', '<Size>ten</Size>', $xml),
    $scope, $scope), 'non-integer Size rejected');
weact_throws(fn() => Weact\Storage::parseListXml(
    str_replace('2024-01-01T00:00:00.000Z', '01/02/2024', $xml),
    $scope, $scope), 'non-ISO LastModified rejected');
weact_throws(fn() => Weact\Storage::parseListXml(
    str_replace('2024-01-01T00:00:00.000Z','2024-02-30T00:00:00.000Z',$xml),$scope,$scope),'impossible calendar date rejected');
weact_throws(fn() => Weact\Storage::parseListXml(
    str_replace('<Key>weact-new/b.webp</Key>', '<Key>weact-new/a.webp</Key>',
        $xml), $scope, $scope), 'duplicate key rejected');
weact_throws(fn() => Weact\Storage::parseListXml(
    '<?xml version="1.0"?><ListBucketResult><IsTruncated>true</IsTruncated>'
    . '<Contents><Key>weact-new/a</Key><LastModified>2024-01-01T00:00:00Z</LastModified><Size>1</Size></Contents></ListBucketResult>',
    $scope, $scope), 'truncated without next token rejected');
weact_throws(fn() => Weact\Storage::parseListXml(
    str_replace('tok/1+x=', str_repeat('t', 2049), $xmlNext),
    $scope, $scope), 'oversized continuation token rejected');

// ---- stage inventory (own-run synthetic objects only) ----------------------
$storage = new Weact\Storage();
$tag = 'it-' . substr(str_replace('-', '', $run), 0, 12) . '/';
$created = [];
try {
    foreach (['a', 'b', 'c'] as $suffix) {
        $key = $tag . $suffix . '.bin';
        $storage->put('staging', $key, 'x', 'application/octet-stream');
        $created[] = $key;
    }
    $page1 = $storage->inventory('staging', $tag, 2);
    weact_assert(count($page1['items']), 2, 'inventory honors max-keys');
    weact_assert($page1['truncated'], true, 'page1 truncated');
    weact_assert(!empty($page1['next_token']), true, 'continuation token');
    $page2 = $storage->inventory('staging', $tag, 2, $page1['next_token']);
    $keys = array_merge(array_column($page1['items'], 'key'),
        array_column($page2['items'], 'key'));
    sort($keys);
    weact_assert($keys, [$tag . 'a.bin', $tag . 'b.bin', $tag . 'c.bin'],
        'pages disjoint and complete');
    foreach (array_merge($page1['items'], $page2['items']) as $obj) {
        weact_assert(str_starts_with($obj['key'], $tag), true,
            'returned keys stay relative to caller prefix');
        weact_assert(str_contains($obj['key'], 'weact-new/'), false,
            'returned keys must be scope-relative, not full');
        weact_assert(!empty($obj['last_modified']), true, 'last_modified set');
    }
    weact_throws(fn() => $storage->inventory('staging', $tag, 0),
        'limit 0 rejected');
    weact_throws(fn() => $storage->inventory('staging', $tag, 101),
        'limit 101 rejected');
    weact_throws(fn() => $storage->inventory('staging', '../' . $tag),
        'traversal prefix rejected');
    weact_throws(fn() => $storage->inventory('staging', '/' . $tag),
        'absolute prefix rejected');
    weact_throws(fn() => $storage->inventory('nope', $tag),
        'unknown kind rejected');
    // Unknown inventory keys are observed, never deleted (dry-run only).
    $unrelated = $storage->inventory('staging', 'definitely-not-our-scope/', 5);
    weact_assert(is_array($unrelated['items']), true,
        'foreign scope readable but untouched by us');

    // Conditional delete: If-Match ETag (docs.aws.amazon.com/AmazonS3/
    // latest/userguide/conditional-deletes.html). Mismatch must refuse and
    // preserve the object; stage MinIO support verified here, not assumed.
    $etagKey = $tag . 'etag.bin';
    $storage->put('staging', $etagKey, 'x', 'application/octet-stream');
    $created[] = $etagKey;
    weact_throws(fn() => $storage->deleteMatching('staging', $etagKey,
        'not-an-etag'), 'non-hex ETag rejected before request');
    weact_throws(fn() => $storage->deleteMatching('staging', $etagKey,
        '"x"."y"'), 'injection-looking ETag rejected');
    weact_throws(fn() => $storage->deleteMatching('staging', $etagKey,
        '../../../etc/passwd'), 'path-like ETag rejected');
    $listing = $storage->inventory('staging', $tag, 100);
    $listed = array_column($listing['items'], 'etag', 'key');
    $etag = $listed[$etagKey] ?? '';
    weact_assert(preg_match('/^[0-9a-f]{32}$/', $etag) === 1, true,
        'inventory supplies usable ETag');
    try {
        $storage->deleteMatching('staging', $etagKey, str_repeat('f', 32));
        $still = $storage->inventory('staging', $tag, 100);
        if (!isset(array_column($still['items'], 'key', 'key')[$etagKey])) {
            throw new RuntimeException(
                'DIAGNOSTIC: stage MinIO ignored If-Match and deleted on mismatch — physical GC unsafe');
        }
        weact_assert(false, true,
            'mismatched ETag delete must be rejected');
    } catch (\DomainException $mismatch) {
        weact_assert(true, true, 'mismatched ETag rejected');
    }
    $still = $storage->inventory('staging', $tag, 100);
    weact_assert(in_array($etagKey,
        array_column($still['items'], 'key')), true,
        'object preserved after ETag mismatch');
    $storage->deleteMatching('staging', $etagKey, $etag);
    $gone = $storage->inventory('staging', $tag, 100);
    weact_assert(in_array($etagKey,
        array_column($gone['items'], 'key')), false,
        'matching ETag delete removes object');
    $created = array_diff($created, [$etagKey]);
} finally {
    foreach ($created as $key) {
        $storage->delete('staging', $key);
    }
    $probe = $storage->inventory('staging', $tag, 5);
    weact_assert(count($probe['items']), 0, 'cleanup left objects');
}
echo "$assertions storage inventory assertions passed\n";
