<?php
declare(strict_types=1);
namespace Weact;

/** A bounded, read-only plan. Creating it never indexes or acknowledges a post. */
final class CmsSearchReindexPlan
{
    private function __construct(private array $summary, private array $targets) {}

    public static function prepare(array $records): self
    {
        $fail=static function(): never { throw new \DomainException('Invalid CMS search reindex plan'); };
        if(!array_is_list($records) || count($records)>1000)$fail();
        $seen=[];
        foreach($records as$r){
            if(!is_array($r) || count($r)!==4 || array_diff(['id','public','sourceDigest','marker'],array_keys($r))
                || !is_int($r['id']) || $r['id']<1 || isset($seen[$r['id']]) || !is_bool($r['public'])
                || !is_string($r['sourceDigest']) || !preg_match('/^[a-f0-9]{64}$/D',$r['sourceDigest'])
                || !is_string($r['marker']) || strlen($r['marker'])>256 || preg_match('//u',$r['marker'])!==1)$fail();
            $seen[$r['id']]=true;
        }
        usort($records,static fn($a,$b)=>$a['id']<=>$b['id']);
        $summary=['schemaVersion'=>1,'candidates'=>count($records),'publicCandidates'=>0,'rejected'=>0,
            'current'=>0,'stale'=>0,'missing'=>0,'invalidMarkers'=>0,'repairCandidates'=>0,'fingerprint'=>''];
        $targets=[];$canonical=[];
        foreach($records as$r){
            $canonical[]=[$r['id'],$r['public'],$r['sourceDigest'],$r['marker']];
            if(!$r['public']){++$summary['rejected'];continue;}
            ++$summary['publicCandidates'];
            if($r['marker']===$r['sourceDigest']){++$summary['current'];continue;}
            ++$summary['repairCandidates'];
            if($r['marker']==='')++$summary['missing'];
            elseif(!preg_match('/^[a-f0-9]{64}$/D',$r['marker']))++$summary['invalidMarkers'];
            else ++$summary['stale'];
            $targets[]=['id'=>$r['id'],'sourceDigest'=>$r['sourceDigest']];
        }
        $summary['fingerprint']=hash('sha256',json_encode([1,$canonical],JSON_THROW_ON_ERROR|JSON_UNESCAPED_UNICODE|JSON_UNESCAPED_SLASHES));
        return new self($summary,$targets);
    }

    /** Safe for an operator report; no post IDs, titles, body, individual hashes or rows. */
    public function summary(): array { return $this->summary; }
    /** Internal future repair input; deliberately absent from CLI output. */
    public function targets(): array { return $this->targets; }
}
