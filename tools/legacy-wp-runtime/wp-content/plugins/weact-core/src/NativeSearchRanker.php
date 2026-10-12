<?php
declare(strict_types=1);
namespace Weact;
require_once __DIR__.'/NativeSearchIndexSnapshot.php';
require_once __DIR__.'/SearchText.php';

/** Unregistered candidate rank policy for the pinned CMS Relevanssi subset.
 * Candidates are not publication grants. Current projection/paging is external. */
final class NativeSearchRanker
{
    private const COMPARISONS=4000000,MAX_MATCH_ROWS=1000;
    private static function fail():never{throw new \RuntimeException('Search ranking unavailable');}
    private static function comparison(int&$spent):void
    {
        if(++$spent>self::COMPARISONS)self::fail();
    }
    private static function plan(array$value):array
    {
        if(array_keys($value)!==['query','terms','mode','page','limit','offset']||!is_string($value['query'])||SearchText::query($value['query'])!==$value['query']
            ||!is_array($value['terms'])||!array_is_list($value['terms'])||count($value['terms'])>32||!in_array($value['mode'],['results','suggest'],true)
            ||!is_int($value['page'])||$value['page']<1||$value['page']>1000)self::fail();
        $limit=$value['mode']==='suggest'?6:24;$offset=$value['mode']==='suggest'?0:($value['page']-1)*24;
        if($value['limit']!==$limit||$value['offset']!==$offset)self::fail();$seen=[];
        foreach($value['terms']as$term){if(!is_string($term)||strlen($term)>320||!mb_check_encoding($term,'UTF-8')||mb_strlen($term,'UTF-8')<2
                ||preg_match('/[\x00-\x20\x7f]/',$term)||isset($seen['t:'.$term]))self::fail();$seen['t:'.$term]=true;}
        return$value;
    }
    public function rank(array$snapshot,array$preparedQuery):array
    {
        try{
            $plan=self::plan($preparedQuery);
            if(array_keys($snapshot)!==['generation','recordCount','totalBytes','records']||!is_array($snapshot['records'])
                ||(new NativeSearchIndexSnapshot())->replace($snapshot['records'])!==$snapshot)self::fail();
            if(!$plan['terms'])return[];$docCount=0;$digests=[];$spent=0;$anyExact=false;$termData=[];
            foreach($plan['terms']as$term)$termData[]=['exact'=>[],'fuzzy'=>[],'exactDf'=>0,'fuzzyDf'=>0];
            // Aggregate one document at a time; do not duplicate the entire
            // corpus as an expanded vendor-style term-row table in memory.
            foreach($snapshot['records']as$r){$tokens=[];$digests[$r['id']]=$r['sourceDigest'];
                foreach(['titleTerms'=>6,'summaryTerms'=>1,'bodyTerms'=>1]as$field=>$boost)foreach($r[$field]as$entry){$key='t:'.$entry['token'];
                    if(!isset($tokens[$key]))$tokens[$key]=['token'=>$entry['token'],'tf'=>0];$tokens[$key]['tf']+=$entry['count']*$boost;}
                if($tokens)++$docCount;
                foreach($plan['terms']as$index=>$term){$exactDoc=false;$fuzzyDoc=false;
                    foreach($tokens as$token){self::comparison($spent);$row=['id'=>$r['id'],'tf'=>$token['tf']];
                        if($token['token']===$term){$exactDoc=true;$anyExact=true;
                            if(count($termData[$index]['exact'])<=self::MAX_MATCH_ROWS)$termData[$index]['exact'][]=$row;}
                        if(str_starts_with($token['token'],$term)||($plan['mode']==='results'&&str_ends_with($token['token'],$term))){$fuzzyDoc=true;
                            if(count($termData[$index]['fuzzy'])<=self::MAX_MATCH_ROWS)$termData[$index]['fuzzy'][]=$row;}
                    }
                    if($exactDoc)++$termData[$index]['exactDf'];if($fuzzyDoc)++$termData[$index]['fuzzyDf'];
                }
            }
            // Vendor no_matches is set from any SQL match before post_ok/AND,
            // not from the count of final authorized AND results.
            $partial=$plan['mode']==='suggest'||!$anyExact;
            foreach($termData as&$data){$data['matches']=$partial?$data['fuzzy']:$data['exact'];
                // sometimes uses fuzzy DF when exact DF is zero in first pass.
                $data['df']=$partial?$data['fuzzyDf']:($data['exactDf']?:$data['fuzzyDf']);
                // Do not claim equivalence to vendor SQL row throttling beyond
                // its configured 1000-row window and include-match behavior.
                if(count($data['matches'])>self::MAX_MATCH_ROWS)self::fail();
            }unset($data);
            usort($termData,static fn($a,$b)=>$a['df']<=>$b['df']);$scores=[];$matched=[];
            foreach($termData as$index=>$data){$idf=max(1.0,pow(log(($docCount+1)/(1+$data['df'])),2));
                // Descending row TF is the vendor SQL order before its stable
                // relevance sort. Original-ID tie policy is explicit below.
                usort($data['matches'],static fn($a,$b)=>$b['tf']<=>$a['tf']);
                foreach($data['matches']as$row){$id=$row['id'];$scores[$id]=($scores[$id]??0.0)+$row['tf']*$idf;$matched[$id][$index]=true;}
            }
            $out=[];foreach($scores as$id=>$score)if(count($matched[$id])===count($plan['terms']))$out[]=['id'=>$id,'digest'=>$digests[$id],'score'=>$score];
            usort($out,static fn($a,$b)=>($b['score']<=>$a['score'])?:strcmp($a['id'],$b['id']));
            return array_map(static fn($row)=>['id'=>$row['id'],'digest'=>$row['digest']],$out);
        }catch(\Throwable$error){self::fail();}
    }
}
