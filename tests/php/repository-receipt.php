<?php
declare(strict_types=1);

if (!defined('ARRAY_A')) {
    define('ARRAY_A', 'ARRAY_A');
}

if (!function_exists('wp_generate_uuid4')) {
    function wp_generate_uuid4(): string {
        $data = random_bytes(16);
        $data[6] = chr(ord($data[6]) & 0x0f | 0x40);
        $data[8] = chr(ord($data[8]) & 0x3f | 0x80);
        return vsprintf('%s%s-%s-%s-%s-%s%s%s', str_split(bin2hex($data), 4));
    }
}

require_once __DIR__ . '/../../wp-content/plugins/weact-core/src/Animal.php';
require_once __DIR__ . '/../../wp-content/plugins/weact-core/src/Policy.php';
require_once __DIR__ . '/../../wp-content/plugins/weact-core/src/ExternalVideo.php';
require_once __DIR__ . '/../../wp-content/plugins/weact-core/src/Repository.php';

use Weact\Repository;
use Weact\Conflict;

final class CustomReceiptException extends \RuntimeException {}

$assertions = 0;
function verify(bool $condition, string $message): void {
    global $assertions;
    $assertions++;
    if (!$condition) {
        throw new \RuntimeException("Assertion failed: {$message}");
    }
}

/**
 * Fake WordPress DB ($wpdb) with transaction management,
 * state snapshots, and multi-table rollback tracking.
 */
class MockWpdb {
    public string $prefix = 'test_wp_';
    public int $insert_id = 0;
    public ?string $last_error = null;

    public bool $inTransaction = false;
    public array $txLog = [];

    public array $tables = [];
    public array $autoInc = [];

    // Diagnostic hooks
    public bool $simulateMissingReadOnSecondCall = false;
    public int $getRowCallCount = 0;

    private ?array $snapshotTables = null;
    private ?array $snapshotAutoInc = null;

    public function __construct() {
        $p = $this->prefix . 'weact_';
        $this->tables = [
            $p . 'species' => [
                ['id' => 1, 'code' => 'dog', 'name' => '개', 'active' => 1],
                ['id' => 2, 'code' => 'cat', 'name' => '고양이', 'active' => 1],
            ],
            $p . 'animals' => [],
            $p . 'animal_state_events' => [],
            $p . 'external_links' => [],
            $p . 'animal_media' => [],
            $p . 'media_assets' => [],
            // Fake-only transaction observer table
            'test_wp_fixture_receipts' => [],
        ];
        $this->autoInc = [
            $p . 'species' => 2,
            $p . 'animals' => 0,
            $p . 'animal_state_events' => 0,
            $p . 'external_links' => 0,
            'test_wp_fixture_receipts' => 0,
        ];
    }

    public function query(string $sql) {
        $trimmed = trim($sql);
        if ($trimmed === 'START TRANSACTION') {
            if ($this->inTransaction) {
                throw new \RuntimeException('Nested transaction attempted in MockWpdb');
            }
            $this->inTransaction = true;
            // Take deep snapshot of current table data and auto-increments
            $this->snapshotTables = $this->tables;
            $this->snapshotAutoInc = $this->autoInc;
            $this->txLog[] = 'START TRANSACTION';
            return true;
        }
        if ($trimmed === 'COMMIT') {
            if (!$this->inTransaction) {
                throw new \RuntimeException('COMMIT called outside active transaction');
            }
            $this->inTransaction = false;
            $this->snapshotTables = null;
            $this->snapshotAutoInc = null;
            $this->txLog[] = 'COMMIT';
            return true;
        }
        if ($trimmed === 'ROLLBACK') {
            if ($this->inTransaction && $this->snapshotTables !== null) {
                $this->tables = $this->snapshotTables;
                $this->autoInc = $this->snapshotAutoInc;
            }
            $this->snapshotTables = null;
            $this->snapshotAutoInc = null;
            $this->inTransaction = false;
            $this->txLog[] = 'ROLLBACK';
            return true;
        }
        $this->txLog[] = $trimmed;
        return true;
    }

    public function insert(string $table, array $data) {
        if (!isset($this->tables[$table])) {
            $this->tables[$table] = [];
            $this->autoInc[$table] = 0;
        }
        $this->autoInc[$table] = ($this->autoInc[$table] ?? 0) + 1;
        $id = $this->autoInc[$table];
        $row = $data;
        if (!isset($row['id'])) {
            $row['id'] = $id;
        }
        $this->insert_id = (int)$row['id'];
        $this->tables[$table][] = $row;
        $this->txLog[] = "INSERT {$table}";
        return 1;
    }

