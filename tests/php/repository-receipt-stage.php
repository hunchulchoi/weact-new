<?php
global $wpdb;
if(wp_get_environment_type()!=='staging' || getenv('WEACT_STAGE_TEST_ALLOW')!=='1'
    || $wpdb->prefix!=='weactnew_' || getenv('WEACT_DATA_SCOPE')!=='weact-new')throw new RuntimeException('Explicit WEACT stage scope required');
$run=wp_generate_uuid4();$tag=substr(str_replace('-','',$run),0,12);
$table='weactnew_test_receipt_'.$tag;$p=$wpdb->prefix.'weact_';
if(!preg_match('/^weactnew_test_receipt_[0-9a-f]{12}$/D',$table))throw new RuntimeException('Unsafe test table');
$ids=[wp_generate_uuid4(),wp_generate_uuid4(),wp_generate_uuid4()];$actor='test:receipt:'.$run;
$repo=new Weact\Repository($wpdb);$assertions=0;$createdTable=false;
$check=function($ok,$message)use(&$assertions){$assertions++;if(!$ok)throw new RuntimeException($message);};
$input=function($uuid)use($tag){return ['public_id'=>$uuid,'slug'=>'receipt-'.$tag.'-'.substr($uuid,0,8),
    'name'=>'합성 receipt '.$tag,'species_code'=>'dog','sex'=>'unknown','publication_status'=>'draft'];};
