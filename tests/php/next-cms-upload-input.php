<?php
declare(strict_types=1);

class WP_Error
{
    public function __construct(public string $code, public string $message, public array $data = []) {}
}

$checks = 0;
function check(bool $ok, string $label): void
{
    $GLOBALS['checks']++;
    if (!$ok) {
        throw new RuntimeException($label);
    }
}
function reject(array $query, string $mime, string $bytes, string $label, string $code = 'INVALID_REQUEST', int $status = 400): void
{
    $result = Weact\CmsUploadInput::validate($query, $mime, $bytes);
    check($result instanceof WP_Error && $result->code === $code && ($result->data['status'] ?? null) === $status, $label);
    check(!str_contains($result->message, $bytes) && !array_key_exists('bytes', $result->data), $label.' does not echo upload bytes');
}

require __DIR__.'/../../wp-content/plugins/weact-core/src/CmsUploadInput.php';

$base = [
    'resource' => 'stories.rescue',
    'id' => '10',
    'version' => 'sha256:'.str_repeat('a', 64),
    'mutationId' => 'e1421946-9047-4c01-b648-994433365967',
];
$bytes = "private\x00bytes";
$mime = 'image/jpeg';
$result = Weact\CmsUploadInput::validate($base, $mime, $bytes);
check($result === $base + ['mime' => $mime, 'sha' => hash('sha256', $bytes)], 'exact six fields preserve query and hash opaque bytes');
check(!array_key_exists('bytes', $result), 'source bytes not returned');

foreach (['about', 'volunteer', 'donate', 'stories.intro', 'stories.rescue', 'stories.animal_updates', 'stories.press', 'stories.notice', 'stories.report'] as $resource) {
    $result = Weact\CmsUploadInput::validate(array_replace($base, ['resource' => $resource]), $mime, $bytes);
    check(is_array($result) && $result['resource'] === $resource, 'resource accepted '.$resource);
}
foreach (['image/jpeg', 'image/png', 'image/webp'] as $allowedMime) {
    $result = Weact\CmsUploadInput::validate($base, $allowedMime, $bytes);
    check(is_array($result) && $result['mime'] === $allowedMime, 'MIME accepted '.$allowedMime);
}
foreach (['1', '9007199254740991'] as $id) {
    $result = Weact\CmsUploadInput::validate(array_replace($base, ['id' => $id]), $mime, $bytes);
    check(is_array($result) && $result['id'] === $id, 'canonical safe ID boundary '.$id);
}
foreach ([12, 20971520] as $length) {
    $payload = str_repeat('x', $length);
    $result = Weact\CmsUploadInput::validate($base, $mime, $payload);
    check(is_array($result) && $result['sha'] === hash('sha256', $payload), 'byte length accepted '.$length);
}
$result = Weact\CmsUploadInput::validate(array_replace($base, ['mutationId' => '00000000-0000-0000-0000-000000000000']), $mime, $bytes);
check(is_array($result), 'UUID shape accepts arbitrary version and variant');
$reordered = array_reverse($base, true);
check(Weact\CmsUploadInput::validate($reordered, $mime, $bytes) === $base + ['mime' => $mime, 'sha' => hash('sha256', $bytes)], 'query order does not affect plucked result');

foreach (array_keys($base) as $field) {
    $missing = $base;
    unset($missing[$field]);
    reject($missing, $mime, $bytes, 'missing '.$field);
    foreach ([null, 1, true, ['duplicate', 'value']] as $bad) {
        reject(array_replace($base, [$field => $bad]), $mime, $bytes, 'non-string '.$field.' '.get_debug_type($bad));
    }
}
foreach (['actor', 'attachment', 'bytes', 'mime', 'sha', 'source', 'url', 'resource[]'] as $field) {
    reject($base + [$field => 'x'], $mime, $bytes, 'unknown query field '.$field);
}
foreach (['0', '01', '-1', '+1', '1.0', '1e2', '0x10', 'wp:10', ' 10', '10 ', "10\n", "10\x00", '9007199254740992', '9999999999999999999999999999999999999999'] as $id) {
    reject(array_replace($base, ['id' => $id]), $mime, $bytes, 'invalid native ID '.json_encode($id));
}
foreach (['animals', 'home', 'stories', 'stories.rescue ', ' STORIES.RESCUE', "stories.rescue\n", "stories.rescue\x00"] as $resource) {
    reject(array_replace($base, ['resource' => $resource]), $mime, $bytes, 'invalid resource '.json_encode($resource));
}
foreach ([str_repeat('a', 64), 'sha256:'.str_repeat('A', 64), 'sha256:'.str_repeat('a', 63), 'sha256:'.str_repeat('a', 65), $base['version']."\n", $base['version']."\x00", ' '.$base['version']] as $version) {
    reject(array_replace($base, ['version' => $version]), $mime, $bytes, 'invalid version '.json_encode($version));
}
foreach (['not-a-uuid', strtoupper($base['mutationId']), '{'.$base['mutationId'].'}', $base['mutationId']."\n", $base['mutationId']."\x00", ' '.$base['mutationId']] as $mutationId) {
    reject(array_replace($base, ['mutationId' => $mutationId]), $mime, $bytes, 'invalid mutationId '.json_encode($mutationId));
}
foreach (['image/jpg', 'image/gif', 'image/svg+xml', 'IMAGE/PNG', 'image/png; charset=utf-8', ' image/png', "image/png\n", 'application/octet-stream', ''] as $badMime) {
    reject($base, $badMime, $bytes, 'unsupported MIME '.json_encode($badMime), 'UNSUPPORTED_CONTENT', 422);
}
// These are already decoded query arrays. Raw duplicate query keys belong to the HTTP parser.
foreach ([0, 1, 11, 20971521] as $length) {
    $payload = str_repeat('x', $length);
    $result = Weact\CmsUploadInput::validate($base, $mime, $payload);
    check($result instanceof WP_Error && $result->code === 'INVALID_REQUEST' && ($result->data['status'] ?? null) === 400, 'invalid byte length '.$length);
}

echo 'Next CMS upload input '.$checks." assertions passed\n";