    public function update(string $table, array $data, array $where) {
        if (!isset($this->tables[$table])) {
            return false;
        }
        $updated = 0;
        foreach ($this->tables[$table] as &$row) {
            $match = true;
            foreach ($where as $wKey => $wVal) {
                if (!isset($row[$wKey]) || (string)$row[$wKey] !== (string)$wVal) {
                    $match = false;
                    break;
                }
            }
            if ($match) {
                $row = array_replace($row, $data);
                $updated++;
            }
        }
        unset($row);
        $this->txLog[] = "UPDATE {$table}";
        return $updated > 0 ? $updated : 1;
    }

    public function delete(string $table, array $where) {
        if (!isset($this->tables[$table])) {
            return 1;
        }
        $this->tables[$table] = array_values(array_filter($this->tables[$table], function($row) use ($where) {
            foreach ($where as $wKey => $wVal) {
                if (isset($row[$wKey]) && (string)$row[$wKey] === (string)$wVal) {
                    return false;
                }
            }
            return true;
        }));
        $this->txLog[] = "DELETE {$table}";
        return 1;
    }

    public function prepare(string $sql, ...$args): string {
        if (count($args) === 1 && is_array($args[0])) {
            $args = $args[0];
        }
        foreach ($args as $arg) {
            $sql = preg_replace('/%[dsf]/', is_numeric($arg) ? (string)$arg : "'" . addslashes((string)$arg) . "'", $sql, 1);
        }
        return $sql;
    }

    public function get_var(string $sql) {
        $p = $this->prefix . 'weact_';
        if (preg_match("/SELECT id FROM {$p}species WHERE code='([^']+)' AND active=1/i", $sql, $m)) {
            $code = $m[1];
            foreach ($this->tables[$p . 'species'] ?? [] as $species) {
                if ($species['code'] === $code && !empty($species['active'])) {
                    return (int)$species['id'];
                }
            }
            return null;
        }
        if (str_contains($sql, "SELECT COUNT(*) FROM {$p}animal_media")) {
            return 0;
        }
        return null;
    }

    public function get_row(string $sql, string $output_type = ARRAY_A) {
        $p = $this->prefix . 'weact_';
        if (preg_match("/SELECT a\.\*,s\.code species_code FROM {$p}animals a JOIN {$p}species s ON s\.id=a\.species_id WHERE a\.public_id='([^']+)'/i", $sql, $m)) {
            $uuid = $m[1];
            $this->getRowCallCount++;
            if ($this->simulateMissingReadOnSecondCall && $this->getRowCallCount === 2) {
                return null;
            }
            foreach ($this->tables[$p . 'animals'] ?? [] as $animal) {
                if (($animal['public_id'] ?? null) === $uuid) {
                    $speciesCode = null;
                    foreach ($this->tables[$p . 'species'] ?? [] as $sp) {
                        if ($sp['id'] === (int)$animal['species_id']) {
                            $speciesCode = $sp['code'];
                            break;
                        }
                    }
                    $row = $animal;
                    $row['species_code'] = $speciesCode;
                    return $row;
                }
            }
            return null;
        }
        return null;
    }
}

// Fake-only transaction observer receipt table
$receiptTable = 'test_wp_fixture_receipts';

// =============================================================================
// Section 1: CREATE with beforeCommit callback
// =============================================================================
$db = new MockWpdb();
$repo = new Repository($db);

$createInput = [
    'name' => '합성 구조견 1호',
    'species_code' => 'dog',
    'sex' => 'male',
];

$callbackRan = false;
$receivedAnimal = null;
$callbackInTransaction = false;
$commitSeenBeforeCallback = true;

$createCallback = function(array $saved) use (&$callbackRan, &$receivedAnimal, &$callbackInTransaction, &$commitSeenBeforeCallback, $db) {
    $callbackRan = true;
    $receivedAnimal = $saved;
    $callbackInTransaction = $db->inTransaction;
    $commitSeenBeforeCallback = in_array('COMMIT', $db->txLog, true);
};

$savedAnimal = $repo->save($createInput, 'operator', 'tester-actor', null, '', $createCallback);

