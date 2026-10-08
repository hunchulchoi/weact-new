<?php
global $wpdb;
if(wp_get_environment_type()!=='staging' || getenv('WEACT_STAGE_TEST_ALLOW')!=='1' || $wpdb->prefix!=='weactnew_')throw new RuntimeException('Explicit WEACT stage scope required');
if(!class_exists('Weact\\Maintenance'))throw new RuntimeException('Queue maintenance service missing');
global $n;
$n=0;
function maintenance_assert($actual,$expected,$message){global $n;$n++;if($actual!==$expected)throw new RuntimeException($message);}
$repo=new \Weact\Repository($wpdb);$storage=new \Weact\Storage();$media=new \Weact\Media($wpdb,$storage);$maintenance=new \Weact\Maintenance($wpdb,$media);
$uuid=wp_generate_uuid4();$actor='maintenance-test:'.$uuid;$asset=null;$contentId=null;
$priorSchedule=wp_next_scheduled('weact_media_tick');$workerSetting=getenv('WEACT_WORKER_ENABLED');
$animal=$repo->save(['public_id'=>$uuid,'slug'=>'maintenance-'.$uuid,'name'=>'합성 유지보수 테스트','species_code'=>'dog'],'admin',$actor,null);
$fault=function($pre,$args,$url){if($args['method']==='GET' && str_contains($url,'weact-new/originals/'))return new WP_Error('test_timeout','synthetic transport failure');return $pre;};
try{
    putenv('WEACT_WORKER_ENABLED=1');
    \Weact\Maintenance::ensureSchedule();$schedule=wp_next_scheduled('weact_media_tick');
    maintenance_assert(is_int($schedule),true,'Minute schedule is registered');
    \Weact\Maintenance::ensureSchedule();maintenance_assert(wp_next_scheduled('weact_media_tick'),$schedule,'Repeated scheduling is idempotent');
    putenv('WEACT_WORKER_ENABLED='.($workerSetting===false?'0':$workerSetting));
    foreach([[0,[]],[21,[]],[1,['bad']],[1,['bad;sql']]]as$args){try{$maintenance->runQueue(...$args);throw new RuntimeException('Unsafe queue input accepted');}catch(DomainException $expected){$n++;}}
    $im=imagecreatetruecolor(800,600);ob_start();imagepng($im);$bytes=ob_get_clean();imagedestroy($im);
    $asset=$media->ingest($uuid,$bytes,'image/png','synthetic.png','admin',$actor,$uuid);
    $jobWhere=['asset_id'=>$asset['id']];
    add_filter('pre_http_request',$fault,10,3);
    $report=$maintenance->runQueue(1,[$asset['public_id']]);
    maintenance_assert($report['retry_wait'],1,'Transport timeout schedules retry');
    $job=$wpdb->get_row($wpdb->prepare("SELECT * FROM {$wpdb->prefix}weact_media_jobs WHERE asset_id=%d",$asset['id']),ARRAY_A);
    maintenance_assert($job['state'],'retry_wait','Persisted retry state');
    maintenance_assert((int)$job['attempts'],1,'First attempt counted');
    maintenance_assert(str_contains(json_encode($report),'synthetic transport failure'),false,'Exception details absent from report');
    maintenance_assert($maintenance->runQueue(1,[$asset['public_id']])['processed'],0,'Backoff is respected');
    remove_filter('pre_http_request',$fault,10);
    $wpdb->update($wpdb->prefix.'weact_media_jobs',['available_at'=>'2000-01-01 00:00:00'], $jobWhere);
    maintenance_assert($maintenance->runQueue(1,[$asset['public_id']])['succeeded'],1,'Retry resumes successfully');
    maintenance_assert((int)$wpdb->get_var($wpdb->prepare("SELECT COUNT(*) FROM {$wpdb->prefix}weact_media_variants WHERE asset_id=%d",$asset['id'])),4,'No duplicate variants');
    maintenance_assert($maintenance->runQueue(1,[$asset['public_id']])['processed'],0,'Successful job is idempotent');
    // A derivative PUT timed out after partial writes. Retry uses immutable deterministic keys.
    $putFault=function($pre,$args,$url){if($args['method']==='PUT' && str_contains($url,'card_640.webp'))return new WP_Error('test_put_timeout','synthetic derivative timeout');return $pre;};
    $wpdb->update($wpdb->prefix.'weact_media_assets',['processing_status'=>'pending'],['id'=>$asset['id']]);
    $wpdb->update($wpdb->prefix.'weact_media_jobs',['state'=>'queued','attempts'=>0],$jobWhere);
    add_filter('pre_http_request',$putFault,10,3);
    maintenance_assert($maintenance->runQueue(1,[$asset['public_id']])['retry_wait'],1,'Partial derivative upload retries');
    remove_filter('pre_http_request',$putFault,10);
    $wpdb->update($wpdb->prefix.'weact_media_jobs',['available_at'=>'2000-01-01 00:00:00'],$jobWhere);
    maintenance_assert($maintenance->runQueue(1,[$asset['public_id']])['succeeded'],1,'Partial derivative retry succeeds');
    maintenance_assert((int)$wpdb->get_var($wpdb->prepare("SELECT COUNT(*) FROM {$wpdb->prefix}weact_media_variants WHERE asset_id=%d",$asset['id'])),4,'Partial retry has exactly four manifests');
    // A terminated process left a running lease. A live lease must remain untouched.
    $wpdb->update($wpdb->prefix.'weact_media_assets',['processing_status'=>'processing'],['id'=>$asset['id']]);
    $wpdb->update($wpdb->prefix.'weact_media_jobs',['state'=>'running','attempts'=>2,'lease_until'=>gmdate('Y-m-d H:i:s',time()+120)],$jobWhere);
    maintenance_assert($maintenance->runQueue(1,[$asset['public_id']])['processed'],0,'Live lease is protected');
    $wpdb->update($wpdb->prefix.'weact_media_jobs',['lease_until'=>'2000-01-01 00:00:00'],$jobWhere);
    maintenance_assert($maintenance->runQueue(1,[$asset['public_id']])['succeeded'],1,'Expired lease resumes');
    $wpdb->update($wpdb->prefix.'weact_media_assets',['processing_status'=>'processing'],['id'=>$asset['id']]);
    $wpdb->update($wpdb->prefix.'weact_media_jobs',['state'=>'running','attempts'=>3,'lease_until'=>'2000-01-01 00:00:00'],$jobWhere);
    maintenance_assert($maintenance->runQueue(1,[$asset['public_id']])['failed'],1,'Exhausted expired lease reaches failed');
    maintenance_assert($wpdb->get_var($wpdb->prepare("SELECT processing_status FROM {$wpdb->prefix}weact_media_assets WHERE id=%d",$asset['id'])),'failed','Dead job asset updated');
    $status=$maintenance->status(10,[$asset['public_id']]);
    maintenance_assert($status['states']['failed'],1,'Failed work is visible in status');
    maintenance_assert($status['failures'][0]['error_code'],'retry_exhausted','Dead-letter error code visible');
    // Dry-run never deletes originals. Recovery uploads and private references stay protected.
    $wpdb->update($wpdb->prefix.'weact_media_assets',['created_at'=>'2000-01-01 00:00:00'],['id'=>$asset['id']]);
    $wpdb->query($wpdb->prepare("UPDATE {$wpdb->prefix}weact_media_variants SET created_at='2000-01-01 00:00:00' WHERE asset_id=%d",$asset['id']));
    maintenance_assert(count($maintenance->orphanPlan(20,[$asset['public_id']])['derivatives']),0,'Unlinked accepted upload remains recoverable');
    $animal=$media->setGallery($uuid,[['public_id'=>$asset['public_id']]],'admin',$actor,$animal['version']);
    maintenance_assert(count($maintenance->orphanPlan(20,[$asset['public_id']])['derivatives']),0,'Draft gallery is protected');
    $animal=$media->setGallery($uuid,[],'admin',$actor,$animal['version']);
    $plan=$maintenance->orphanPlan(20,[$asset['public_id']]);
    maintenance_assert(count($plan['derivatives']),4,'Detached old derivatives are candidates');
    maintenance_assert($plan['dry_run'],true,'Only dry run is implemented');
    $wpdb->insert($wpdb->prefix.'weact_contents',['public_id'=>wp_generate_uuid4(),'slug'=>'maintenance-'.$uuid,'title'=>'합성 비공개 소식','kind'=>'story','publication_status'=>'draft']);
    $contentId=(int)$wpdb->insert_id;
    maintenance_assert($contentId>0,true,'Synthetic content is created');
    $wpdb->insert($wpdb->prefix.'weact_content_media',['content_id'=>$contentId,'asset_id'=>$asset['id'],'position'=>0,'role'=>'gallery']);
    maintenance_assert(count($maintenance->orphanPlan(20,[$asset['public_id']])['derivatives']),0,'Private content reference is protected');
    $wpdb->delete($wpdb->prefix.'weact_content_media',['content_id'=>$contentId]);
    maintenance_assert(isset($plan['originals']),false,'Originals never deletion candidates');
    maintenance_assert($storage->get('originals',$asset['original_key']),$bytes,'Private original survives dry run');
    foreach($plan['derivatives']as$row){maintenance_assert(str_starts_with($storage->get('derivatives',$row['key']),'RIFF'),true,'Dry-run does not delete derivative');}
    $wpdb->update($wpdb->prefix.'weact_media_jobs',['state'=>'queued','attempts'=>0],$jobWhere);
    maintenance_assert(count($maintenance->orphanPlan(20,[$asset['public_id']])['derivatives']),0,'Queued job protects old derivatives');
}finally{
    putenv('WEACT_WORKER_ENABLED='.($workerSetting===false?'0':$workerSetting));
    if(!$priorSchedule && isset($schedule))wp_unschedule_event($schedule,'weact_media_tick');
    if($contentId){$wpdb->delete($wpdb->prefix.'weact_content_media',['content_id'=>$contentId]);$wpdb->delete($wpdb->prefix.'weact_contents',['id'=>$contentId]);}
    remove_filter('pre_http_request',$fault,10);
    if(isset($putFault))remove_filter('pre_http_request',$putFault,10);
    if($asset){foreach($wpdb->get_results($wpdb->prepare("SELECT object_key FROM {$wpdb->prefix}weact_media_variants WHERE asset_id=%d",$asset['id']),ARRAY_A)as$row)$storage->delete('derivatives',$row['object_key']);
        $storage->delete('originals',$asset['original_key']);
        foreach(['animal_media','media_jobs','media_variants','upload_sessions']as$table)$wpdb->delete($wpdb->prefix.'weact_'.$table,['asset_id'=>$asset['id']]);
        $wpdb->delete($wpdb->prefix.'weact_media_assets',['id'=>$asset['id']]);
    }
    $wpdb->delete($wpdb->prefix.'weact_animal_state_events',['animal_id'=>$animal['id']]);$wpdb->delete($wpdb->prefix.'weact_animals',['id'=>$animal['id']]);
}
echo "$n maintenance assertions passed\n";
