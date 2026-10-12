<?php
declare(strict_types=1);
namespace Weact;

/** Read-only collection dry-run: orphanPlan cross-checked against the
 * scoped S3 inventory. Never deletes; physical apply lives in
 * GarbageCollector (root-owned) with DB locking and plan-hash checks. */
final class Collector
{
    private $db;
    private Storage $storage;
    private Maintenance $maintenance;
    private string $prefix;
    public function __construct($db, Storage $storage, Maintenance $maintenance)
    {
        if (!preg_match('/^[a-zA-Z0-9_]+$/D', $db->prefix)) {
            throw new \DomainException('Unsafe table prefix');
        }
        $this->db = $db; $this->storage = $storage;
        $this->maintenance = $maintenance;
        $this->prefix = $db->prefix . 'weact_';
    }
    public function report(int $limit = 100, int $maxPages = 50): array
    {
        if ($limit < 1 || $limit > 100) {
            throw new \DomainException('Report limit must be 1 to 100');
        }
        if ($maxPages < 1 || $maxPages > 1000) {
            throw new \DomainException('Report page bound must be 1 to 1000');
        }
        $plan = $this->maintenance->orphanPlan($limit);
        $query = function (string $sql): array {
            $rows = $this->db->get_col($sql);
            if ($rows === null || $this->db->last_error) {
                throw new \RuntimeException('Collector manifest query failed');
            }
            return $rows;
        };
        $registered = ['derivatives' => [], 'originals' => [], 'staging' => []];
        foreach ($query("SELECT object_key FROM {$this->prefix}media_variants") as $k) {
            $registered['derivatives'][$k] = true;
        }
        foreach ($query("SELECT original_key FROM {$this->prefix}media_assets") as $k) {
            $registered['originals'][$k] = true;
        }
        foreach ($query("SELECT staging_key FROM {$this->prefix}upload_sessions") as $k) {
            $registered['staging'][$k] = true;
        }
        $inventory = []; $incomplete = [];
        foreach (['derivatives', 'originals', 'staging'] as $kind) {
            $inventory[$kind] = [];
            $token = null;
            $seenTokens=[];
            $done = false;
            for ($page = 0; $page < $maxPages && !$done; $page++) {
                $result = $this->storage->inventory($kind, $kind . '/', 100, $token);
                foreach ($result['items'] as $item) {
                    $inventory[$kind][$item['key']] = $item['last_modified'];
                }
                $done = !$result['truncated'];
                $token = $result['next_token'];
                if(!$done){if(!is_string($token) || $token==='' || isset($seenTokens[$token]))throw new \RuntimeException('Inventory continuation stalled');$seenTokens[$token]=true;}
            }
            if (!$done) { $incomplete[] = $kind; }
        }
        $report = self::evaluate($plan, $registered, $inventory,
            new \DateTimeImmutable('now', new \DateTimeZone('UTC')));
        $report['incomplete_kinds'] = $incomplete;
        $report['partial'] = count($incomplete) > 0;
        return $report;
    }
    public static function evaluate(array $plan, array $registered,
        array $inventory, \DateTimeImmutable $now): array
    {
        $grace = $now->sub(new \DateInterval('P7D'));
        $candidates = []; $skipped = []; $missing = [];
        foreach ([['derivatives', $plan['derivatives'] ?? []],
                  ['staging', $plan['staging'] ?? []]] as [$kind, $rows]) {
            foreach ($rows as $row) {
                $key = $row['key'];
                $lastModified = $inventory[$kind][$key] ?? null;
                if ($lastModified === null) {
                    $missing[] = ['kind' => $kind, 'key' => $key];
                    continue;
                }
                $at=(new \DateTimeImmutable('@'.Storage::lastModifiedEpoch($lastModified)))->setTimezone(new \DateTimeZone('UTC'));
                $entry = ['kind' => $kind, 'key' => $key,
                          'last_modified' => $lastModified];
                if ($at <= $grace) { $candidates[] = $entry; }
                else { $skipped[] = $entry; }
            }
        }
        $unknowns = ['derivatives' => [], 'originals' => [], 'staging' => []];
        foreach ($inventory as $kind => $objects) {
            foreach ($objects as $key => $lastModified) {
                if (!isset($registered[$kind][$key])) {
                    $unknowns[$kind][] = $key;
                }
            }
        }
        return ['dry_run' => true, 'grace_days' => 7,
            'generated_at' => $now->format('c'),
            'candidates' => $candidates, 'skipped_recent' => $skipped,
            'missing' => $missing, 'unknowns' => $unknowns,
            'original_retention' => 'preserved',
            'apply' => 'GarbageCollector (separate, plan-hash + row locks)'];
    }
}
