<?php
global $wpdb;
if(wp_get_environment_type()!=='staging' || getenv('WEACT_STAGE_TEST_ALLOW')!=='1' || $wpdb->prefix!=='weactnew_')throw new RuntimeException('Explicit stage scope required');
if(!class_exists('Weact\\GarbageCollector'))throw new RuntimeException('Garbage collector missing');
$storage=new \Weact\Storage();$p=$wpdb->prefix.'weact_';$uuid=wp_generate_uuid4();$actor='gc-test:'.$uuid;
$original="originals/$uuid/v1/source.png";$key="derivatives/$uuid/v1/webp-v1/card_320.webp";
$id=null;$a=0;$animal=null;$contentId=null;
function gc_assert($condition,$message){global $a;$a++;if(!$condition)throw new RuntimeException($message);}
function gc_check($result){if($result===false)throw new RuntimeException('Synthetic collection database operation failed');}
$ownedKeys=['originals'=>[$original],'derivatives'=>[$key]];
try{
    $storage->put('originals',$original,'synthetic-original','image/png');
    $storage->put('derivatives',$key,'synthetic-derivative','image/webp');
    gc_check($wpdb->insert($p.'media_assets',['public_id'=>$uuid,'original_key'=>$original,'original_sha256'=>hash('sha256','synthetic-original'),'original_filename'=>'gc-test-'.$uuid,'mime_type'=>'image/png','byte_size'=>18,'processing_status'=>'ready','rights_status'=>'self_created','uploaded_by_ref'=>$actor,'created_at'=>gmdate('Y-m-d H:i:s',time()-8*86400)]));$id=(int)$wpdb->insert_id;
    gc_check($wpdb->insert($p.'media_variants',['asset_id'=>$id,'variant'=>'card_320','version'=>1,'object_key'=>$key,'mime_type'=>'image/webp','byte_size'=>20,'width_px'=>1,'height_px'=>1,'sha256'=>hash('sha256','synthetic-derivative'),'created_at'=>gmdate('Y-m-d H:i:s',time()-8*86400)]));
    $real=new \Weact\GarbageCollector($wpdb,$storage);
    gc_assert($real->plan($uuid)['candidates']===[],'young S3 object retained despite old DB manifest');
    // An injected logical clock tests seven-day grace against real, owned synthetic objects.
    // Production/CLI never accept a clock override.
    $gc=new \Weact\GarbageCollector($wpdb,$storage,fn()=>time()+8*86400);
    $plan=$gc->plan($uuid);gc_assert(count($plan['candidates'])===1,'owned aged candidate');
    gc_assert($storage->get('originals',$original)==='synthetic-original','dry-run retains original');
    gc_assert($storage->get('derivatives',$key)==='synthetic-derivative','dry-run retains derivative');
    try{$gc->apply($uuid,str_repeat('0',64));gc_assert(false,'stale plan accepted');}catch(\DomainException $e){gc_assert(true,'stale plan rejected');}
    gc_assert($wpdb->get_var($wpdb->prepare("SELECT deleted_at FROM {$p}media_assets WHERE id=%d",$id))===null,'stale plan cannot retire asset');
    $repo=new \Weact\Repository($wpdb);$media=new \Weact\Media($wpdb,$storage);
    $animal=$repo->save(['public_id'=>wp_generate_uuid4(),'slug'=>'gc-'.$uuid,'name'=>'합성정리-'.$uuid,'species_code'=>'dog'],'admin',$actor,null);
    $animal=$media->setGallery($animal['public_id'],[['public_id'=>$uuid,'alt'=>'own synthetic']], 'admin',$actor,$animal['version']);
    gc_assert($gc->plan($uuid)['candidates']===[],'private gallery reference protected');
    $animal=$media->setGallery($animal['public_id'],[], 'admin',$actor,$animal['version']);
    gc_check($wpdb->insert($p.'contents',['public_id'=>wp_generate_uuid4(),'kind'=>'story','slug'=>'gc-'.$uuid,'title'=>'합성정리-'.$uuid,'publication_status'=>'draft','author_ref'=>$actor]));$contentId=(int)$wpdb->insert_id;
    gc_check($wpdb->insert($p.'content_media',['content_id'=>$contentId,'asset_id'=>$id,'position'=>0,'role'=>'cover']));
    gc_assert($gc->plan($uuid)['candidates']===[],'private content reference protected');
    gc_check($wpdb->delete($p.'content_media',['content_id'=>$contentId,'asset_id'=>$id]));
    gc_check($wpdb->insert($p.'media_jobs',['asset_id'=>$id,'asset_version'=>1,'pipeline_version'=>'webp-v1','idempotency_key'=>'gc-'.$uuid,'state'=>'queued']));
    gc_assert($gc->plan($uuid)['candidates']===[],'live jobs protected');
    try{$gc->apply($uuid,$plan['plan_hash']);gc_assert(false,'changed job plan accepted');}catch(\DomainException $e){gc_assert(true,'changed protection rejected');}
    gc_check($wpdb->delete($p.'media_jobs',['asset_id'=>$id]));
    gc_check($wpdb->insert($p.'upload_sessions',['public_id'=>wp_generate_uuid4(),'staging_key'=>'staging/'.$uuid.'/input','expected_bytes'=>18,'expected_mime'=>'image/png','actor_ref'=>$actor,'asset_id'=>$id,'state'=>'accepted','expires_at'=>gmdate('Y-m-d H:i:s',time()+900),'idempotency_key'=>'gc-upload-'.$uuid]));
    gc_assert($gc->plan($uuid)['candidates']===[],'accepted recovery protected');
    gc_check($wpdb->delete($p.'upload_sessions',['asset_id'=>$id]));
    $plan=$gc->plan($uuid);
    $other=new wpdb(DB_USER,DB_PASSWORD,DB_NAME,DB_HOST);$other->suppress_errors(true);
    $lock='weact-gc-'.substr(hash('sha256',$p.'|'.$uuid),0,48);
    try{
        gc_assert((int)$other->get_var($other->prepare('SELECT GET_LOCK(%s,0)',$lock))===1,'independent connection owns collector lock');
        try{$gc->apply($uuid,$plan['plan_hash']);gc_assert(false,'concurrent collector allowed');}
        catch(\DomainException $e){gc_assert(true,'concurrent collector blocked');}
    }finally{$other->get_var($other->prepare('SELECT RELEASE_LOCK(%s)',$lock));$other->close();}
    gc_assert($wpdb->get_var($wpdb->prepare("SELECT deleted_at FROM {$p}media_assets WHERE id=%d",$id))===null,'concurrent rejection preserves asset');
    $fault=static function($pre,$args,$url)use($uuid){if(($args['method']??'')==='DELETE' && str_contains($url,'/derivatives/'.$uuid.'/'))return new WP_Error('synthetic_timeout','Synthetic timeout');return $pre;};
    add_filter('pre_http_request',$fault,10,3);
    try{$result=$gc->apply($uuid,$plan['plan_hash']);gc_assert($result['failed']===1 && $result['deleted']===0,'transport failure reported');}
    finally{remove_filter('pre_http_request',$fault,10);}
    gc_assert($wpdb->get_var($wpdb->prepare("SELECT processing_status FROM {$p}media_assets WHERE id=%d",$id))==='deleted','failed delete leaves attachment tombstone');
    try{$media->setGallery($animal['public_id'],[['public_id'=>$uuid]],'admin',$actor,$animal['version']);gc_assert(false,'retired asset attached');}
    catch(\DomainException $e){gc_assert(true,'retired asset attachment blocked');}
    try{$media->process($uuid,'admin',$actor);gc_assert(false,'retired asset worker ran');}
    catch(\DomainException $e){gc_assert(true,'retired asset worker blocked');}
    gc_assert($storage->get('derivatives',$key)==='synthetic-derivative','failed object retained for retry');
    $again=$gc->plan($uuid);$result=$gc->apply($uuid,$again['plan_hash']);
    gc_assert($result['deleted']===1 && $result['failed']===0,'bounded retry deletes exact derivative');
    gc_assert($storage->get('originals',$original)==='synthetic-original','private original preserved after apply');
    gc_assert((int)$wpdb->get_var($wpdb->prepare("SELECT COUNT(*) FROM {$p}media_variants WHERE asset_id=%d",$id))===0,'successful manifest removed');
    gc_assert($gc->plan($uuid)['candidates']===[],'rerun has no duplicate work');
    echo "$a garbage collection assertions passed\n";
}finally{
    if($contentId){gc_check($wpdb->delete($p.'content_media',['content_id'=>$contentId]));gc_check($wpdb->delete($p.'contents',['id'=>$contentId,'slug'=>'gc-'.$uuid,'author_ref'=>$actor]));}
    if($animal){
        $own=$repo->get($animal['public_id']);
        if(!$own || $own['slug']!=='gc-'.$uuid || $own['name']!=='합성정리-'.$uuid)throw new RuntimeException('Synthetic collection animal ownership failed');
        foreach(['animal_media','animal_content','animal_state_events','external_links']as$table)gc_check($wpdb->delete($p.$table,['animal_id'=>$animal['id']]));
        gc_check($wpdb->delete($p.'animals',['id'=>$animal['id'],'slug'=>'gc-'.$uuid]));
    }
    if($id){
        $row=$wpdb->get_row($wpdb->prepare("SELECT public_id,uploaded_by_ref,original_key FROM {$p}media_assets WHERE id=%d",$id),ARRAY_A);
        if(!$row || $row['public_id']!==$uuid || $row['uploaded_by_ref']!==$actor || $row['original_key']!==$original)throw new RuntimeException('Synthetic collection cleanup ownership failed');
        foreach(['media_variants','media_jobs','upload_sessions']as$table)gc_check($wpdb->delete($p.$table,['asset_id'=>$id]));
        gc_check($wpdb->delete($p.'media_assets',['id'=>$id,'public_id'=>$uuid,'uploaded_by_ref'=>$actor]));
    }
    foreach($ownedKeys as$kind=>$keys)foreach($keys as$ownKey)$storage->delete($kind,$ownKey);
}
