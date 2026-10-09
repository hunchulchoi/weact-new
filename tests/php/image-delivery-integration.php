<?php
global $wpdb,$n;
if(wp_get_environment_type()!=='staging'||getenv('WEACT_STAGE_TEST_ALLOW')!=='1'||$wpdb->prefix!=='weactnew_')throw new RuntimeException('Explicit image delivery test scope required');
$run=wp_generate_uuid4();putenv('WEACT_TEST_RUN_ID='.$run);putenv('WEACT_TEST_MODE=setup');
$n=0;$oldServer=$_SERVER;$variant=null;
function delivery_assert($condition,$message){global $n;$n++;if(!$condition)throw new RuntimeException($message);}
try{
    ob_start();require '/workspace/tests/php/html-cache-gallery.php';$out=ob_get_clean();
    preg_match('/WEACT_TEST_ANIMAL=([a-f0-9-]{36})/',$out,$animalMatch);preg_match('/WEACT_TEST_ASSET=([a-f0-9-]{36})/',$out,$assetMatch);
    delivery_assert(isset($animalMatch[1],$assetMatch[1]),'fixture markers required');
    $repo=new \Weact\Repository($wpdb);$storage=new \Weact\Storage();$media=new \Weact\Media($wpdb,$storage);
    $row=$repo->get($animalMatch[1]);$gallery=$media->publicGallery($row);
    delivery_assert(preg_match('~/v1/[a-f0-9]{64}/card_640\.webp~',$gallery[0]['url'])===1,'gallery URL includes current content digest');
    $p=$wpdb->prefix.'weact_';
    $variant=$wpdb->get_row($wpdb->prepare("SELECT v.* FROM {$p}media_variants v JOIN {$p}media_assets m ON m.id=v.asset_id WHERE m.public_id=%s AND v.variant='card_320'",$assetMatch[1]),ARRAY_A);
    if(!$variant || $wpdb->last_error)throw new RuntimeException('Owned variant unavailable');
    $_SERVER=['REQUEST_METHOD'=>'GET'];
    $cold=$media->serve($row['public_id'],$assetMatch[1],'card_320',1,$row['version'],$variant['sha256']);
    delivery_assert($cold['cache_status']==='MISS','first byte cache miss');
    $base='/weact/v1/media/animal/'.$row['public_id'].'/';
    $tail='/'.$assetMatch[1].'/v1/';
    $request=new WP_REST_Request('GET',$base.$row['version'].$tail.str_repeat('0',64).'/card_320.webp');
    $request->set_query_params(['digest'=>$variant['sha256']]);
    delivery_assert(rest_do_request($request)->get_status()===404,'query cannot override wrong URL digest');
    $request=new WP_REST_Request('GET',$base.($row['version']+1).$tail.$variant['sha256'].'/card_320.webp');
    $request->set_query_params(['revision'=>(string)$row['version']]);
    delivery_assert(rest_do_request($request)->get_status()===404,'query cannot override stale URL revision');
    $fault=static function($pre,$args,$url)use($assetMatch){if(($args['method']??'')==='GET' && str_contains($url,'/derivatives/'.$assetMatch[1].'/'))return new WP_Error('synthetic_timeout','Synthetic timeout');return $pre;};
    add_filter('pre_http_request',$fault,10,3);
    try{
        $warm=$media->serve($row['public_id'],$assetMatch[1],'card_320',1,$row['version'],$variant['sha256']);
        delivery_assert($warm['cache_status']==='HIT' && $warm['bytes']===$cold['bytes'],'warm succeeds without S3 fetch');
        $_SERVER['HTTP_COOKIE']='cache-probe=1';
        try{$media->serve($row['public_id'],$assetMatch[1],'card_320',1,$row['version'],$variant['sha256']);delivery_assert(false,'cookie request used shared byte cache');}
        catch(RuntimeException $e){delivery_assert(true,'cookie bypasses warm entry and source timeout propagates');}
        unset($_SERVER['HTTP_COOKIE']);
        try{$media->serve($row['public_id'],$assetMatch[1],'card_320',1,$row['version'],str_repeat('0',64));delivery_assert(false,'wrong digest used warm bytes');}
        catch(DomainException $e){delivery_assert(true,'wrong digest rejected before cache');}
    }finally{remove_filter('pre_http_request',$fault,10);}
    $original=$wpdb->get_var($wpdb->prepare("SELECT original_key FROM {$p}media_assets WHERE public_id=%s",$assetMatch[1]));
    if($wpdb->last_error)throw new RuntimeException('Owned original lookup failed');
    if($wpdb->update($p.'media_variants',['object_key'=>$original],['id'=>$variant['id']])===false)throw new RuntimeException('Synthetic manifest mutation failed');
    try{$media->serve($row['public_id'],$assetMatch[1],'card_320',1,$row['version'],$variant['sha256']);delivery_assert(false,'original path passed derivative gate');}
    catch(DomainException $e){delivery_assert(true,'original path blocked before cache');}
    finally{if($wpdb->update($p.'media_variants',['object_key'=>$variant['object_key']],['id'=>$variant['id']])===false)throw new RuntimeException('Synthetic manifest restore failed');}
    $flipped=false;
    $race=static function($sql)use($wpdb,$p,$row,&$flipped){
        if(!$flipped && str_starts_with($sql,'SELECT v.object_key,v.sha256,v.mime_type')){
            $flipped=true;
            if($wpdb->update($p.'animals',['publication_status'=>'hidden'],['id'=>$row['id'],'public_id'=>$row['public_id']])!==1)throw new RuntimeException('Synthetic race mutation failed');
        }
        return $sql;
    };
    add_filter('query',$race);
    try{$media->serve($row['public_id'],$assetMatch[1],'card_320',1,$row['version'],$variant['sha256']);delivery_assert(false,'state committed between DB gates used warm bytes');}
    catch(DomainException $e){delivery_assert($flipped,'final query rejects committed hidden state');}
    finally{remove_filter('query',$race);if($wpdb->update($p.'animals',['publication_status'=>'published'],['id'=>$row['id'],'public_id'=>$row['public_id']])===false)throw new RuntimeException('Synthetic race restore failed');}
    // A generated large source proves actual derivative dimensions; no collected photo
    // or immutable original is changed. Only this run's card manifest/object is replaced.
    $source=imagecreatetruecolor(1800,1200);
    imagefill($source,0,0,imagecolorallocate($source,30,90,170));
    ob_start();imagepng($source);$png=ob_get_clean();imagedestroy($source);
    $processed=\Weact\ImageProcessor::process($png,'image/png');
    foreach(['card_320'=>320,'card_640'=>640,'detail_960'=>960,'detail_1600'=>1600]as$name=>$width){
        delivery_assert($processed[$name]['width']===$width,'large source reduced to '.$name);
    }
    $replacement=$processed['card_320'];
    delivery_assert($replacement['sha256']!==$variant['sha256'],'replacement content differs');
    try{
        $storage->put('derivatives',$variant['object_key'],$replacement['bytes'],'image/webp');
        if($wpdb->update($p.'media_variants',['sha256'=>$replacement['sha256'],'byte_size'=>strlen($replacement['bytes']),'width_px'=>320,'height_px'=>320],['id'=>$variant['id']])!==1)throw new RuntimeException('Synthetic replacement manifest failed');
        $newGallery=$media->publicGallery($row);
        delivery_assert(str_contains($newGallery[0]['srcset'],'/'.$replacement['sha256'].'/card_320.webp 320w'),'gallery pointer changes with derivative digest');
        try{$media->serve($row['public_id'],$assetMatch[1],'card_320',1,$row['version'],$variant['sha256']);delivery_assert(false,'replaced old digest used cached bytes');}
        catch(DomainException $e){delivery_assert(true,'old content digest rejected after replacement');}
        $new=$media->serve($row['public_id'],$assetMatch[1],'card_320',1,$row['version'],$replacement['sha256']);
        delivery_assert($new['cache_status']==='MISS' && $new['bytes']===$replacement['bytes'],'replacement gets fresh cache identity');
        delivery_assert($media->serve($row['public_id'],$assetMatch[1],'card_320',1,$row['version'])['bytes']===$replacement['bytes'],'legacy digestless URL uses current bytes');
        echo 'replacement dimensions=1800x1200->320x320 bytes='.strlen($replacement['bytes'])."\n";
    }finally{
        $storage->put('derivatives',$variant['object_key'],$cold['bytes'],'image/webp');
        if($wpdb->update($p.'media_variants',array_intersect_key($variant,array_flip(['sha256','byte_size','width_px','height_px'])),['id'=>$variant['id']])===false)throw new RuntimeException('Synthetic replacement manifest restore failed');
    }
    $media->approveRights($assetMatch[1],'pending','Synthetic byte cache revocation','admin','cache-gallery:'.$run);
    try{$media->serve($row['public_id'],$assetMatch[1],'card_320',1,$row['version'],$variant['sha256']);delivery_assert(false,'revoked rights used warm entry');}
    catch(DomainException $e){delivery_assert(true,'current rights revoke before cache');}
    echo "$n image delivery assertions passed\n";
}finally{
    $_SERVER=$oldServer;
    if(function_exists('gallery_cache_cleanup'))gallery_cache_cleanup($wpdb,$wpdb->prefix.'weact_',$run,new \Weact\Storage(),new \Weact\Repository($wpdb));
}
