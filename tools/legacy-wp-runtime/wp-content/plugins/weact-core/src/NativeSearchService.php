<?php
declare(strict_types=1);
namespace Weact;
require_once __DIR__.'/NativeSearchQueryPlan.php';
require_once __DIR__.'/NativeSearchIndexReader.php';

/** Unregistered orchestration. Configuration and source ports are trusted,
 * never selected by a search request. Current receipts remain the serving fence. */
final class NativeSearchService
{
    private \Closure $loader;
    private NativeSearchQueryPlan $planner;
    private NativeSearchIndexReader $reader;
    public function __construct(callable$trustedSnapshotLoader,Nori$trustedAnalyzer,NativeSearchIndexReader$trustedReader)
    {
        $this->loader=\Closure::fromCallable($trustedSnapshotLoader);
        $this->planner=new NativeSearchQueryPlan($trustedAnalyzer);
        $this->reader=$trustedReader;
    }
    private static function fail():never{throw new \RuntimeException('Search service unavailable');}
    public function search($rawQuery,$page=1,$mode='results',?\DateTimeImmutable$asOf=null):array
    {
        // Deterministic request-error priority before loader/analyzer activity.
        $query=SearchText::query($rawQuery);
        if(!is_int($page)||$page<1||$page>1000||!is_string($mode)||!in_array($mode,['results','suggest'],true))throw new \DomainException('Invalid search page');
        try{$plan=$this->planner->prepare($query,$page,$mode);}
        catch(\DomainException$error){throw new \DomainException('Search query limit');}
        catch(\Throwable$error){self::fail();}
        try{
            // Zero-argument closure: no endpoint, file path, body, limit or SQL
            // selector can be smuggled into the trusted loader by a query.
            $snapshot=($this->loader)();if(!is_array($snapshot))self::fail();
            return $this->reader->search($snapshot,$plan,$asOf);
        }catch(\Throwable$error){self::fail();}
    }
}
