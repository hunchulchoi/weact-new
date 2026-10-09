<?php
declare(strict_types=1);
namespace Weact {
    // No storage service can be reached by this offline contract suite.
    final class Storage {}
    final class Conflict extends \RuntimeException {}
}
namespace {
    define('ARRAY_A','ARRAY_A');
    require __DIR__.'/../../wp-content/plugins/weact-core/src/Media.php';

    final class RightsDb
    {
        public string $prefix='rights_test_';
        public string $last_error='';
        public array $row;
        public array $updates=[];
        public ?array $race=null;
        public bool $failUpdate=false;
        public int $reads=0;
        public array $prepared=[];
        public array $queries=[];
        public function __construct()
        {
            $this->row=['id'=>'7','public_id'=>'22222222-2222-4222-8222-222222222222',
                'asset_version'=>'3','rights_status'=>'pending','rights_evidence'=>null,
                'uploaded_by_ref'=>'importer:test-run','deleted_at'=>null];
        }
        public function prepare(string $sql,...$args): string
        {
            $this->prepared[$sql]=$args;
            return $sql;
        }
        public function query(string $sql): int|false
        {
            if (!str_starts_with($sql,'UPDATE rights_test_weact_media_assets SET ')
                || !isset($this->prepared[$sql])) throw new \RuntimeException('Unexpected fake rights query');
            $this->queries[]=$sql;
            $args=$this->prepared[$sql];
            $normalized=preg_replace('/\\s+/',' ',$sql);
            foreach (['BINARY rights_status=BINARY %s','BINARY uploaded_by_ref=BINARY %s'] as $condition) {
                check(str_contains($normalized,$condition),'Rights SQL lacks byte-exact string CAS');
            }
            check(str_contains($normalized,'WHERE id=%d AND asset_version=%d'),'Rights SQL lacks numeric identity/version fence');
            check(str_contains($normalized,'deleted_at IS NULL'),'Rights SQL lacks deletion fence');
            $nullEvidence=str_contains($normalized,'rights_evidence IS NULL');
            if (!$nullEvidence) check(str_contains($normalized,'BINARY rights_evidence=BINARY %s'),'Rights evidence SQL lacks byte-exact CAS');
            check(count($args)===($nullEvidence?6:7),'Unexpected rights CAS parameter count');
            check(str_contains($normalized,'SET rights_status=%s,rights_evidence=%s'),'Rights SQL changes unrelated columns');
            $where=['id'=>$args[2],'asset_version'=>$args[3],'rights_status'=>$args[4],
                'rights_evidence'=>$nullEvidence?null:$args[6],'uploaded_by_ref'=>$args[5],'deleted_at'=>null];
            return $this->update('rights_test_weact_media_assets',
                ['rights_status'=>$args[0],'rights_evidence'=>$args[1]],$where);
        }
        public function get_row(string $sql,$format): ?array
        {
            ++$this->reads;
            if ($this->row['deleted_at']!==null) return null;
            return $this->row;
        }
        public function get_var(string $sql): int { return 0; }
        public function update(string $table,array $data,array $where): int|false
        {
            $this->updates[]=compact('table','data','where');
            if ($this->failUpdate) { $this->last_error='synthetic sensitive DB diagnostic';return false; }
            if ($this->race!==null) { $this->row=array_replace($this->row,$this->race);$this->race=null; }
            foreach ($where as $key=>$value) {
                if (!array_key_exists($key,$this->row)) throw new \RuntimeException('Unknown fake CAS column');
                if (in_array($key,['id','asset_version'],true)) {
                    if ((int)$this->row[$key]!==$value) return 0;
                } elseif ($this->row[$key]!==$value) return 0;
            }
            $changed=false;
            foreach ($data as $key=>$value) if ($this->row[$key]!==$value) $changed=true;
            if (!$changed) return 0;
            $this->row=array_replace($this->row,$data);
            return 1;
        }
    }
    $assertions=0;
    function check(bool $ok,string $message): void
    {
        global $assertions;
        ++$assertions;
        if (!$ok) throw new \RuntimeException($message);
    }
    function snapshot(RightsDb $db): array
    {
        return ['asset_version'=>(int)$db->row['asset_version'],'rights_status'=>$db->row['rights_status'],
                'rights_evidence'=>$db->row['rights_evidence'],'uploaded_by_ref'=>$db->row['uploaded_by_ref']];
    }
    function service(RightsDb $db): \Weact\Media { return new \Weact\Media($db,new \Weact\Storage()); }
    function approve(\Weact\Media $media,RightsDb $db,?array $expected,string $role='admin',string $actor='importer:test-run'): array
    {
        return $media->approveRights($db->row['public_id'],'authorized','User-directed stage migration',$role,$actor,$expected);
    }
    function throws(callable $action,string $class): void
    {
        try { $action(); }
        catch (\Throwable $e) {
            check($e instanceof $class,'Unexpected rights-fence exception class');
            if ($class===\RuntimeException::class) check(get_class($e)===\RuntimeException::class,'DB error must not become a conflict');
            check(!str_contains($e->getMessage(),'synthetic sensitive DB diagnostic'),'Database diagnostics leaked');
            return;
        }
        throw new \RuntimeException('Expected rights-fence refusal missing');
    }

