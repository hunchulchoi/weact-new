<?php
declare(strict_types=1);
namespace Weact;
require_once __DIR__.'/NativeSearchIndexSnapshot.php';
require_once __DIR__.'/NativeSearchCandidateProjector.php';
require_once __DIR__.'/NativeSearchQueryPlan.php';

/** Unregistered memory reader. Index receipts are candidates, never serving grants.
 * Exact AND/results and prefix AND/suggest only; not Relevanssi TF-IDF/fuzzy parity. */
final class NativeSearchIndexReader
{
    private const COMPARISONS=4000000,RESPONSE_BYTES=524288,BATCH_BYTES=8388608;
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
    private static function validated(array$snapshot):array
    {
        if(array_keys($snapshot)!==['generation','recordCount','totalBytes','records']||!is_array($snapshot['records']))self::fail();
        // Reconstruct every complete record/generation, including nonmatches.
        $canonical=(new NativeSearchIndexSnapshot())->replace($snapshot['records']);
        if($canonical!==$snapshot)self::fail();return$canonical;
    }
    private static function score(array$record,array$terms,bool$prefix,int&$comparisons):int
    {
        $score=0;
        foreach($terms as$term){$weight=0;
            foreach(['titleTerms'=>6,'summaryTerms'=>1,'bodyTerms'=>1]as$field=>$boost){
                foreach($record[$field]as$entry){
                    if(++$comparisons>self::COMPARISONS)self::fail();
                    if($prefix?str_starts_with($entry['token'],$term):$entry['token']===$term)$weight+=$entry['count']*$boost;
                }
            }
            if($weight===0)return 0;$score+=$weight;
        }return$score;
    }
    public function search(array$snapshot,array$preparedQuery,?\DateTimeImmutable$asOf=null):array
    {
        try{
            $plan=self::plan($preparedQuery);$snapshot=self::validated($snapshot);
            $result=['query'=>$plan['query'],'items'=>[],'page'=>$plan['page'],'has_more'=>false,'terms'=>$plan['terms']];
            if(!$plan['terms'])return$result;
            $comparisons=0;$ranked=[];
            foreach($snapshot['records']as$record){$score=self::score($record,$plan['terms'],$plan['mode']==='suggest',$comparisons);
                if($score>0)$ranked[]=['id'=>$record['id'],'digest'=>$record['sourceDigest'],'score'=>$score,'bytes'=>strlen(self::encode($record['document'],true))];
            }
            usort($ranked,static fn($a,$b)=>($b['score']<=>$a['score'])?:strcmp($a['id'],$b['id']));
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
                if(count($batch)>=100||$bytes+$candidate['bytes']>self::BATCH_BYTES)$flush();
                $batch[]=['id'=>$candidate['id'],'digest'=>$candidate['digest']];$bytes+=$candidate['bytes'];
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
