<?php
declare(strict_types=1);

require_once __DIR__ . '/../../wp-content/plugins/weact-core/src/Animal.php';
require_once __DIR__ . '/../../wp-content/plugins/weact-core/src/MigrationManifest.php';

use Weact\Animal;
use Weact\MigrationManifest;

$assertions = 0;
function verify(bool $condition, string $message): void {
    global $assertions;
    $assertions++;
    if (!$condition) {
        throw new RuntimeException("Assertion failed: {$message}");
    }
}

$now = new DateTimeImmutable('2026-10-09T09:00:00Z', new DateTimeZone('UTC'));

function make_minimal_animal_mapped(array $overrides = []): array {
    return array_replace([
        'public_id' => '00000000-0000-4000-8000-000000000001',
        'slug' => 'test-animal-1',
        'name' => '테스트 동물 1',
        'species_code' => 'dog',
        'sex' => 'male',
        'neuter_status' => 'unknown',
        'protection_status' => 'in_care',
        'adoption_status' => 'available',
        'application_status' => 'closed',
        'publication_status' => 'published',
        'is_hall_of_fame' => false,
        'birth_date' => null,
        'birth_precision' => 'unknown',
        'weight_kg' => null,
    ], $overrides);
}

function make_minimal_record(array $overrides = []): array {
    return array_replace([
        'source_system' => 'synthetic_fixture',
        'source_key' => 'synthetic:animal:test1',
        'source_url' => 'https://example.org/synthetic/animals/test-animal-1',
        'entity_kind' => 'animal',
        'media' => [],
        'mapped' => make_minimal_animal_mapped(),
    ], $overrides);
}

