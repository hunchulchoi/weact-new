<?php
declare(strict_types=1);
namespace Weact;
require_once __DIR__.'/NativeSearchIndexRecord.php';

/** Bounded memory-only index storage contract, without serving authority.
 * Incoming records are reconstructed through NativeSearchIndexRecord before
 * atomic replacement. Previously returned generations remain caller values. */
final class NativeSearchIndexSnapshot
{
    private const RECORD_KEYS=['id','document','sourceDigest','snapshotDigest','planDigest','titleTokens','summaryTokens','bodyTokens','titleTerms','summaryTerms','bodyTerms','recordDigest'];
    private const MAX_RECORDS=1000;
    private const MAX_BYTES=16777216;
    private array $state;

    public function __construct() {$this->state=self::build([]);}
    private static function fail(): never {throw new \RuntimeException('Search index snapshot unavailable');}
    private static function encode(array $value): string
    {
        try{return json_encode($value,JSON_UNESCAPED_UNICODE|JSON_UNESCAPED_SLASHES|JSON_THROW_ON_ERROR);}catch(\Throwable $error){self::fail();}
    }
    private static function id($value): bool
    {
        return is_string($value)&&strlen($value)<=44&&(preg_match('/^content:[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/D',$value)===1
            ||in_array($value,['page:about','page:volunteer','page:donate','page:stories'],true));
    }
    /** Decode the already verified canonical record to sever nested PHP refs.
     * This is value isolation, not a new normalization of source documents. */
    private static function record($value): array
    {
        if(!is_array($value)||array_keys($value)!==self::RECORD_KEYS)self::fail();
        $plan=['document'=>$value['document'],'sourceDigest'=>$value['sourceDigest'],'snapshotDigest'=>$value['snapshotDigest'],
            'titleTokens'=>$value['titleTokens'],'summaryTokens'=>$value['summaryTokens'],'bodyTokens'=>$value['bodyTokens'],'planDigest'=>$value['planDigest']];
        try{
            $canonical=NativeSearchIndexRecord::fromPlan($plan);
            if($canonical!==$value||!self::id($canonical['id']))self::fail();
            return json_decode(self::encode($canonical),true,32,JSON_THROW_ON_ERROR);
        }catch(\Throwable $error){self::fail();}
    }
    private static function records(array $values): array
    {
        if(!array_is_list($values)||count($values)>self::MAX_RECORDS)self::fail();$records=[];$bytes=0;
        foreach($values as$value){$record=self::record($value);$id=$record['id'];if(isset($records[$id]))self::fail();
            $bytes+=strlen(self::encode($record));if($bytes>self::MAX_BYTES)self::fail();$records[$id]=$record;
        }return $records;
    }
    /** No commit until complete count, byte budget and generation are verified. */
    private static function build(array $records): array
    {
        if(count($records)>self::MAX_RECORDS)self::fail();ksort($records,SORT_STRING);$bytes=0;
        $hash=hash_init('sha256');hash_update($hash,"native-search-memory-v1\n");
        foreach($records as$id=>$record){$bytes+=strlen(self::encode($record));if($bytes>self::MAX_BYTES)self::fail();
            hash_update($hash,$id."\0".$record['recordDigest']."\n");
        }
        return ['generation'=>hash_final($hash),'recordCount'=>count($records),'totalBytes'=>$bytes,'records'=>array_values($records)];
    }
    public function snapshot(): array {return $this->state;}
    public function replace(array $records): array
    {
        $next=self::build(self::records($records));$this->state=$next;return $this->snapshot();
    }
    public function upsert(array $records): array
    {
        $incoming=self::records($records);$combined=[];foreach($this->state['records'] as$record)$combined[$record['id']]=$record;
        foreach($incoming as$id=>$record)$combined[$id]=$record;$next=self::build($combined);$this->state=$next;return $this->snapshot();
    }
    public function remove(array $ids): array
    {
        if(!array_is_list($ids)||count($ids)>self::MAX_RECORDS)self::fail();$seen=[];
        foreach($ids as$id){if(!self::id($id)||isset($seen[$id]))self::fail();$seen[$id]=true;}
        $remaining=[];foreach($this->state['records'] as$record)if(!isset($seen[$record['id']]))$remaining[$record['id']]=$record;
        $next=self::build($remaining);$this->state=$next;return $this->snapshot();
    }
}