verify($callbackRan, 'Create beforeCommit callback must be invoked before commit');
verify($callbackInTransaction, 'Create callback must execute while transaction is active');
verify(!$commitSeenBeforeCallback, 'Create callback must execute before COMMIT');
verify(is_array($receivedAnimal), 'Callback receives saved animal array');
verify(isset($receivedAnimal['public_id']) && is_string($receivedAnimal['public_id']), 'Callback sees stored public_id');
verify(preg_match('/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/Di', $receivedAnimal['public_id']) === 1, 'Callback public_id is RFC UUID');
verify($receivedAnimal['version'] === 1, 'Callback sees version 1 for new animal');
verify(isset($receivedAnimal['slug']) && str_starts_with($receivedAnimal['slug'], 'animal-'), 'Callback sees stored slug');
verify($receivedAnimal['name'] === '합성 구조견 1호', 'Callback sees stored name');
verify($savedAnimal['public_id'] === $receivedAnimal['public_id'], 'save() returns same record as callback received');
verify(!$db->inTransaction, 'Transaction is closed after save() completion');
verify(in_array('COMMIT', $db->txLog, true), 'COMMIT executed after callback');

// =============================================================================
// Section 2: UPDATE with beforeCommit callback
// =============================================================================
$updateInput = [
    'public_id' => $savedAnimal['public_id'],
    'slug' => $savedAnimal['slug'],
    'name' => '합성 구조견 1호 (이름 수정)',
    'species_code' => 'dog',
    'sex' => 'male',
];

$updateCallbackRan = false;
$updateReceivedAnimal = null;
$updateInTransaction = false;

$updateCallback = function(array $saved) use (&$updateCallbackRan, &$updateReceivedAnimal, &$updateInTransaction, $db) {
    $updateCallbackRan = true;
    $updateReceivedAnimal = $saved;
    $updateInTransaction = $db->inTransaction;
    verify(!in_array('COMMIT', array_slice($db->txLog, -1), true), 'Update callback must execute before COMMIT');
};

$updatedAnimal = $repo->save($updateInput, 'operator', 'tester-actor', 1, 'rename', $updateCallback);

verify($updateCallbackRan, 'Update beforeCommit callback must be invoked');
verify($updateInTransaction, 'Update callback must execute while transaction is active');
verify($updateReceivedAnimal['version'] === 2, 'Update callback sees version 2');
verify($updateReceivedAnimal['name'] === '합성 구조견 1호 (이름 수정)', 'Update callback sees updated name');
verify($updatedAnimal['version'] === 2, 'save() returns version 2 animal');
verify(!$db->inTransaction, 'Transaction closed after update commit');

// =============================================================================
// Section 3: Callback writes receipt under same transaction
// =============================================================================
$initialReceiptCount = count($db->tables[$receiptTable]);

$createWithReceiptInput = [
    'name' => '합성 고양이 영수증 연계',
    'species_code' => 'cat',
    'sex' => 'female',
];

$receiptWritten = false;
$receiptCallback = function(array $saved) use ($db, $receiptTable, &$receiptWritten) {
    verify($db->inTransaction, 'Receipt write occurs inside active transaction');
    $db->insert($receiptTable, [
        'public_id' => $saved['public_id'],
        'animal_id' => $saved['id'],
        'version' => $saved['version'],
        'snapshot_sha256' => hash('sha256', json_encode($saved)),
    ]);
    $receiptWritten = true;
};

$savedWithReceipt = $repo->save($createWithReceiptInput, 'operator', 'receipt-actor', null, '', $receiptCallback);

verify($receiptWritten, 'Receipt was inserted inside callback');
verify(!$db->inTransaction, 'Transaction committed');
verify(count($db->tables[$receiptTable]) === $initialReceiptCount + 1, 'Receipt table contains newly inserted record');

$lastReceipt = end($db->tables[$receiptTable]);
verify($lastReceipt['public_id'] === $savedWithReceipt['public_id'], 'Receipt public_id matches saved animal');
verify($lastReceipt['animal_id'] === $savedWithReceipt['id'], 'Receipt animal_id matches saved animal');
verify($lastReceipt['version'] === 1, 'Receipt version is 1');
verify($lastReceipt['snapshot_sha256'] === hash('sha256', json_encode($savedWithReceipt)), 'Receipt SHA256 snapshot matches');

// =============================================================================
// Section 4: Callback throw after receipt write causes atomic rollback (CREATE)
// =============================================================================
$animalCountBefore = count($db->tables[$db->prefix . 'weact_animals']);
$eventCountBefore = count($db->tables[$db->prefix . 'weact_animal_state_events']);
$receiptCountBefore = count($db->tables[$receiptTable]);

$createRollbackInput = [
    'name' => '합성 롤백 대상 개체',
    'species_code' => 'dog',
    'sex' => 'female',
];

$throwCallbackReached = false;
$exceptionCaught = false;

