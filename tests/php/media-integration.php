<?php
// Explicit stage namespace only; wp eval-file wrapper.
global $wpdb;
if(wp_get_environment_type()!=='staging' || getenv('WEACT_STAGE_TEST_ALLOW')!=='1' || $wpdb->prefix!=='weactnew_')throw new RuntimeException('Explicit WEACT stage test namespace required');
if(!class_exists('Weact\\Media'))throw new RuntimeException('Media service not implemented');
global $wpdb;
$n=0;
function media_assert($actual,$expected,$message){global $n;$n++;if($actual!==$expected)throw new RuntimeException($message);}
$repo=new \Weact\Repository($wpdb);$media=new \Weact\Media($wpdb,new \Weact\Storage());
$uuid=wp_generate_uuid4();$actor='stage-media-test:'.$uuid;
$animal=$repo->save(['public_id'=>$uuid,'slug'=>'media-test-'.$uuid,'name'=>'합성 사진 테스트','species_code'=>'dog'],'admin',$actor,null);
$asset=null;
try{
    $image=imagecreatetruecolor(800,600);imagefill($image,0,0,imagecolorallocate($image,217,230,201));ob_start();imagepng($image);$bytes=ob_get_clean();imagedestroy($image);
    $asset=$media->ingest($uuid,$bytes,'image/png','../../synthetic.png','operator',$actor,$uuid);
    media_assert($asset['processing_status'],'pending','Accepted queue');
    media_assert(count($media->pendingUploads($uuid,'operator',$actor)),1,'Unattached upload recovers after reconnect');
    media_assert(count($media->pendingUploads($uuid,'operator','other-operator')),0,'Other operator cannot recover another upload');
    $duplicate=$media->ingest($uuid,$bytes,'image/png','synthetic.png','operator',$actor,$uuid);
    media_assert($duplicate['public_id'],$asset['public_id'],'Retry returns same asset');
    $ready=$media->process($asset['public_id'],'operator',$actor);
    media_assert($ready['processing_status'],'ready','Worker ready');
    $private=$media->previewServe($uuid,$asset['public_id'],'card_320',1,$animal['version'],'operator',$actor);
    media_assert($private['mime'],'image/webp','Owned unattached preview works');
    media_assert((int)$wpdb->get_var($wpdb->prepare("SELECT COUNT(*) FROM {$wpdb->prefix}weact_media_variants WHERE asset_id=%d",$ready['id'])),4,'Four stored variants');
    $media->process($asset['public_id'],'operator',$actor);
    media_assert((int)$wpdb->get_var($wpdb->prepare("SELECT COUNT(*) FROM {$wpdb->prefix}weact_media_variants WHERE asset_id=%d",$ready['id'])),4,'Worker retry has no duplicates');
    $animal=$media->setGallery($uuid,[['public_id'=>$asset['public_id'],'alt'=>'합성 이미지']], 'operator',$actor,$animal['version']);
    media_assert(count($media->pendingUploads($uuid,'operator',$actor)),0,'Attached photo excluded from recovery queue');
    $animal=$media->setGallery($uuid,[],'operator',$actor,$animal['version']);
    media_assert(count($media->pendingUploads($uuid,'operator',$actor)),0,'Removed photo never reappears as a pending upload');
    try{$media->previewServe($uuid,$asset['public_id'],'card_320',1,$animal['version'],'operator',$actor);throw new RuntimeException('Removed photo previewed');}catch(DomainException $expected){$n++;}
    $animal=$media->setGallery($uuid,[['public_id'=>$asset['public_id'],'alt'=>'합성 이미지']],'operator',$actor,$animal['version']);
    try{$repo->save(array_replace($animal,['publication_status'=>'published']),'operator',$actor,$animal['version'],'권리 미확인 테스트');throw new RuntimeException('Pending rights published');}catch(DomainException $expected){$n++;}
    media_assert($repo->get($uuid)['publication_status'],'draft','Failed publish rolls back');
    $media->approveRights($asset['public_id'],'self_created','합성 테스트 생성','operator',$actor);
    $animal=$repo->save(array_replace($animal,['publication_status'=>'published']),'operator',$actor,$animal['version'],'테스트 공개');
    $gallery=$media->publicGallery($animal);
    media_assert(count($gallery),1,'Ready authorized photo visible');
    media_assert($gallery[0]['detail_width'],800,'Detail metadata uses actual no-enlargement width');
    media_assert($gallery[0]['detail_height'],600,'Detail metadata uses actual height');
    media_assert(substr_count($gallery[0]['detail_srcset'],'800w'),1,'Duplicate responsive widths omitted');
    $homeParts=wp_parse_url(home_url());
    $localOptions=['headers'=>['Host'=>$homeParts['host'].(isset($homeParts['port'])?':'.$homeParts['port']:'')],'redirection'=>0];
    $detailResponse=wp_remote_get('http://nginx/?animal='.$uuid.'&utm_source=ignored',$localOptions);
    media_assert(wp_remote_retrieve_response_code($detailResponse),200,'Public detail HTTP200 with configured Host');
    $detailHtml=wp_remote_retrieve_body($detailResponse);
    media_assert(str_contains($detailHtml,'property="og:image"'),true,'Public detail has OG image');
    media_assert(str_contains($detailHtml,htmlspecialchars($gallery[0]['detail_url'],ENT_QUOTES)),true,'OG uses current authorized image');
    media_assert(str_contains($detailHtml,'utm_source=ignored'),false,'Canonical excludes tracking parameters');
    media_assert(str_contains($gallery[0]['url'],'originals'),false,'Original key absent');
    $served=$media->serve($uuid,$asset['public_id'],'card_320',1);
    media_assert($served['mime'],'image/webp','Gateway serves WebP');
    media_assert((new finfo(FILEINFO_MIME_TYPE))->buffer($served['bytes']),'image/webp','Real image body');
    $localUrl=preg_replace('#^http://localhost:[0-9]+#','http://nginx',$gallery[0]['url']);
    $response=wp_remote_get($localUrl);
    media_assert(wp_remote_retrieve_response_code($response),200,'Binary gateway HTTP200');
    media_assert((new finfo(FILEINFO_MIME_TYPE))->buffer(wp_remote_retrieve_body($response)),'image/webp','HTTP body not JSON encoded');
    $repo->save(array_replace($animal,['publication_status'=>'hidden']),'operator',$actor,$animal['version'],'철회 테스트');
    try{$media->serve($uuid,$asset['public_id'],'card_320',1);throw new RuntimeException('Hidden direct URL served');}catch(DomainException $expected){$n++;}
    media_assert(wp_remote_retrieve_response_code(wp_remote_get($localUrl)),404,'Hidden gateway HTTP404');
    $hiddenDetail=wp_remote_get('http://nginx/?animal='.$uuid,$localOptions);
    media_assert(wp_remote_retrieve_response_code($hiddenDetail),404,'Hidden detail HTTP404');
    media_assert(str_contains(wp_remote_retrieve_body($hiddenDetail),'property="og:image"'),false,'Hidden detail has no photo metadata');
    try{$media->ingest($uuid,'<?php echo 1;','image/png','bad.png','operator',$actor,wp_generate_uuid4());throw new RuntimeException('Spoof accepted');}catch(DomainException $expected){$n++;}
}finally{
    $storage=new \Weact\Storage();
    if($asset){foreach($wpdb->get_results($wpdb->prepare("SELECT object_key FROM {$wpdb->prefix}weact_media_variants WHERE asset_id=%d",$asset['id']),ARRAY_A)as$v){$storage->delete('derivatives',$v['object_key']);}
        $storage->delete('originals',$asset['original_key']);
        foreach(['animal_media','media_jobs','media_variants','upload_sessions']as$table){$wpdb->delete($wpdb->prefix.'weact_'.$table,['asset_id'=>$asset['id']]);}
        $wpdb->delete($wpdb->prefix.'weact_media_assets',['id'=>$asset['id']]);
    }
    $wpdb->delete($wpdb->prefix.'weact_upload_sessions',['actor_ref'=>$actor]);
    $wpdb->delete($wpdb->prefix.'weact_animal_state_events',['animal_id'=>$animal['id']]);
    $wpdb->delete($wpdb->prefix.'weact_animals',['id'=>$animal['id']]);
}
echo "$n media integration assertions passed\n";
