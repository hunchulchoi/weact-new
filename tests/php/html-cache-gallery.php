<?php
global $wpdb;
$run=getenv('WEACT_TEST_RUN_ID');$mode=getenv('WEACT_TEST_MODE');
if(wp_get_environment_type()!=='staging' || getenv('WEACT_STAGE_TEST_ALLOW')!=='1' || $wpdb->prefix!=='weactnew_' || !preg_match('/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/D',$run?:''))throw new RuntimeException('Explicit gallery cache test scope required');
$p=$wpdb->prefix.'weact_';$actor='cache-gallery:'.$run;$slug='cache-gallery-'.$run;
$repo=new \Weact\Repository($wpdb);$storage=new \Weact\Storage();$media=new \Weact\Media($wpdb,$storage);
function gallery_cache_check($result){if($result===false)throw new RuntimeException('Gallery cache fixture database operation failed');}
function gallery_cache_delete($storage,$kind,$key){
    // Only exact owned keys reach this helper. Retried DELETE is idempotent;
    // persistent failure remains visible and leaves the asset manifest for retry.
    for($attempt=1;$attempt<=3;$attempt++){
        try{$storage->delete($kind,$key);return;}
        catch(RuntimeException $e){if($attempt===3)throw $e;}
    }
}
function gallery_cache_cleanup($wpdb,$p,$run,$storage,$repo){
    $actor='cache-gallery:'.$run;$slug='cache-gallery-'.$run;
    $uuid=$wpdb->get_var($wpdb->prepare("SELECT public_id FROM {$p}animals WHERE slug=%s",$slug));
    if($wpdb->last_error)throw new RuntimeException('Gallery cache cleanup query failed');
    if($uuid){
        $row=$repo->get($uuid);if(!$row || $row['slug']!==$slug || $row['name']!=='합성캐시사진-'.$run)throw new RuntimeException('Gallery cache ownership failed');
        foreach(['animal_media','animal_content','animal_state_events','external_links']as$table)gallery_cache_check($wpdb->delete($p.$table,['animal_id'=>$row['id']]));
        gallery_cache_check($wpdb->delete($p.'upload_sessions',['owner_animal_id'=>$row['id'],'actor_ref'=>$actor]));
        gallery_cache_check($wpdb->delete($p.'animals',['id'=>$row['id'],'slug'=>$slug]));
    }
    $assets=$wpdb->get_results($wpdb->prepare("SELECT * FROM {$p}media_assets WHERE uploaded_by_ref=%s",$actor),ARRAY_A);
    if($wpdb->last_error)throw new RuntimeException('Gallery cache cleanup query failed');
    foreach($assets as$asset){
        if($asset['original_filename']!=='cache-gallery-'.$run.'.png' || !str_starts_with($asset['original_key'],'originals/'.$asset['public_id'].'/'))throw new RuntimeException('Gallery cache asset ownership failed');
        foreach(['animal_media','content_media']as$table)if((int)$wpdb->get_var($wpdb->prepare("SELECT COUNT(*) FROM {$p}{$table} WHERE asset_id=%d",$asset['id']))>0 || $wpdb->last_error)throw new RuntimeException('Gallery cache shared asset protected');
        $keys=$wpdb->get_col($wpdb->prepare("SELECT object_key FROM {$p}media_variants WHERE asset_id=%d",$asset['id']));if($wpdb->last_error)throw new RuntimeException('Gallery cache manifest query failed');
        foreach($keys as$key){if(!str_starts_with($key,'derivatives/'.$asset['public_id'].'/'))throw new RuntimeException('Gallery cache object scope failed');gallery_cache_delete($storage,'derivatives',$key);}
        gallery_cache_delete($storage,'originals',$asset['original_key']);
        foreach(['media_variants','media_jobs','upload_sessions']as$table)gallery_cache_check($wpdb->delete($p.$table,['asset_id'=>$asset['id']]));
        gallery_cache_check($wpdb->delete($p.'media_assets',['id'=>$asset['id'],'uploaded_by_ref'=>$actor]));
    }
}
if($mode==='cleanup'){gallery_cache_cleanup($wpdb,$p,$run,$storage,$repo);echo "gallery cache cleanup done\n";return;}
if($mode==='setup'){
    try{
        if($wpdb->get_var($wpdb->prepare("SELECT COUNT(*) FROM {$p}animals WHERE slug=%s",$slug)) || $wpdb->last_error)throw new RuntimeException('Gallery cache fixture collision');
        $animal=$repo->save(['public_id'=>wp_generate_uuid4(),'slug'=>$slug,'name'=>'합성캐시사진-'.$run,'species_code'=>'dog'],'admin',$actor,null);
        $filename='fixtures/images/synthetic-001.png';
        if(!is_file('/workspace/'.$filename))throw new RuntimeException('Synthetic source unavailable');
        $asset=$media->ingest($animal['public_id'],file_get_contents('/workspace/'.$filename),'image/png','cache-gallery-'.$run.'.png','admin',$actor,$run);
        $asset=$media->process($asset['public_id'],'admin',$actor);$media->approveRights($asset['public_id'],'self_created','Synthetic cache regression','admin',$actor);
        $animal=$media->setGallery($animal['public_id'],[['public_id'=>$asset['public_id'],'alt'=>'합성캐시사진']], 'admin',$actor,$animal['version']);
        $animal=$repo->save(array_replace($animal,['publication_status'=>'published','application_status'=>'open','adoption_application_url'=>'https://example.org/cache-gallery']), 'admin',$actor,$animal['version'],'Synthetic cache publish');
        echo 'WEACT_TEST_ANIMAL='.$animal['public_id']."\n";echo 'WEACT_TEST_ASSET='.$asset['public_id']."\n";return;
    }catch(Throwable $e){gallery_cache_cleanup($wpdb,$p,$run,$storage,$repo);throw new RuntimeException('Gallery cache fixture setup failed');}
}
$uuid=$wpdb->get_var($wpdb->prepare("SELECT public_id FROM {$p}animals WHERE slug=%s",$slug));$animal=$uuid?$repo->get($uuid):null;
if($wpdb->last_error || !$animal || $animal['name']!=='합성캐시사진-'.$run)throw new RuntimeException('Gallery cache fixture unavailable');
if($mode==='adopt'){$repo->save(array_replace($animal,['adoption_status'=>'adopted']),'admin',$actor,$animal['version'],'Synthetic cache adopted');echo "adopted\n";return;}
if($mode==='revoke'){
    $uuid=$wpdb->get_var($wpdb->prepare("SELECT public_id FROM {$p}media_assets WHERE uploaded_by_ref=%s",$actor));
    if($wpdb->last_error || !$uuid)throw new RuntimeException('Owned photo unavailable');
    $media->approveRights($uuid,'pending','Synthetic revocation','admin',$actor);echo "revoked\n";return;
}
throw new RuntimeException('Invalid gallery cache fixture mode');
