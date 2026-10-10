<?php
declare(strict_types=1);
namespace Weact;
require_once __DIR__.'/NativeSearchFileSnapshotStore.php';
require_once __DIR__.'/NativeSearchIncrementalPrepare.php';

/** Unregistered private-file updates. Identity notifications are not event
 * content, source CAS or serving grants. Sources/configuration are trusted. */
final class NativeSearchFileIncrementalWriter
{
    private const BUDGET_NANOSECONDS=300000000000;
    private NativeSearchFileSnapshotStore $store;
    private \Closure $contents,$pages,$factory;
    public function __construct(NativeSearchFileSnapshotStore$trustedStore,callable$trustedContentsCurrent,callable$trustedPagesDocuments,callable$trustedAnalyzerFactory)
    {
        $this->store=$trustedStore;$this->contents=\Closure::fromCallable($trustedContentsCurrent);
        $this->pages=\Closure::fromCallable($trustedPagesDocuments);$this->factory=\Closure::fromCallable($trustedAnalyzerFactory);
    }
    private static function fail():never{throw new \RuntimeException('Search file incremental update unavailable');}
    private static function ids(array$ids):void
    {
        if(!array_is_list($ids)||count($ids)>100)self::fail();$seen=[];
        foreach($ids as$id){if(!is_string($id)||strlen($id)>44||isset($seen[$id])||!(preg_match('/^content:[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/D',$id)
                ||in_array($id,['page:about','page:volunteer','page:donate','page:stories'],true)))self::fail();$seen[$id]=true;}
    }
    private static function guard(?\Closure$cancel,int$deadline):void
    {
        if(hrtime(true)>=$deadline)self::fail();
        if($cancel!==null){$cancelled=$cancel();if(!is_bool($cancelled)||$cancelled)self::fail();}
        if(hrtime(true)>=$deadline)self::fail();
    }
    public function update(array$stableIds,?\DateTimeImmutable$asOf=null,?callable$isCancelled=null):array
    {
        try{
            self::ids($stableIds);$deadline=hrtime(true)+self::BUDGET_NANOSECONDS;
            $cancel=$isCancelled===null?null:\Closure::fromCallable($isCancelled);self::guard($cancel,$deadline);
            $baseline=$this->store->load();self::guard($cancel,$deadline);
            $index=new NativeSearchIndexSnapshot();if($index->replace($baseline['records'])!==$baseline)self::fail();
            // Call actual CP215 on an operation-private RAM index; abort/failure
            // may discard that RAM value but cannot change the disk generation.
            $read=function(array$ids,\DateTimeImmutable$clock)use($cancel,$deadline){self::guard($cancel,$deadline);$result=($this->contents)($ids,$clock);self::guard($cancel,$deadline);return$result;};
            $pages=function(\DateTimeImmutable$clock)use($cancel,$deadline){self::guard($cancel,$deadline);$result=($this->pages)($clock);self::guard($cancel,$deadline);return$result;};
            $factory=function()use($cancel,$deadline){self::guard($cancel,$deadline);$result=($this->factory)();self::guard($cancel,$deadline);return$result;};
            $next=(new NativeSearchIncrementalPrepare($index,$read,$pages,$factory))->prepare($stableIds,$asOf);
            self::guard($cancel,$deadline);
            // The only persistent commit is actual CP222 SHA-generation CAS.
            // No postcommit cancellation/timeout throw or compensating rollback.
            return $this->store->save($next,$baseline['generation']);
        }catch(\Throwable$error){self::fail();}
    }
}
