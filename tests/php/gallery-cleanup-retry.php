<?php
global $wpdb;
if(wp_get_environment_type()!=='staging'||getenv('WEACT_STAGE_TEST_ALLOW')!=='1'||$wpdb->prefix!=='weactnew_')throw new RuntimeException('Explicit cleanup retry scope required');
$run=wp_generate_uuid4();$attempts=0;$fault=null;$p=$wpdb->prefix.'weact_';
putenv('WEACT_TEST_RUN_ID='.$run);putenv('WEACT_TEST_MODE=setup');
try{
    ob_start();require '/workspace/tests/php/html-cache-gallery.php';$out=ob_get_clean();
    preg_match('/WEACT_TEST_ASSET=([a-f0-9-]{36})/',$out,$m);
    if(!isset($m[1]))throw new RuntimeException('Owned cleanup fixture marker required');
    $fault=static function($pre,$args,$url)use($m,&$attempts){
        if(($args['method']??'')==='DELETE'){
            if(!str_contains($url,'/'.$m[1].'/'))throw new RuntimeException('Unowned fixture delete attempted');
            if(++$attempts===1)return new WP_Error('synthetic_timeout','Synthetic cleanup timeout');
        }
        return $pre;
    };
    add_filter('pre_http_request',$fault,10,3);
    try{gallery_cache_cleanup($wpdb,$p,$run,new \Weact\Storage(),new \Weact\Repository($wpdb));}
    finally{remove_filter('pre_http_request',$fault,10);}
    if($attempts!==6)throw new RuntimeException('One bounded retry plus five owned deletes required');
    if((int)$wpdb->get_var($wpdb->prepare("SELECT COUNT(*) FROM {$p}media_assets WHERE uploaded_by_ref=%s",'cache-gallery:'.$run))!==0 || $wpdb->last_error)throw new RuntimeException('Cleanup retry residue');
    echo "owned gallery cleanup retry assertions passed\n";
}finally{
    if($fault)remove_filter('pre_http_request',$fault,10);
    if(function_exists('gallery_cache_cleanup'))gallery_cache_cleanup($wpdb,$p,$run,new \Weact\Storage(),new \Weact\Repository($wpdb));
}