function make_manifest_json(array $records, array $topOverrides = []): string {
    $data = array_replace([
        'fixture_origin' => 'synthetic',
        'manifest_version' => '1.0',
        'records' => $records,
    ], $topOverrides);
    return json_encode($data, JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
}

// =============================================================================
// 1. Top-Level Strict Validation (Throws DomainException)
// =============================================================================

// 1.1 JSON Size bound: > 1MiB (1,048,576 bytes) must throw DomainException
$largePayload = str_repeat(' ', 1048577);
try {
    MigrationManifest::inspect($largePayload, $now);
    verify(false, 'Payload > 1MiB must throw DomainException');
} catch (DomainException $e) {
    verify(true, 'Payload > 1MiB rejected with DomainException');
}

// 1.2 Malformed JSON syntax must throw DomainException
try {
    MigrationManifest::inspect('{invalid json payload', $now);
    verify(false, 'Malformed JSON must throw DomainException');
} catch (DomainException $e) {
    verify(true, 'Malformed JSON rejected with DomainException');
}

// 1.3 Non-object JSON (e.g. scalar or plain array)
try {
    MigrationManifest::inspect(json_encode('just a string'), $now);
    verify(false, 'Scalar JSON must throw DomainException');
} catch (DomainException $e) {
    verify(true, 'Scalar JSON rejected with DomainException');
}

try {
    MigrationManifest::inspect(json_encode([1, 2, 3]), $now);
    verify(false, 'Array root JSON must throw DomainException');
} catch (DomainException $e) {
    verify(true, 'Array root JSON rejected with DomainException');
}

// 1.4 Missing or non-synthetic fixture_origin
try {
    MigrationManifest::inspect(make_manifest_json([make_minimal_record()], ['fixture_origin' => 'real_crawl']), $now);
    verify(false, 'Non-synthetic fixture_origin must throw DomainException');
} catch (DomainException $e) {
    verify(true, 'Non-synthetic fixture_origin rejected with DomainException');
}

try {
    $noOrigin = json_encode(['manifest_version' => '1.0', 'records' => [make_minimal_record()]]);
    MigrationManifest::inspect($noOrigin, $now);
    verify(false, 'Missing fixture_origin must throw DomainException');
} catch (DomainException $e) {
    verify(true, 'Missing fixture_origin rejected with DomainException');
}

// 1.5 Missing or invalid manifest_version (must be strictly '1.0')
try {
    MigrationManifest::inspect(make_manifest_json([make_minimal_record()], ['manifest_version' => '2.0']), $now);
    verify(false, 'manifest_version != 1.0 must throw DomainException');
} catch (DomainException $e) {
    verify(true, 'manifest_version != 1.0 rejected with DomainException');
}

// 1.6 Empty records array must throw DomainException
try {
    MigrationManifest::inspect(make_manifest_json([]), $now);
    verify(false, 'Empty records array must throw DomainException');
} catch (DomainException $e) {
    verify(true, 'Empty records rejected with DomainException');
}

// 1.7 records > 1000 items must throw DomainException
$thousandOne = [];
for ($i = 0; $i < 1001; $i++) {
    $thousandOne[] = make_minimal_record([
        'source_key' => "synthetic:animal:$i",
        'mapped' => make_minimal_animal_mapped(['public_id' => sprintf('00000000-0000-4000-8000-%012d', $i + 1)]),
    ]);
}
try {
    MigrationManifest::inspect(make_manifest_json($thousandOne), $now);
    verify(false, 'records > 1000 must throw DomainException');
} catch (DomainException $e) {
    verify(true, 'records > 1000 rejected with DomainException');
}

// 1.8 Raw collection schema document (crawler output) must be rejected at top-level
$rawCollectionDoc = json_encode([
    'schema_version' => '1.0',
    'source_system' => 'weact_public',
    'source_key' => 'board1:100',
    'source_url' => 'https://weactkorea.org/board/?id=100',
    'page_kind' => 'animal',
    'fields' => ['raw_name' => '체크'],
], JSON_UNESCAPED_UNICODE);
try {
    MigrationManifest::inspect($rawCollectionDoc, $now);
    verify(false, 'Raw collection schema document must be rejected at top-level');
} catch (DomainException $e) {
    verify(true, 'Raw collection document rejected with DomainException');
}

// 1.9 Strict unknown top-level keys must throw DomainException
try {
    MigrationManifest::inspect(make_manifest_json([make_minimal_record()], ['unexpected_top_key' => 'invalid']), $now);
    verify(false, 'Unknown top-level key must throw DomainException');
} catch (DomainException $e) {
    verify(true, 'Unknown top-level key rejected with DomainException');
}

// =============================================================================
// 2. Manifest Hash and Counts Structure
// =============================================================================

$validSingleJson = make_manifest_json([make_minimal_record()]);
$report = MigrationManifest::inspect($validSingleJson, $now);

verify(is_array($report), 'inspect returns array');
verify(isset($report['manifest_sha256']), 'Report contains manifest_sha256');
verify($report['manifest_sha256'] === hash('sha256', $validSingleJson), 'manifest_sha256 matches exact raw input SHA-256');
verify(isset($report['counts']), 'Report contains counts');
verify($report['counts']['total'] === 1, 'Total count is 1');
verify($report['counts']['ready'] === 1, 'Ready count is 1');
verify($report['counts']['needs_review'] === 0, 'Needs review count is 0');
verify($report['counts']['rejected'] === 0, 'Rejected count is 0');
verify(count($report['items']) === 1, 'Items count matches total');
verify($report['items'][0]['state'] === 'ready', 'Valid item state is ready');
verify($report['items'][0]['issues'] === [], 'Ready item has no issues');
verify(is_array($report['items'][0]['projection']), 'Ready item has normalized projection');

// =============================================================================
// 3. Row Envelope and URL Strictness
// =============================================================================

// 3.1 Invalid source_system
$res = MigrationManifest::inspect(make_manifest_json([
    make_minimal_record(['source_system' => 'weact_crawl'])
]), $now);
verify($res['items'][0]['state'] === 'rejected', 'Non-synthetic_fixture source_system rejected');
verify(count($res['items'][0]['issues']) > 0, 'Rejection records issue');

// 3.2 Invalid source_key (empty or > 191 chars)
$res = MigrationManifest::inspect(make_manifest_json([
    make_minimal_record(['source_key' => ''])
]), $now);
verify($res['items'][0]['state'] === 'rejected', 'Empty source_key rejected');

$res = MigrationManifest::inspect(make_manifest_json([
    make_minimal_record(['source_key' => str_repeat('k', 192)])
]), $now);
verify($res['items'][0]['state'] === 'rejected', 'source_key > 191 chars rejected');

// 3.2b source_key leading/trailing whitespace rejected (MariaDB PAD SPACE collation collision guard)
$res = MigrationManifest::inspect(make_manifest_json([
    make_minimal_record(['source_key' => ' synthetic:animal:leading'])
]), $now);
verify($res['items'][0]['state'] === 'rejected', 'source_key with leading whitespace rejected');

$res = MigrationManifest::inspect(make_manifest_json([
    make_minimal_record(['source_key' => 'synthetic:animal:trailing '])
]), $now);
verify($res['items'][0]['state'] === 'rejected', 'source_key with trailing whitespace rejected');

// Pair test: 'synthetic:animal:one' and 'synthetic:animal:one '
$res = MigrationManifest::inspect(make_manifest_json([
    make_minimal_record(['source_key' => 'synthetic:animal:one', 'mapped' => make_minimal_animal_mapped(['public_id' => '00000000-0000-4000-8000-000000000001', 'slug' => 'slug-one'])]),
    make_minimal_record(['source_key' => 'synthetic:animal:one ', 'mapped' => make_minimal_animal_mapped(['public_id' => '00000000-0000-4000-8000-000000000002', 'slug' => 'slug-two'])]),
]), $now);
verify($res['items'][1]['state'] === 'rejected', 'Pair row with trailing whitespace rejected');

// 3.3 source_url strictness: HTTPS, example.org, /synthetic/ prefix, no query/fragment/port/userinfo
$res = MigrationManifest::inspect(make_manifest_json([
    make_minimal_record(['source_url' => 'http://example.org/synthetic/animal-1'])
]), $now);
verify($res['items'][0]['state'] === 'rejected', 'HTTP source_url rejected (must be HTTPS)');

$res = MigrationManifest::inspect(make_manifest_json([
    make_minimal_record(['source_url' => 'https://external-domain.com/synthetic/animal-1'])
]), $now);
verify($res['items'][0]['state'] === 'rejected', 'Non-example.org source_url rejected');

$res = MigrationManifest::inspect(make_manifest_json([
    make_minimal_record(['source_url' => 'https://example.org/api/animal-1'])
]), $now);
verify($res['items'][0]['state'] === 'rejected', 'Path not starting with /synthetic/ rejected');

$res = MigrationManifest::inspect(make_manifest_json([
    make_minimal_record(['source_url' => 'https://example.org/synthetic/animal-1?id=123'])
]), $now);
verify($res['items'][0]['state'] === 'rejected', 'source_url with query string rejected');

$res = MigrationManifest::inspect(make_manifest_json([
    make_minimal_record(['source_url' => 'https://example.org/synthetic/animal-1#section'])
]), $now);
verify($res['items'][0]['state'] === 'rejected', 'source_url with fragment rejected');

$res = MigrationManifest::inspect(make_manifest_json([
    make_minimal_record(['source_url' => 'https://user:pass@example.org/synthetic/animal-1'])
]), $now);
verify($res['items'][0]['state'] === 'rejected', 'source_url with credentials rejected');

$res = MigrationManifest::inspect(make_manifest_json([
    make_minimal_record(['source_url' => 'https://example.org:8443/synthetic/animal-1'])
]), $now);
verify($res['items'][0]['state'] === 'rejected', 'source_url with explicit port rejected');

// 3.4 Strict unknown envelope keys rejected
$res = MigrationManifest::inspect(make_manifest_json([
    make_minimal_record(['unknown_envelope_field' => 'bad'])
]), $now);
verify($res['items'][0]['state'] === 'rejected', 'Unknown envelope field rejected');

// =============================================================================
// 4. Entity Kind and Media Staging Rules
// =============================================================================

// 4.1 entity_kind content and page => needs_review until implemented
$res = MigrationManifest::inspect(make_manifest_json([
    make_minimal_record(['entity_kind' => 'content', 'source_key' => 'synthetic:content:1'])
]), $now);
verify($res['items'][0]['state'] === 'needs_review', 'entity_kind content results in needs_review');

$res = MigrationManifest::inspect(make_manifest_json([
    make_minimal_record(['entity_kind' => 'page', 'source_key' => 'synthetic:page:1'])
]), $now);
verify($res['items'][0]['state'] === 'needs_review', 'entity_kind page results in needs_review');

// 4.2 Invalid entity_kind => rejected
$res = MigrationManifest::inspect(make_manifest_json([
    make_minimal_record(['entity_kind' => 'unknown_kind'])
]), $now);
verify($res['items'][0]['state'] === 'rejected', 'Unknown entity_kind rejected');

// 4.3 Non-empty media list => needs_review
$res = MigrationManifest::inspect(make_manifest_json([
    make_minimal_record([
        'media' => [
            ['source_url' => 'https://example.org/synthetic/images/img1.png', 'kind' => 'image', 'position' => 0]
        ]
    ])
]), $now);
verify($res['items'][0]['state'] === 'needs_review', 'Non-empty media results in needs_review');

// 4.4 Absent media or empty media list => accepted
$recNoMedia = make_minimal_record();
unset($recNoMedia['media']);
$res = MigrationManifest::inspect(make_manifest_json([$recNoMedia]), $now);
verify($res['items'][0]['state'] === 'ready', 'Absent media field accepted');

// =============================================================================
// 5. Duplicate Detection (ALL Matching Rows Rejected)
// =============================================================================

// 5.1 Duplicate source_key => ALL matching rows rejected (not first wins)
$dupSourceRecords = [
    make_minimal_record([
        'source_key' => 'synthetic:animal:duplicate',
        'mapped' => make_minimal_animal_mapped(['public_id' => '00000000-0000-4000-8000-000000000001', 'slug' => 'slug-1'])
    ]),
    make_minimal_record([
        'source_key' => 'synthetic:animal:duplicate',
        'mapped' => make_minimal_animal_mapped(['public_id' => '00000000-0000-4000-8000-000000000002', 'slug' => 'slug-2'])
    ]),
];
$res = MigrationManifest::inspect(make_manifest_json($dupSourceRecords), $now);
verify($res['counts']['total'] === 2, 'Total 2 records');
verify($res['counts']['rejected'] === 2, 'Both duplicate source_key rows rejected');
verify($res['items'][0]['state'] === 'rejected', 'First duplicate row rejected');
verify($res['items'][1]['state'] === 'rejected', 'Second duplicate row rejected');

// 5.2 Duplicate public_id => ALL matching rows rejected
$dupPublicIdRecords = [
    make_minimal_record([
        'source_key' => 'synthetic:animal:row1',
        'mapped' => make_minimal_animal_mapped(['public_id' => 'aaaaaaaa-aaaa-4000-8000-000000000001', 'slug' => 'slug-a'])
    ]),
    make_minimal_record([
        'source_key' => 'synthetic:animal:row2',
        'mapped' => make_minimal_animal_mapped(['public_id' => 'aaaaaaaa-aaaa-4000-8000-000000000001', 'slug' => 'slug-b'])
    ]),
];
$res = MigrationManifest::inspect(make_manifest_json($dupPublicIdRecords), $now);
verify($res['counts']['rejected'] === 2, 'Both duplicate public_id rows rejected');
verify($res['items'][0]['state'] === 'rejected', 'First row with dup public_id rejected');
verify($res['items'][1]['state'] === 'rejected', 'Second row with dup public_id rejected');

// =============================================================================
// 6. Animal Mapped Fields & Domain Consistency Rules
// =============================================================================

// 6.0 Genuine missing required mapped fields loop => needs_review
$requiredMappedKeys = [
    'public_id',
    'slug',
    'name',
    'species_code',
    'sex',
    'protection_status',
    'adoption_status',
    'application_status',
    'publication_status',
    'is_hall_of_fame',
];

foreach ($requiredMappedKeys as $missingKey) {
    $incompleteMapped = make_minimal_animal_mapped();
    unset($incompleteMapped[$missingKey]);
    $res = MigrationManifest::inspect(make_manifest_json([
        make_minimal_record(['mapped' => $incompleteMapped])
    ]), $now);
    verify(
        $res['items'][0]['state'] === 'needs_review',
        "Missing required mapped field '{$missingKey}' must result in needs_review"
    );
    verify(
        count($res['items'][0]['issues']) > 0,
        "Missing required mapped field '{$missingKey}' must record issue"
    );
}

// 6.0b Mapped as a sequential list (non-associative array) => rejected
$res = MigrationManifest::inspect(make_manifest_json([
    make_minimal_record(['mapped' => ['not', 'associative', 'object']])
]), $now);
verify($res['items'][0]['state'] === 'rejected', 'Mapped as list rejected');

// 6.1 Invalid field formats & values
$res = MigrationManifest::inspect(make_manifest_json([
    make_minimal_record(['mapped' => make_minimal_animal_mapped(['public_id' => '00000000-0000-4000-8000-00000000000A'])])
]), $now);
verify($res['items'][0]['state'] === 'rejected', 'Uppercase UUID public_id rejected');

$res = MigrationManifest::inspect(make_manifest_json([
    make_minimal_record(['mapped' => make_minimal_animal_mapped(['public_id' => 'NOT-A-UUID'])])
]), $now);
verify($res['items'][0]['state'] === 'rejected', 'Non-UUID public_id rejected');

$res = MigrationManifest::inspect(make_manifest_json([
    make_minimal_record(['mapped' => make_minimal_animal_mapped(['slug' => 'Uppercase-Slug'])])
]), $now);
verify($res['items'][0]['state'] === 'rejected', 'Uppercase slug rejected');

$res = MigrationManifest::inspect(make_manifest_json([
    make_minimal_record(['mapped' => make_minimal_animal_mapped(['name' => '   '])])
]), $now);
verify($res['items'][0]['state'] === 'rejected', 'Blank name rejected');

$res = MigrationManifest::inspect(make_manifest_json([
    make_minimal_record(['mapped' => make_minimal_animal_mapped(['species_code' => 'INVALID_SPECIES!'])])
]), $now);
verify($res['items'][0]['state'] === 'rejected', 'Malformed species_code rejected');

$res = MigrationManifest::inspect(make_manifest_json([
    make_minimal_record(['mapped' => make_minimal_animal_mapped(['sex' => 'other'])])
]), $now);
verify($res['items'][0]['state'] === 'rejected', 'Invalid sex enum rejected');

// 6.2 4 Animal::AXES validation
$res = MigrationManifest::inspect(make_manifest_json([
    make_minimal_record(['mapped' => make_minimal_animal_mapped(['protection_status' => 'alive'])])
]), $now);
verify($res['items'][0]['state'] === 'rejected', 'Invalid protection_status rejected');

$res = MigrationManifest::inspect(make_manifest_json([
    make_minimal_record(['mapped' => make_minimal_animal_mapped(['adoption_status' => 'fostered'])])
]), $now);
verify($res['items'][0]['state'] === 'rejected', 'Invalid adoption_status rejected');

$res = MigrationManifest::inspect(make_manifest_json([
    make_minimal_record(['mapped' => make_minimal_animal_mapped(['application_status' => 'pending'])])
]), $now);
verify($res['items'][0]['state'] === 'rejected', 'Invalid application_status rejected');

$res = MigrationManifest::inspect(make_manifest_json([
    make_minimal_record(['mapped' => make_minimal_animal_mapped(['publication_status' => 'live'])])
]), $now);
verify($res['items'][0]['state'] === 'rejected', 'Invalid publication_status rejected');

// 6.3 is_hall_of_fame must be strict boolean
$res = MigrationManifest::inspect(make_manifest_json([
    make_minimal_record(['mapped' => make_minimal_animal_mapped(['is_hall_of_fame' => 'true'])])
]), $now);
verify($res['items'][0]['state'] === 'rejected', 'String is_hall_of_fame rejected (must be boolean)');

// 6.4 Forbidden / mutable / unknown mapped fields
$res = MigrationManifest::inspect(make_manifest_json([
    make_minimal_record(['mapped' => make_minimal_animal_mapped(['version' => 1])])
]), $now);
verify($res['items'][0]['state'] === 'rejected', 'Mapped version field forbidden');

$res = MigrationManifest::inspect(make_manifest_json([
    make_minimal_record(['mapped' => make_minimal_animal_mapped(['deleted_at' => null])])
]), $now);
verify($res['items'][0]['state'] === 'rejected', 'Mapped deleted_at field forbidden');

$res = MigrationManifest::inspect(make_manifest_json([
    make_minimal_record(['mapped' => make_minimal_animal_mapped(['protection_changed_at' => '2026-01-01'])])
]), $now);
verify($res['items'][0]['state'] === 'rejected', 'Mapped *changed_at field forbidden');

$res = MigrationManifest::inspect(make_manifest_json([
    make_minimal_record(['mapped' => make_minimal_animal_mapped(['fixture_tab' => 'available'])])
]), $now);
verify($res['items'][0]['state'] === 'rejected', 'Unknown field fixture_tab forbidden');

$res = MigrationManifest::inspect(make_manifest_json([
    make_minimal_record(['mapped' => make_minimal_animal_mapped(['initial_active' => true])])
]), $now);
verify($res['items'][0]['state'] === 'rejected', 'Unknown field initial_active forbidden');

// 6.5 Domain consistency: birthdate vs precision
$res = MigrationManifest::inspect(make_manifest_json([
    make_minimal_record(['mapped' => make_minimal_animal_mapped(['birth_date' => '2020-05-10', 'birth_precision' => 'unknown'])])
]), $now);
verify($res['items'][0]['state'] === 'rejected', 'birth_date with precision=unknown rejected');

$res = MigrationManifest::inspect(make_manifest_json([
    make_minimal_record(['mapped' => make_minimal_animal_mapped(['birth_date' => null, 'birth_precision' => 'exact'])])
]), $now);
verify($res['items'][0]['state'] === 'rejected', 'null birth_date with precision=exact rejected');

$res = MigrationManifest::inspect(make_manifest_json([
    make_minimal_record(['mapped' => make_minimal_animal_mapped(['birth_date' => '2020-05-10', 'birth_precision' => 'year'])])
]), $now);
verify($res['items'][0]['state'] === 'rejected', 'precision=year must use 01-01');

$res = MigrationManifest::inspect(make_manifest_json([
    make_minimal_record(['mapped' => make_minimal_animal_mapped(['birth_date' => '2020-05-10', 'birth_precision' => 'month'])])
]), $now);
verify($res['items'][0]['state'] === 'rejected', 'precision=month must use 01 day');

// 6.6 Domain consistency: age_observed vs age_observed_on
$res = MigrationManifest::inspect(make_manifest_json([
    make_minimal_record(['mapped' => make_minimal_animal_mapped(['age_observed_months' => 24, 'age_observed_on' => null])])
]), $now);
verify($res['items'][0]['state'] === 'rejected', 'age_observed_months without date rejected');

$res = MigrationManifest::inspect(make_manifest_json([
    make_minimal_record(['mapped' => make_minimal_animal_mapped(['age_observed_months' => null, 'age_observed_on' => '2026-01-01'])])
]), $now);
verify($res['items'][0]['state'] === 'rejected', 'age_observed_on without months rejected');

// 6.7 Domain consistency: weight
$res = MigrationManifest::inspect(make_manifest_json([
    make_minimal_record(['mapped' => make_minimal_animal_mapped(['weight_kg' => -3.5])])
]), $now);
verify($res['items'][0]['state'] === 'rejected', 'Negative weight rejected');

$res = MigrationManifest::inspect(make_manifest_json([
    make_minimal_record(['mapped' => make_minimal_animal_mapped(['weight_kg' => 0])])
]), $now);
verify($res['items'][0]['state'] === 'rejected', 'Zero weight rejected');

// 6.8 Domain consistency: deceased animal cannot be published
$res = MigrationManifest::inspect(make_manifest_json([
    make_minimal_record(['mapped' => make_minimal_animal_mapped([
        'protection_status' => 'deceased',
        'publication_status' => 'published',
    ])])
]), $now);
verify($res['items'][0]['state'] === 'rejected', 'Deceased animal with published status rejected');

// 6.9 Domain consistency: future dates rejected
$res = MigrationManifest::inspect(make_manifest_json([
    make_minimal_record(['mapped' => make_minimal_animal_mapped(['birth_date' => '2099-01-01', 'birth_precision' => 'exact'])])
]), $now);
verify($res['items'][0]['state'] === 'rejected', 'Future birth_date rejected');

$res = MigrationManifest::inspect(make_manifest_json([
    make_minimal_record(['mapped' => make_minimal_animal_mapped(['rescue_date' => '2099-01-01'])])
]), $now);
verify($res['items'][0]['state'] === 'rejected', 'Future rescue_date rejected');

// =============================================================================
// 7. Full 25-Row Synthetic Trial Manifest (fixtures/migration/trial-v1.json)
// =============================================================================

$trialV1Path = __DIR__ . '/../../fixtures/migration/trial-v1.json';
verify(file_exists($trialV1Path), 'fixtures/migration/trial-v1.json exists');
$trialJson = file_get_contents($trialV1Path);
verify($trialJson !== false && strlen($trialJson) > 0, 'trial-v1.json is readable');

$trialReport = MigrationManifest::inspect($trialJson, $now);

verify($trialReport['manifest_sha256'] === hash('sha256', $trialJson), 'trial-v1.json SHA-256 matches exactly');
verify($trialReport['counts']['total'] === 25, 'trial-v1.json total count is 25');
verify($trialReport['counts']['ready'] === 25, 'trial-v1.json ready count is 25');
verify($trialReport['counts']['needs_review'] === 0, 'trial-v1.json needs_review count is 0');
verify($trialReport['counts']['rejected'] === 0, 'trial-v1.json rejected count is 0');
verify(count($trialReport['items']) === 25, 'trial-v1.json items count is 25');

foreach ($trialReport['items'] as $idx => $item) {
    verify($item['index'] === $idx, "Item index matches $idx");
    verify($item['state'] === 'ready', "Item $idx is ready");
    verify($item['issues'] === [], "Item $idx has no issues");
    verify(is_array($item['projection']), "Item $idx projection is populated");
    verify(isset($item['projection']['public_id']), "Item $idx projection has public_id");
    verify(isset($item['projection']['slug']), "Item $idx projection has slug");
    verify(isset($item['projection']['name']), "Item $idx projection has name");
    verify(isset($item['projection']['species_code']), "Item $idx projection has species_code");
}

echo "{$assertions} migration manifest contract assertions passed\n";