$failingCallback = function(array $saved) use ($db, $receiptTable, &$throwCallbackReached) {
    $throwCallbackReached = true;
    // Insert receipt record under transaction before throwing
    $db->insert($receiptTable, [
        'public_id' => $saved['public_id'],
        'animal_id' => $saved['id'],
        'version' => $saved['version'],
        'snapshot_sha256' => hash('sha256', json_encode($saved)),
    ]);
    throw new CustomReceiptException('Receipt ledger write simulated failure');
};

try {
    $repo->save($createRollbackInput, 'operator', 'actor-fail', null, '', $failingCallback);
} catch (CustomReceiptException $e) {
    $exceptionCaught = true;
    verify($e->getMessage() === 'Receipt ledger write simulated failure', 'Custom exception message preserved');
}

verify($throwCallbackReached, 'Callback was reached and wrote receipt before throwing');
verify($exceptionCaught, 'Callback exception propagated out of save() without being swallowed');
verify(!$db->inTransaction, 'Transaction must be closed after rollback');
verify(end($db->txLog) === 'ROLLBACK', 'Last transaction operation was ROLLBACK');
verify(count($db->tables[$db->prefix . 'weact_animals']) === $animalCountBefore, 'Animals table rolled back (no uncommitted animal)');
verify(count($db->tables[$db->prefix . 'weact_animal_state_events']) === $eventCountBefore, 'Events table rolled back');
verify(count($db->tables[$receiptTable]) === $receiptCountBefore, 'Receipt table rolled back (receipt row unwritten)');

// =============================================================================
// Section 5: Callback throw after receipt write causes atomic rollback (UPDATE)
// =============================================================================
$animalCountBeforeUpdate = count($db->tables[$db->prefix . 'weact_animals']);
$receiptCountBeforeUpdate = count($db->tables[$receiptTable]);

$updateRollbackInput = [
    'public_id' => $savedWithReceipt['public_id'],
    'slug' => $savedWithReceipt['slug'],
    'name' => '합성 고양이 롤백 시도 이름',
    'species_code' => 'cat',
    'sex' => 'female',
];

$updateThrowReached = false;
$updateExceptionCaught = false;

$failingUpdateCallback = function(array $saved) use ($db, $receiptTable, &$updateThrowReached) {
    $updateThrowReached = true;
    $db->insert($receiptTable, [
        'public_id' => $saved['public_id'],
        'animal_id' => $saved['id'],
        'version' => $saved['version'],
        'snapshot_sha256' => hash('sha256', json_encode($saved)),
    ]);
    throw new CustomReceiptException('Update receipt simulated failure');
};

try {
    $repo->save($updateRollbackInput, 'operator', 'actor-fail', 1, 'fail update', $failingUpdateCallback);
} catch (CustomReceiptException $e) {
    $updateExceptionCaught = true;
}

verify($updateThrowReached, 'Update callback reached before throwing');
verify($updateExceptionCaught, 'Update callback exception propagated');
verify(!$db->inTransaction, 'Transaction closed after update rollback');
verify(end($db->txLog) === 'ROLLBACK', 'Transaction rolled back on update failure');

// Verify existing animal retained version 1 and original name
$rolledBackAnimal = $repo->get($savedWithReceipt['public_id']);
verify($rolledBackAnimal['version'] === 1, 'Animal version remained 1 after update rollback');
verify($rolledBackAnimal['name'] === '합성 고양이 영수증 연계', 'Animal name restored to original version 1');
verify(count($db->tables[$receiptTable]) === $receiptCountBeforeUpdate, 'Receipt table restored without update receipt');

// =============================================================================
// Section 6: No callback preserves existing behavior (default & explicit null)
// =============================================================================
$noCallbackInput1 = [
    'name' => '콜백 생략 개체 1',
    'species_code' => 'dog',
    'sex' => 'unknown',
];
// Calling save with 5 arguments (default parameter)
$savedNoCallback1 = $repo->save($noCallbackInput1, 'operator', 'actor-compat', null, '');
verify(isset($savedNoCallback1['public_id']), '5-argument save succeeds with default $beforeCommit = null');
verify($savedNoCallback1['version'] === 1, 'Version is 1');
verify(!$db->inTransaction, 'Transaction committed');

$noCallbackInput2 = [
    'name' => '콜백 명시적 null 개체 2',
    'species_code' => 'cat',
    'sex' => 'unknown',
];
// Calling save with 6 arguments ($beforeCommit = null explicitly)
$savedNoCallback2 = $repo->save($noCallbackInput2, 'operator', 'actor-compat', null, '', null);
verify(isset($savedNoCallback2['public_id']), '6-argument save succeeds with explicit null');
verify($savedNoCallback2['version'] === 1, 'Version is 1');
verify(!$db->inTransaction, 'Transaction committed');