$countQuery=function($sql)use($wpdb){
    $value=$wpdb->get_var($sql);
    if($wpdb->last_error || $value===null || !ctype_digit((string)$value))throw new RuntimeException('Receipt count query failed');
    return (int)$value;
};
$count=function($uuid)use($wpdb,$table,$countQuery){return $countQuery($wpdb->prepare("SELECT COUNT(*) FROM `$table` WHERE public_id=%s",$uuid));};
$write=function($animal)use($wpdb,$table){
    if($wpdb->insert($table,['public_id'=>$animal['public_id'],'animal_id'=>$animal['id'],'version'=>$animal['version'],
        'snapshot_sha256'=>hash('sha256',wp_json_encode($animal))])===false)throw new RuntimeException('Receipt insert failed');
};
try {
    foreach($ids as $uuid){
        $existing=$repo->get($uuid);
        if($wpdb->last_error)throw new RuntimeException('Fixture preflight lookup failed');
        $check($existing===null,'Own UUID absent before test');
    }
    $check($wpdb->query("CREATE TABLE `$table` (id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,public_id VARCHAR(36) NOT NULL,
        animal_id BIGINT UNSIGNED NOT NULL REFERENCES {$p}animals(id),version BIGINT UNSIGNED NOT NULL,snapshot_sha256 CHAR(64) NOT NULL,
        UNIQUE KEY own_receipt_version(animal_id,version)) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci")!==false,'Own receipt table created');
    $createdTable=true;$calls=0;
    $created=$repo->save($input($ids[0]),'admin',$actor,null,'',function($animal)use(&$calls,$check,$write,$ids){
        $calls++;$check($animal['public_id']===$ids[0] && $animal['version']===1,'Callback sees stored UUID/version');$write($animal);
    });
    $check($calls===1 && $count($ids[0])===1,'Creation and receipt committed together');
    $check($repo->get($ids[0])['version']===1,'Committed entity exists');
    try{$repo->save($input($ids[1]),'admin',$actor,null,'',function($animal)use($write){$write($animal);throw new RuntimeException('synthetic receipt failure');});
        throw new RuntimeException('Receipt failure ignored');
    }catch(RuntimeException $e){$check($e->getMessage()==='synthetic receipt failure','Original receipt exception propagated');}
    $check($repo->get($ids[1])===null && $count($ids[1])===0,'Failed creation leaves neither entity nor receipt');
    $updated=$repo->save(['public_id'=>$ids[0],'publication_status'=>'published'],'admin',$actor,$created['version'],'합성 receipt publish',$write);
    $check($updated['version']===2 && $count($ids[0])===2,'Update and second receipt committed');
    $eventsBefore=$countQuery($wpdb->prepare("SELECT COUNT(*) FROM {$p}animal_state_events WHERE animal_id=%d",$updated['id']));
    try{$repo->save(['public_id'=>$ids[0],'name'=>'합성 changed receipt '.$tag,'publication_status'=>'hidden'],'admin',$actor,2,'합성 failure',
        function($animal)use($write){$write($animal);throw new RuntimeException('synthetic update receipt failure');});
        throw new RuntimeException('Update receipt failure ignored');
    }catch(RuntimeException $e){$check($e->getMessage()==='synthetic update receipt failure','Update callback exception propagated');}
    $after=$repo->get($ids[0]);
    $check($after['version']===2 && $after['name']===$created['name'] && $after['publication_status']==='published','Prior entity projection retained');
    $check($count($ids[0])===2,'Failed update receipt rolled back');
    $check($countQuery($wpdb->prepare("SELECT COUNT(*) FROM {$p}animal_state_events WHERE animal_id=%d",$after['id']))===$eventsBefore,'Failed state events rolled back');
    $called=false;
    try{$repo->save(['public_id'=>$ids[0],'weight_kg'=>-1],'admin',$actor,2,'',function()use(&$called){$called=true;});
        throw new RuntimeException('Invalid domain accepted');
    }catch(DomainException $e){$check(!$called,'Domain rejection never calls receipt');}
    $reads=0;$called=false;
    $missingProjection=function($sql)use(&$reads,$ids){
        if(str_starts_with($sql,'SELECT a.*,s.code species_code') && str_contains($sql,$ids[2])){
            $reads++;if($reads===2)return str_replace($ids[2],'00000000-0000-4000-8000-000000000000',$sql);
        }
        return $sql;
    };
    add_filter('query',$missingProjection,PHP_INT_MAX);
    try{
        try{$repo->save($input($ids[2]),'admin',$actor,null,'',function()use(&$called){$called=true;});throw new RuntimeException('Missing stored projection accepted');}
        catch(RuntimeException $e){$check($e->getMessage()==='Saved record query failed','Missing final read rejected before commit');}
    }finally{remove_filter('query',$missingProjection,PHP_INT_MAX);}
    $check(!$called && $repo->get($ids[2])===null && $count($ids[2])===0,'Missing final read rolls back with no receipt invocation');
    $suppressed=$wpdb->suppress_errors(true);
    try{
        try{$countQuery("SELECT COUNT(*) FROM `{$table}_missing`");throw new RuntimeException('Failed receipt count accepted');}
        catch(RuntimeException $e){$check($e->getMessage()==='Receipt count query failed','Failed lookup cannot prove absence');}
    }finally{$wpdb->suppress_errors($suppressed);}
} finally {
    // Drop only the exact random table created by this run before removing its FK target.
    if($createdTable && $wpdb->query("DROP TABLE `$table`")===false)throw new RuntimeException('Own receipt table cleanup failed');
    foreach($ids as $uuid){
        $row=$repo->get($uuid);if($wpdb->last_error)throw new RuntimeException('Fixture cleanup lookup failed; preserve');if(!$row)continue;
        $expected=$input($uuid);
        if($row['name']!==$expected['name'] || $row['slug']!==$expected['slug'])throw new RuntimeException('Own fixture identity changed; preserve');
        foreach(['animal_media'=>'animal_id','animal_content'=>'animal_id','external_links'=>'animal_id','upload_sessions'=>'owner_animal_id','source_records'=>'animal_id'] as $name=>$column){
            if($countQuery($wpdb->prepare("SELECT COUNT(*) FROM {$p}{$name} WHERE {$column}=%d",$row['id']))!==0)throw new RuntimeException('Own fixture referenced; preserve');
        }
        $other=$countQuery($wpdb->prepare("SELECT COUNT(*) FROM {$p}animal_state_events WHERE animal_id=%d AND actor_ref<>%s",$row['id'],$actor));
        if($other!==0)throw new RuntimeException('Other actor events; preserve');
        if($wpdb->delete($p.'animal_state_events',['animal_id'=>$row['id'],'actor_ref'=>$actor])===false
            || $wpdb->delete($p.'animals',['id'=>$row['id'],'public_id'=>$uuid,'slug'=>$expected['slug'],'name'=>$expected['name']])!==1){
            throw new RuntimeException('Own receipt fixture cleanup failed');
        }
    }
}
echo 'repository stage receipt assertions passed: '.$assertions."\n";
