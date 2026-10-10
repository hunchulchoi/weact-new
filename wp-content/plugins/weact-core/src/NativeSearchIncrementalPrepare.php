<?php
declare(strict_types=1);
namespace Weact;
require_once __DIR__.'/NativeSearchIndexSnapshot.php';
require_once __DIR__.'/NativeSearchCandidateProjector.php';
require_once __DIR__.'/NativeSearchTokenPlan.php';

/** Current-source ID notifications, never event payload or publication grants.
 * Source callbacks are trusted current native readers. The index is RAM only. */
final class NativeSearchIncrementalPrepare
{
    private NativeSearchIndexSnapshot $index;
    private \Closure $contentsCurrent;
    private \Closure $pagesDocuments;
    private \Closure $analyzerFactory;
    private const PAGES=['about','volunteer','donate','stories'];
    private const BUDGET_NANOSECONDS=300000000000;
    public function __construct(NativeSearchIndexSnapshot $index,callable $contentsCurrent,callable $pagesDocuments,callable $analyzerFactory)
    {
        $this->index=$index;$this->contentsCurrent=\Closure::fromCallable($contentsCurrent);
        $this->pagesDocuments=\Closure::fromCallable($pagesDocuments);$this->analyzerFactory=\Closure::fromCallable($analyzerFactory);
    }
    private static function require(bool $valid): void {if(!$valid)throw new \RuntimeException('Search incremental preparation unavailable');}
    private static function budget(int $deadline): void {self::require(hrtime(true)<$deadline);}
    private static function ids(array $ids): array
    {
        self::require(array_is_list($ids)&&count($ids)<=100);$seen=[];$uuids=[];$pages=false;
        foreach($ids as$id){
            self::require(is_string($id)&&strlen($id)<=44&&!isset($seen[$id]));
            if(preg_match('/^content:([a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/D',$id,$parts))$uuids[]=$parts[1];
            else{self::require(str_starts_with($id,'page:')&&in_array(substr($id,5),self::PAGES,true));$pages=true;}$seen[$id]=true;
        }return [$uuids,$pages];
    }
    /** Fetch every requested UUID, including earlier missing IDs. CP202 validates
     * this read's whole receipts through short-lived closures; no index cache or
     * event content can enter these closures. Native raw two-read fences remain
     * the underlying source's responsibility. */
    private function read(array $ids,array $uuids,bool $wantsPages,\DateTimeImmutable $clock,int $deadline): array
    {
        self::budget($deadline);
        $contents=$uuids?($this->contentsCurrent)($uuids,$clock):[];
        self::budget($deadline);
        self::require(is_array($contents)&&array_is_list($contents)&&count($contents)<=count($uuids));
        $pages=$wantsPages?($this->pagesDocuments)($clock):[];self::budget($deadline);self::require(is_array($pages)&&array_is_list($pages)&&count($pages)<=4);
        $requested=array_flip($ids);$contentCandidates=[];$pageCandidates=[];
        foreach($contents as$doc){self::require(is_array($doc)&&isset($doc['id'],$doc['digest'])&&is_string($doc['id'])&&isset($requested[$doc['id']])&&str_starts_with($doc['id'],'content:'));
            $contentCandidates[]=['id'=>$doc['id'],'digest'=>$doc['digest']];
        }
        foreach($pages as$doc){self::require(is_array($doc)&&isset($doc['id'],$doc['digest'])&&is_string($doc['id'])&&str_starts_with($doc['id'],'page:'));
            $pageCandidates[]=['id'=>$doc['id'],'digest'=>$doc['digest']];
        }
        // Returned content order must be the requested UUID order, not rank.
        $positions=array_flip($uuids);$last=-1;foreach($contents as$doc){$uuid=substr($doc['id'],8);self::require(isset($positions[$uuid])&&$positions[$uuid]>$last);$last=$positions[$uuid];}
        // A 100-ID notification can contain 99 content IDs and one page while
        // pagesDocuments legitimately returns all four canonical page owners.
        $validContents=(new NativeSearchCandidateProjector(static fn()=> $contents,static fn()=> []))->project($contentCandidates,$clock);
        $validPages=(new NativeSearchCandidateProjector(static fn()=> [],static fn()=> $pages))->project($pageCandidates,$clock);
        $validated=array_merge($validContents,$validPages);$bytes=0;
        foreach($validated as$doc){$bytes+=strlen(json_encode($doc,JSON_THROW_ON_ERROR));self::require($bytes<=8388608);}
        self::require($validated===array_merge($contents,$pages));$map=[];foreach($validated as$doc)$map[$doc['id']]=$doc;
        $selected=[];foreach($ids as$id)if(isset($map[$id]))$selected[]=$map[$id];
        self::budget($deadline);
        return ['documents'=>$selected,'pages'=>$pages];
    }
    public function prepare(array $ids,?\DateTimeImmutable $asOf=null): array
    {
        try{
            $deadline=hrtime(true)+self::BUDGET_NANOSECONDS;
            [$uuids,$wantsPages]=self::ids($ids);$baseline=$this->index->snapshot();self::budget($deadline);if(!$ids)return $baseline;
            $clock=($asOf??new \DateTimeImmutable('now',new \DateTimeZone('UTC')))->setTimezone(new \DateTimeZone('UTC'));
            $first=$this->read($ids,$uuids,$wantsPages,$clock,$deadline);$old=[];foreach($baseline['records'] as$record)$old[$record['id']]=$record;
            $updates=[];
            foreach($first['documents'] as$doc){
                self::budget($deadline);
                $previous=$old[$doc['id']]??null;
                // Exact unchanged current source keeps the immutable token record
                // even if a duplicate notification reaches an unavailable Nori.
                if($previous!==null&&$previous['document']===$doc){$updates[$doc['id']]=$previous;continue;}
                $analyzer=($this->analyzerFactory)();self::require($analyzer instanceof Nori);
                self::budget($deadline);
                $plan=(new NativeSearchTokenPlan($analyzer))->prepare($doc);unset($analyzer);self::budget($deadline);
                $updates[$doc['id']]=NativeSearchIndexRecord::fromPlan($plan);unset($plan);
                self::budget($deadline);
            }
            $last=$this->read($ids,$uuids,$wantsPages,$clock,$deadline);self::require($last===$first);
            // Protect local reentrant callers; this content hash is not native CAS.
            self::require($this->index->snapshot()===$baseline);
            foreach($ids as$id)unset($old[$id]);foreach($updates as$id=>$record)$old[$id]=$record;
            self::budget($deadline);
            // One atomic replacement combines updates and removals, preserving
            // the prior complete generation if reconstruction/cap checks fail.
            // No post-commit timeout throw: it would falsely report an unchanged
            // generation. Synchronous replace itself cannot be hard-preempted.
            return $this->index->replace(array_values($old));
        }catch(\Throwable $error){throw new \RuntimeException('Search incremental preparation unavailable');}
    }
}