    // NULL evidence must remain a real SQL NULL WHERE condition, not an empty string.
    $db=new RightsDb();$expected=snapshot($db);$media=service($db);
    $result=approve($media,$db,$expected);
    check($result['rights_status']==='authorized','Matching rights fence must approve');
    check(count($db->updates)===1,'Matching rights fence must make exactly one update');
    check(count($db->queries)===1,'Expected approval must use prepared byte-exact SQL');
    $wanted=['id'=>7,'asset_version'=>3,'rights_status'=>'pending','rights_evidence'=>null,
             'uploaded_by_ref'=>'importer:test-run','deleted_at'=>null];
    check($db->updates[0]['where']===$wanted,'Rights update lacks complete expected-state CAS conditions');
    check($db->updates[0]['table']==='rights_test_weact_media_assets','Rights fence namespace changed');
    check($db->updates[0]['data']===['rights_status'=>'authorized','rights_evidence'=>'User-directed stage migration'],'Rights fence changed unrelated columns');

    $db=new RightsDb();$db->row['rights_evidence']='Existing evidence';$expected=snapshot($db);
    approve(service($db),$db,$expected);
    check($db->updates[0]['where']['rights_evidence']==='Existing evidence','Non-null evidence must also be fenced');

    foreach ([['asset_version',4],['rights_status','rejected'],['rights_evidence','Operator denial'],['rights_evidence',''],['uploaded_by_ref','operator:someone-else']] as [$key,$newValue]) {
        $db=new RightsDb();$expected=snapshot($db);$db->row[$key]=$newValue;$before=$db->row;
        throws(fn()=>approve(service($db),$db,$expected),\Weact\Conflict::class);
        check($db->updates===[],'Stale pre-read state must refuse before writing');
        check($db->row===$before,'Stale pre-read state was overwritten');
    }

    // An operator can change the row after the fresh SELECT but before UPDATE.
    foreach ([['asset_version'=>4],['rights_status'=>'rejected','rights_evidence'=>'Operator rejected'],
              ['rights_evidence'=>'Operator note'],['rights_evidence'=>''],['uploaded_by_ref'=>'operator:other'],
              ['uploaded_by_ref'=>'IMPORTER:test-run'],
              ['deleted_at'=>'2026-10-09 01:00:00']] as $race) {
        $db=new RightsDb();$expected=snapshot($db);$db->race=$race;
        throws(fn()=>approve(service($db),$db,$expected),\Weact\Conflict::class);
        check(count($db->updates)===1,'Update-time race must be detected by one conditional update');
        foreach ($race as $key=>$value) check($db->row[$key]===$value,'CAS update overwrote concurrent operator state');
        check($db->row['rights_status']!== 'authorized','Lost CAS must not grant rights');
    }

    foreach (['review','Review ','Réview'] as $newEvidence) {
        $db=new RightsDb();$db->row['rights_evidence']='Review';$expected=snapshot($db);
        $db->race=['rights_evidence'=>$newEvidence];
        throws(fn()=>approve(service($db),$db,$expected),\Weact\Conflict::class);
        check(count($db->queries)===1 && count($db->updates)===1,'Evidence byte race must reach conditional SQL');
        check($db->row['rights_status']==='pending' && $db->row['rights_evidence']===$newEvidence,'Evidence byte race was overwritten');
    }

    // Changed rows must be exactly one; an unchanged matching update is not a new approval.
    $db=new RightsDb();$db->row['rights_status']='authorized';$db->row['rights_evidence']='User-directed stage migration';
    throws(fn()=>approve(service($db),$db,snapshot($db)),\Weact\Conflict::class);

    $base=snapshot(new RightsDb());
    $malformed=[[],array_diff_key($base,['rights_evidence'=>1]),array_replace($base,['extra'=>'no']),
        array_replace($base,['asset_version'=>'3']),array_replace($base,['asset_version'=>0]),
        array_replace($base,['rights_status'=>false]),array_replace($base,['rights_status'=>'bogus']),
        array_replace($base,['rights_evidence'=>false]),array_replace($base,['uploaded_by_ref'=>null]),
        array_replace($base,['uploaded_by_ref'=>123])];
    foreach ($malformed as $expected) {
        $db=new RightsDb();$before=$db->row;
        throws(fn()=>approve(service($db),$db,$expected),\DomainException::class);
        check($db->updates===[] && $db->row===$before,'Malformed expected state must not write');
    }

    foreach ([['viewer','importer:test-run'],['operator','operator:other']] as [$role,$actor]) {
        $db=new RightsDb();
        throws(fn()=>approve(service($db),$db,snapshot($db),$role,$actor),\DomainException::class);
        check($db->updates===[],'Unauthorized role must not write');
    }
    $db=new RightsDb();approve(service($db),$db,snapshot($db),'operator','importer:test-run');
    check(count($db->updates)===1,'Owning operator permission must remain compatible');

    $db=new RightsDb();$db->failUpdate=true;
    throws(fn()=>approve(service($db),$db,snapshot($db)),\RuntimeException::class);
    check(count($db->updates)===1 && $db->row['rights_status']==='pending','DB failure must not grant rights');

    // Existing five-argument callers retain the original unconditional behavior.
    $db=new RightsDb();$media=service($db);
    $media->approveRights($db->row['public_id'],'authorized','Existing caller approval','admin','operator:legacy');
    check($db->updates[0]['where']===['id'=>7],'Legacy five-argument behavior changed');
    check($db->queries===[],'Legacy callers must retain wpdb update path');
    $media->approveRights($db->row['public_id'],'authorized','Existing caller approval','admin','operator:legacy');
    check(count($db->updates)===2,'Legacy idempotent approval must remain accepted');
    echo "media rights fence assertions passed: $assertions\n";
}