// =============================================================================
// Section 7: Failed domain validation never invokes callback
// =============================================================================
$unreachedCallbackRan = false;
$unreachedCallback = function() use (&$unreachedCallbackRan) {
    $unreachedCallbackRan = true;
};

// Case 7.1: Invalid species
try {
    $repo->save([
        'name' => '잘못된 종',
        'species_code' => 'nonexistent_species',
        'sex' => 'male',
    ], 'operator', 'actor-test', null, '', $unreachedCallback);
    throw new \RuntimeException('Expected failure on unknown species');
} catch (\DomainException $expected) {}
verify(!$unreachedCallbackRan, 'Callback must never run on unknown species rejection');

// Case 7.2: Version conflict
try {
    $repo->save([
        'public_id' => $savedNoCallback1['public_id'],
        'slug' => $savedNoCallback1['slug'],
        'name' => '충돌 시도',
        'species_code' => 'dog',
        'sex' => 'unknown',
    ], 'operator', 'actor-test', 999, 'wrong version', $unreachedCallback);
    throw new \RuntimeException('Expected Conflict exception');
} catch (Conflict $expected) {}
verify(!$unreachedCallbackRan, 'Callback must never run on version conflict');

// Case 7.3: Forbidden role
try {
    $repo->save([
        'name' => '권한 없음',
        'species_code' => 'dog',
        'sex' => 'unknown',
    ], 'guest', 'actor-guest', null, '', $unreachedCallback);
    throw new \RuntimeException('Expected DomainException on unauthorized role');
} catch (\DomainException $expected) {}
verify(!$unreachedCallbackRan, 'Callback must never run on unauthorized role');

// =============================================================================
// Section 8: Different callback exception types must propagate unswallowed
// =============================================================================
$logicExceptionCaught = false;
try {
    $repo->save([
        'name' => '로직 예외 테스트',
        'species_code' => 'dog',
        'sex' => 'male',
    ], 'operator', 'actor-test', null, '', function() {
        throw new \LogicException('Unswallowed logic exception');
    });
} catch (\LogicException $e) {
    $logicExceptionCaught = true;
    verify($e->getMessage() === 'Unswallowed logic exception', 'LogicException preserved intact');
}
verify($logicExceptionCaught, 'LogicException in callback propagated');

// =============================================================================
// Section 9: Signature & Reflection contract inspection
// =============================================================================
$method = new \ReflectionMethod(Repository::class, 'save');
$params = $method->getParameters();
verify(count($params) >= 6, 'Repository::save must declare 6 parameters');
$beforeCommitParam = $params[5] ?? null;
verify($beforeCommitParam !== null, '6th parameter exists');
verify($beforeCommitParam->getName() === 'beforeCommit', '6th parameter is named beforeCommit');
verify($beforeCommitParam->allowsNull(), '6th parameter beforeCommit allows null');
verify($beforeCommitParam->isDefaultValueAvailable(), '6th parameter beforeCommit has default value');
verify($beforeCommitParam->getDefaultValue() === null, '6th parameter beforeCommit default value is null');

// =============================================================================
// Section 10: Missing final saved projection regression (null get after write)
// =============================================================================
$missingReadAnimalUuid = '00000000-0000-4000-8000-000000000099';
$missingReadCalled = false;
$missingReadExceptionCaught = false;

$db->getRowCallCount = 0;
$db->simulateMissingReadOnSecondCall = true;

try {
    $repo->save([
        'public_id' => $missingReadAnimalUuid,
        'name' => '최종 읽기 실패 개체',
        'species_code' => 'dog',
        'sex' => 'unknown',
    ], 'operator', 'actor-fail-read', null, '', function() use (&$missingReadCalled) {
        $missingReadCalled = true;
    });
    throw new \RuntimeException('Expected Saved record query failed exception');
} catch (\RuntimeException $e) {
    $missingReadExceptionCaught = true;
    verify($e->getMessage() === 'Saved record query failed', 'Missing final read produces Saved record query failed');
} finally {
    $db->simulateMissingReadOnSecondCall = false;
    $db->getRowCallCount = 0;
}

verify($missingReadExceptionCaught, 'Saved record query failed exception caught');
verify(!$missingReadCalled, 'Callback must never be called if final read fails');
verify(!$db->inTransaction, 'Transaction closed after final read rollback');
verify(end($db->txLog) === 'ROLLBACK', 'Transaction was rolled back');
verify($repo->get($missingReadAnimalUuid) === null, 'No stale entity persisted after final read failure');

echo "repository receipt contract assertions passed: {$assertions} assertions\n";
