<?php
declare(strict_types=1);
namespace Weact;
require_once __DIR__.'/NativeSearchIndexSnapshot.php';
require_once __DIR__.'/NativeSearchCandidateProjector.php';
require_once __DIR__.'/NativeSearchQueryPlan.php';
require_once __DIR__.'/NativeSearchRanker.php';

/** Unregistered memory reader. Index receipts are candidates, never serving grants.
 * The pinned rank policy produces candidates; current projection owns output. */
final class NativeSearchIndexReader
{
    private const RESPONSE_BYTES=524288,BATCH_BYTES=8388608;
    private NativeSearchCandidateProjector $projector;
    public function __construct(NativeSearchCandidateProjector $trustedProjector){$this->projector=$trustedProjector;}
    private static function fail():never{throw new \RuntimeException('Search index reader unavailable');}
    private static function encode(array$value,bool$escaped=false):string
    {
        try{return json_encode($value,($escaped?0:JSON_UNESCAPED_UNICODE|JSON_UNESCAPED_SLASHES)|JSON_THROW_ON_ERROR);}catch(\Throwable$error){self::fail();}
    }
    private static function plan(array$value):array
    {
        if(array_keys($value)!==['query','terms','mode','page','limit','offset']||!is_string($value['query'])||SearchText::query($value['query'])!==$value['query']
            ||!is_array($value['terms'])||!array_is_list($value['terms'])||count($value['terms'])>32
            ||!in_array($value['mode'],['results','suggest'],true)||!is_int($value['page'])||$value['page']<1||$value['page']>1000)self::fail();
        $limit=$value['mode']==='suggest'?6:24;$offset=$value['mode']==='suggest'?0:($value['page']-1)*24;
        if($value['limit']!==$limit||$value['offset']!==$offset)self::fail();$seen=[];
        foreach($value['terms']as$term){
            // Match the prepared planner's analyzer and last-word token cap.
            // The original query may still contain up to 480 UTF-8 bytes.
            if(!is_string($term)||strlen($term)>320||!mb_check_encoding($term,'UTF-8')||mb_strlen($term,'UTF-8')<2||preg_match('/[\x00-\x20\x7f]/',$term)||isset($seen['t:'.$term]))self::fail();
            $seen['t:'.$term]=true;
        }return$value;
    }
    public function search(array$snapshot,array$preparedQuery,?\DateTimeImmutable$asOf=null):array
    {
        try{
            $plan=self::plan($preparedQuery);
            // Ranker reconstructs the entire snapshot, including nonmatches and
            // empty-term requests, and enforces the shared comparison budget.
            $ranked=(new NativeSearchRanker())->rank($snapshot,$plan);
            $result=['query'=>$plan['query'],'items'=>[],'page'=>$plan['page'],'has_more'=>false,'terms'=>$plan['terms']];
            if(!$plan['terms'])return$result;
            $documentBytes=[];
            foreach($snapshot['records']as$record)$documentBytes[$record['id']]=strlen(self::encode($record['document'],true));
            $clock=($asOf??new \DateTimeImmutable('now',new \DateTimeZone('UTC')))->setTimezone(new \DateTimeZone('UTC'));
            $current=[];$batch=[];$bytes=0;
            $flush=function()use(&$batch,&$bytes,&$current,$clock):void{
                if(!$batch)return;
                // Project the full ranked match set before computing offset/count.
                // Raw indexed document text never reaches the output path.
                foreach($this->projector->project($batch,$clock)as$document)$current[]=$document;
                $batch=[];$bytes=0;
            };
            foreach($ranked as$candidate){
                $size=$documentBytes[$candidate['id']];
                if(count($batch)>=100||$bytes+$size>self::BATCH_BYTES)$flush();
                $batch[]=$candidate;$bytes+=$size;
            }$flush();
            $result['has_more']=count($current)>$plan['offset']+$plan['limit'];
            foreach(array_slice($current,$plan['offset'],$plan['limit'])as$document){
                $title=$document['title'];$excerpt=SearchText::excerpt($document['summary'].' '.$document['bodyText'],$plan['terms']);
                $result['items'][]=['title'=>$title,'excerpt'=>$excerpt,'label'=>$document['label'],'url'=>$document['url'],
                    'title_html'=>SearchText::highlight($title,$plan['terms']),'excerpt_html'=>SearchText::highlight($excerpt,$plan['terms'])];
            }
            if(strlen(self::encode($result,true))>self::RESPONSE_BYTES)self::fail();return$result;
        }catch(\Throwable$error){self::fail();}
    }
}
