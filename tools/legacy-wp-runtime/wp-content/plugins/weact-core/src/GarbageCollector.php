<?php
declare(strict_types=1);
namespace Weact;

/** Privileged, bounded derivative cleanup. Originals and unregistered keys are retained. */
final class GarbageCollector
{
    private $db;
    private Storage $storage;
    private string $prefix;
    private $clock;
    public function __construct($db,Storage $storage,?callable $clock=null)
    {
        if(!preg_match('/^[a-zA-Z0-9_]+$/D',$db->prefix))throw new \DomainException('Unsafe collector prefix');
        $this->db=$db;$this->storage=$storage;$this->prefix=$db->prefix.'weact_';$this->clock=$clock??static fn()=>time();
    }
    private function check($result): void {if($result===false)throw new \RuntimeException('Collection database operation failed');}
    private function asset(string $uuid,bool $lock=false): array
    {
        if(!preg_match('/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/D',$uuid))throw new \DomainException('Exact asset UUID required');
        $row=$this->db->get_row($this->db->prepare("SELECT * FROM {$this->prefix}media_assets WHERE public_id=%s".($lock?' FOR UPDATE':''),$uuid),ARRAY_A);
        if($this->db->last_error)throw new \RuntimeException('Collection query failed');
        if(!$row)throw new \DomainException('Collection asset unavailable');
        return $row;
    }
    public function plan(string $uuid): array
    {
        $asset=$this->asset($uuid);
        $manifest=(new Maintenance($this->db,new Media($this->db,$this->storage)))->orphanPlan(100,[$uuid]);
        $inventory=$this->storage->inventory('derivatives',"derivatives/$uuid/",100);
        if($inventory['truncated'])throw new \DomainException('Inventory exceeds bounded collection scope');
        $objects=[];foreach($inventory['items']as$item)$objects[$item['key']]=$item;
        $candidates=[];$retained=[];$known=[];
        foreach($manifest['derivatives']as$row){
            $key=$row['key'];$known[$key]=true;
            // Keys must encode this asset, this manifest version and its exact variant.
            $pattern='~^derivatives/'.preg_quote($uuid,'~').'/v'.(int)$row['version'].'/[a-zA-Z0-9_-]{1,64}/'.preg_quote($row['variant'],'~').'\.webp$~D';
            if(!preg_match($pattern,$key)){$retained[]=['key'=>$key,'reason'=>'unexpected_key'];continue;}
            $object=$objects[$key]??null;
            if(!$object){
                // A retired asset may resume after S3 success followed by manifest save failure.
                if($asset['deleted_at']!==null && $asset['processing_status']==='deleted')$candidates[]=['key'=>$key,'variant'=>$row['variant'],'version'=>(int)$row['version'],'already_absent'=>true];
                else $retained[]=['key'=>$key,'reason'=>'object_missing'];
                continue;
            }
            $modified=Storage::lastModifiedEpoch($object['last_modified']);
            if($modified>($this->clock)()-7*86400){$retained[]=['key'=>$key,'reason'=>'object_grace'];continue;}
            if(!preg_match('/^[a-fA-F0-9]{32}(?:-[1-9][0-9]{0,6})?$/D',$object['etag'])){$retained[]=['key'=>$key,'reason'=>'unsupported_etag'];continue;}
            $candidates[]=['key'=>$key,'variant'=>$row['variant'],'version'=>(int)$row['version'],'already_absent'=>false,'last_modified'=>$object['last_modified'],'etag'=>$object['etag'],'size'=>$object['size']];
        }
        usort($candidates,static fn($a,$b)=>strcmp($a['key'],$b['key']));
        return ['dry_run'=>true,'asset'=>$uuid,'grace_days'=>7,'original_retention'=>'preserved',
            'candidates'=>$candidates,'retained'=>$retained,'unregistered_retained'=>count(array_diff_key($objects,$known)),
            'plan_hash'=>hash('sha256',json_encode(['asset'=>$uuid,'candidates'=>$candidates],JSON_THROW_ON_ERROR))];
    }
    public function apply(string $uuid,string $expectedHash): array
    {
        if(!preg_match('/^[0-9a-f]{64}$/D',$expectedHash))throw new \DomainException('Collection plan hash required');
        $this->asset($uuid);
        $lock='weact-gc-'.substr(hash('sha256',$this->prefix.'|'.$uuid),0,48);
        if((int)$this->db->get_var($this->db->prepare('SELECT GET_LOCK(%s,0)',$lock))!==1)throw new \DomainException('Collection already running');
        try{return $this->applyLocked($uuid,$expectedHash);}
        finally{$this->db->get_var($this->db->prepare('SELECT RELEASE_LOCK(%s)',$lock));}
    }
    private function applyLocked(string $uuid,string $expectedHash): array
    {
        $this->check($this->db->query('START TRANSACTION'));
        try{
            $asset=$this->asset($uuid,true);
            // Gallery additions and worker claims acquire this same asset lock. Revalidate
            // references, recovery records, jobs, manifests and S3 generation before retiring.
            $plan=$this->plan($uuid);
            if(!$plan['candidates'] || !hash_equals($plan['plan_hash'],$expectedHash))throw new \DomainException('Collection plan changed; rerun dry-run');
            $this->check($this->db->update($this->prefix.'media_assets',['processing_status'=>'deleted','deleted_at'=>$asset['deleted_at']??gmdate('Y-m-d H:i:s')],['id'=>$asset['id']]));
            $this->check($this->db->query('COMMIT'));
        }catch(\Throwable $e){$this->db->query('ROLLBACK');throw $e;}
        // Commit the attachment tombstone before any network delete. A crash/timeout keeps
        // remaining manifests for a new dry-run and cannot expose a partly deleted gallery.
        $report=['asset'=>$uuid,'deleted'=>0,'failed'=>0,'original_retention'=>'preserved','items'=>[]];
        foreach($plan['candidates']as$item){
            try{
                if(!$item['already_absent'])$this->storage->deleteMatching('derivatives',$item['key'],$item['etag']);
                $this->check($this->db->delete($this->prefix.'media_variants',['asset_id'=>$asset['id'],'object_key'=>$item['key'],'variant'=>$item['variant'],'version'=>$item['version']]));
                $report['deleted']++;$report['items'][]=['key'=>$item['key'],'state'=>'deleted'];
            }catch(\Throwable $e){$report['failed']++;$report['items'][]=['key'=>$item['key'],'state'=>'retry_required','error_code'=>'collection_failed'];}
        }
        return $report;
    }
}
