<?php
declare(strict_types=1);
namespace Weact;

/** Pure checks for the bounded collection importer; no WordPress or I/O. */
final class CollectionGuard
{
    public static function assertVersion(array $current,int $checkedRevision): void
    {
        if($checkedRevision<1 || !array_key_exists('deleted_at',$current) || $current['deleted_at']!==null
            || !self::sameId($current['version']??null,$checkedRevision)) {
            throw new \RuntimeException('Collection guard refused: record revision changed');
        }
    }

    /** All fields and scalar types must match; associative key order is irrelevant.
     * Lists retain their order and encoded raw_fields JSON remains an exact string. */
    public static function assertReceipt(array $actual,array $expected): void
    {
        if($actual===[] || $expected===[] || self::ordered($actual)!==self::ordered($expected)) {
            throw new \RuntimeException('Collection guard refused: receipt changed');
        }
    }

    /** record.animal_id is the checked Repository ID added to the validated plan.
     * The observation URL is canonical; the optional top-level URL must agree. */
    public static function assertSource(array $receipt,array $record,int $batchId,string $mappingStatus): void
    {
        $animalId=$record['animal_id']??null;
        $url=$record['observation']['source_url']??null;
        $key=$record['source_key']??null;
        $observed=$record['observed_at']??null;
        if(!is_int($animalId) || $animalId<1 || $batchId<1
            || ($record['source_system']??null)!=='weact_public'
            || !is_string($key) || !preg_match('/^board:(11|20|21|13):[1-9][0-9]*$/D',$key)
            || !is_string($url) || $url==='' || !is_string($observed) || $observed===''
            || (array_key_exists('source_url',$record) && $record['source_url']!==$url)
            || !in_array($mappingStatus,['unmapped','mapped','needs_review','excluded'],true)) {
            throw new \RuntimeException('Collection guard refused: invalid source expectation');
        }
        $expected=['source_system'=>'weact_public','source_key'=>$key,'source_url'=>$url,
            'observed_at'=>$observed,'entity_kind'=>'animal','content_id'=>null,'mapping_status'=>$mappingStatus];
        foreach($expected as$field=>$value) {
            if(!array_key_exists($field,$receipt) || $receipt[$field]!==$value) {
                throw new \RuntimeException('Collection guard refused: source identity changed');
            }
        }
        if(!self::sameId($receipt['animal_id']??null,$animalId) || !self::sameId($receipt['batch_id']??null,$batchId)) {
            throw new \RuntimeException('Collection guard refused: source owner changed');
        }
    }

    /** A false write result can mean unchanged. Exact read-back is mandatory.
     * Callbacks own WP-specific error checks; their details never escape here. */
    public static function persistedOption(string $key,array $value,callable $write,callable $read): void
    {
        try {
            $write($key,$value);
            $persisted=$read($key);
        } catch (\Throwable $e) {
            throw new \RuntimeException('Collection guard refused: option persistence failed');
        }
        if($persisted!==$value) {
            throw new \RuntimeException('Collection guard refused: option persistence failed');
        }
    }

    /** wpdb may return integer columns as canonical decimal strings. */
    private static function sameId($actual,int $expected): bool
    {
        return $expected>0 && ($actual===$expected || (is_string($actual) && $actual===(string)$expected));
    }

    private static function ordered(array $row): array
    {
        if(!array_is_list($row))ksort($row,SORT_STRING);
        foreach($row as$key=>$value)if(is_array($value))$row[$key]=self::ordered($value);
        return $row;
    }
}
