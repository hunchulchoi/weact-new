<?php
global $wpdb;
if(wp_get_environment_type()!=='staging'||getenv('WEACT_STAGE_TEST_ALLOW')!=='1'||$wpdb->prefix!=='weactnew_')throw new RuntimeException('Explicit preview integrity scope required');
$run=wp_generate_uuid4();$p=$wpdb->prefix.'weact_';$variant=null;
putenv('WEACT_TEST_RUN_ID='.$run);putenv('WEACT_TEST_MODE=setup');
function preview_integrity_assert($condition,$message){if(!$condition)throw new RuntimeException($message);}
try{
    ob_start();require '/workspace/tests/php/html-cache-gallery.php';$out=ob_get_clean();
    preg_match('/WEACT_TEST_ANIMAL=([a-f0-9-]{36})/',$out,$a);preg_match('/WEACT_TEST_ASSET=([a-f0-9-]{36})/',$out,$m);
    preview_integrity_assert(isset($a[1],$m[1]),'Owned preview fixture markers required');
    $repo=new \Weact\Repository($wpdb);$storage=new \Weact\Storage();$media=new \Weact\Media($wpdb,$storage);$animal=$repo->get($a[1]);
    $variant=$wpdb->get_row($wpdb->prepare("SELECT v.*,m.original_key FROM {$p}media_variants v JOIN {$p}media_assets m ON m.id=v.asset_id WHERE m.public_id=%s AND m.uploaded_by_ref=%s AND v.variant='card_640'",$m[1],'cache-gallery:'.$run),ARRAY_A);
    preview_integrity_assert($variant && !$wpdb->last_error,'Owned preview manifest required');
    $call=fn()=>$media->previewServe($a[1],$m[1],'card_640',1,$animal['version'],'admin','cache-gallery:'.$run);
    $valid=$call();preview_integrity_assert(hash('sha256',$valid['bytes'])===$variant['sha256'],'preview serves current derivative');
    try{
        preview_integrity_assert($wpdb->update($p.'media_variants',['object_key'=>$variant['original_key']],['id'=>$variant['id']])===1,'Synthetic original-path mutation');
        try{$call();preview_integrity_assert(false,'preview accepted original path');}catch(DomainException $expected){}
    }finally{preview_integrity_assert($wpdb->update($p.'media_variants',['object_key'=>$variant['object_key']],['id'=>$variant['id']])!==false,'Preview path restore');}
    try{
        preview_integrity_assert($wpdb->update($p.'media_variants',['sha256'=>str_repeat('0',64)],['id'=>$variant['id']])===1,'Synthetic checksum mutation');
        try{$call();preview_integrity_assert(false,'preview accepted wrong derivative checksum');}catch(RuntimeException $expected){preview_integrity_assert($expected->getMessage()==='Derivative checksum or format mismatch','preview rejects actual mismatch');}
    }finally{preview_integrity_assert($wpdb->update($p.'media_variants',['sha256'=>$variant['sha256']],['id'=>$variant['id']])!==false,'Preview checksum restore');}
    $flipped=false;
    $race=static function($sql)use($wpdb,$p,$animal,&$flipped){
        if(!$flipped && str_starts_with($sql,'SELECT v.object_key')){
            $flipped=true;
            preview_integrity_assert($wpdb->update($p.'animals',['version'=>$animal['version']+1],['id'=>$animal['id'],'public_id'=>$animal['public_id']])===1,'Synthetic preview revision change');
        }
        return $sql;
    };
    add_filter('query',$race);
    try{$call();preview_integrity_assert(false,'preview accepted revision changed between gates');}catch(DomainException $expected){preview_integrity_assert($flipped,'preview final revision gate exercised');}
    finally{remove_filter('query',$race);}
    echo "preview derivative integrity assertions passed\n";
}finally{if(function_exists('gallery_cache_cleanup'))gallery_cache_cleanup($wpdb,$p,$run,new \Weact\Storage(),new \Weact\Repository($wpdb));}
