<?php
declare(strict_types=1);
namespace Weact;
require_once __DIR__.'/NativeSearchFileSnapshotStore.php';
require_once __DIR__.'/NativeSearchTokenPlan.php';
require_once __DIR__.'/NativeSearchCandidateProjector.php';

/** Complete current-source preparation, with one terminal private-file SHA CAS.
 * Trusted sources/configuration only; never a request-selected path or SQL API. */
final class NativeSearchFileRebuildWriter
{
    private const LIMIT=20,MAX_BATCHES=100,BUDGET_NANOSECONDS=300000000000;
    private NativeSearchFileSnapshotStore $store;
    private \Closure $batch,$current,$pages,$factory;
    public function __construct(NativeSearchFileSnapshotStore $trustedStore,callable $trustedContentsBatch,callable $trustedContentsCurrent,callable $trustedPagesDocuments,callable $trustedAnalyzerFactory)
    {
        $this->store=$trustedStore;$this->batch=\Closure::fromCallable($trustedContentsBatch);$this->current=\Closure::fromCallable($trustedContentsCurrent);
        $this->pages=\Closure::fromCallable($trustedPagesDocuments);$this->factory=\Closure::fromCallable($trustedAnalyzerFactory);
    }
    private static function fail(): never {throw new \RuntimeException('Search file rebuild unavailable');}
    private static function require(bool $valid): void {if(!$valid)self::fail();}
    private static function guard(?\Closure $cancel,int $deadline): void
    {
        self::require(hrtime(true)<$deadline);if($cancel!==null)self::require($cancel()===false);self::require(hrtime(true)<$deadline);
    }
    public function rebuild(?string $expectedPreviousGeneration,?\DateTimeImmutable $asOf=null,?callable $isCancelled=null): array
    {
        try{
            self::require($expectedPreviousGeneration===null||preg_match('/^[a-f0-9]{64}$/D',$expectedPreviousGeneration)===1);
            $deadline=hrtime(true)+self::BUDGET_NANOSECONDS;$cancel=$isCancelled===null?null:\Closure::fromCallable($isCancelled);self::guard($cancel,$deadline);
            if($expectedPreviousGeneration!==null){$baseline=$this->store->load();self::require($baseline['generation']===$expectedPreviousGeneration);unset($baseline);self::guard($cancel,$deadline);}
            // Null is initial create only. Existence is decided by actual store
            // CAS at terminal save, never by inventing an empty load fallback.
            $clock=($asOf??new \DateTimeImmutable('now',new \DateTimeZone('UTC')))->setTimezone(new \DateTimeZone('UTC'));
            $contents=function($ids,$time)use($cancel,$deadline){self::guard($cancel,$deadline);$value=($this->current)($ids,$time);self::guard($cancel,$deadline);return$value;};
            $pages=function($time)use($cancel,$deadline){self::guard($cancel,$deadline);$value=($this->pages)($time);self::guard($cancel,$deadline);return$value;};
            $projector=new NativeSearchCandidateProjector($contents,$pages);$index=new NativeSearchIndexSnapshot();$seen=[];
            $prepare=function(array $documents,bool $page)use(&$seen,$cancel,$deadline,$clock,$projector,$index): void {
                self::require(array_is_list($documents)&&count($documents)<=($page?4:self::LIMIT));$records=[];$candidates=[];
                foreach($documents as$document){
                    self::guard($cancel,$deadline);self::require(is_array($document)&&isset($document['id'])&&is_string($document['id'])&&str_starts_with($document['id'],$page?'page:':'content:')&&!isset($seen[$document['id']]));
                    $seen[$document['id']]=true;self::require(count($seen)<=1000);
                    $analyzer=($this->factory)();self::require($analyzer instanceof Nori);self::guard($cancel,$deadline);
                    $plan=(new NativeSearchTokenPlan($analyzer))->prepare($document);unset($analyzer);self::guard($cancel,$deadline);
                    $records[]=NativeSearchIndexRecord::fromPlan($plan);unset($plan);$candidates[]=['id'=>$document['id'],'digest'=>$document['digest']];
                }
                self::guard($cancel,$deadline);self::require($projector->project($candidates,$clock)===$documents);self::guard($cancel,$deadline);
                // Operation-private RAM only; failure cannot change the file.
                $index->upsert($records);self::guard($cancel,$deadline);
            };
            $cursor=0;$batches=0;
            do{
                self::guard($cancel,$deadline);self::require(++$batches<=self::MAX_BATCHES);$batch=($this->batch)($cursor,self::LIMIT,$clock);self::guard($cancel,$deadline);
                self::require(is_array($batch)&&array_keys($batch)===['documents','nextCursor']&&is_array($batch['documents']));$next=$batch['nextCursor'];
                self::require($next===null||is_int($next)&&$next>$cursor&&$next<=9007199254740991);$prepare($batch['documents'],false);$cursor=$next;unset($batch);
            }while($cursor!==null);
            $pageDocuments=$pages($clock);self::require(is_array($pageDocuments));$prepare($pageDocuments,true);
            $snapshot=$index->snapshot();self::require($snapshot['recordCount']===count($seen));
            // Recheck every earlier batch after all analysis, not only the last
            // batch. Twenty candidates keeps each current lookup bounded.
            $documents=[];$candidates=[];
            $flush=static function()use(&$documents,&$candidates,$projector,$clock,$cancel,$deadline): void {
                if(!$candidates)return;self::guard($cancel,$deadline);self::require($projector->project($candidates,$clock)===$documents);self::guard($cancel,$deadline);$documents=[];$candidates=[];
            };
            foreach($snapshot['records']as$record){if(!str_starts_with($record['id'],'content:'))continue;$document=$record['document'];$documents[]=$document;$candidates[]=['id'=>$record['id'],'digest'=>$document['digest']];if(count($candidates)===self::LIMIT)$flush();}$flush();
            // Includes newly appearing/missing pages outside original candidates.
            self::require($pages($clock)===$pageDocuments);self::guard($cancel,$deadline);
            // This is the sole persistent commit. No postcommit deadline/cancel
            // throw or compensation can misreport the successfully saved state.
            return $this->store->save($snapshot,$expectedPreviousGeneration);
        }catch(\Throwable $error){self::fail();}
    }
}
