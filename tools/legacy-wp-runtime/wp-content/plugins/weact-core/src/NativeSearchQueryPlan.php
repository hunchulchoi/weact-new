<?php
declare(strict_types=1);
namespace Weact;
require_once __DIR__.'/Nori.php';
require_once __DIR__.'/SearchText.php';

/** WP-free query preparation matching CmsSearch::search. All terms must match
 * (AND); the later reader owns exact/prefix matching, ranking and visibility.
 * A trusted analyzer is injected, never selected by a public query parameter.
 */
final class NativeSearchQueryPlan
{
    private Nori $analyzer;
    public function __construct(Nori $trustedAnalyzer){$this->analyzer=$trustedAnalyzer;}
    public function prepare($value,int $page=1,string $mode='results'):array
    {
        $query=SearchText::query($value);
        if($page<1 || $page>1000 || !in_array($mode,['results','suggest'],true))throw new \DomainException('Invalid search page');
        try{
            $terms=array_values(array_unique($this->analyzer->tokens($query)));
            $words=preg_split('/\s+/u',$query);$last=(string)end($words);
            if(mb_strlen($last,'UTF-8')>=2 && preg_match('/^[\p{L}\p{N}]+$/uD',$last) && !$this->analyzer->tokens($last)){
                $fallback=mb_strtolower($last,'UTF-8');
                if(strlen($fallback)<=320)$terms[]=$fallback;
            }
            $terms=array_values(array_unique($terms));
        }catch(\Throwable $error){throw new \RuntimeException('Search query plan unavailable');}
        if(count($terms)>32)throw new \DomainException('Search query limit');
        $limit=$mode==='suggest'?6:24;
        return ['query'=>$query,'terms'=>$terms,'mode'=>$mode,'page'=>$page,'limit'=>$limit,'offset'=>$mode==='suggest'?0:($page-1)*$limit];
    }
}
