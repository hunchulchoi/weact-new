<?php
declare(strict_types=1);
/** Run only within an existing staging WordPress CLI bootstrap. No repair calls. */
if(!defined('ABSPATH'))exit(1);
$buffer=ob_get_level();ob_start();$report=null;$exitCode=0;$previousSuppression=null;
try {
    global $wpdb;
    if(getenv('WEACT_SEARCH_AUDIT_ALLOW')!=='1' || getenv('WEACT_DATA_SCOPE')!=='weact-new'
        || getenv('WEACT_SEARCH_REINDEX_ALLOW')==='1' || getenv('WEACT_NEXT_CMS_WRITE_SCOPE')!=='disabled'
        || (getenv('WEACT_WORKER_ENABLED')?:'0')!=='0' || wp_get_environment_type()!=='staging'
        || $wpdb->prefix!=='weactnew_' || wp_using_ext_object_cache())throw new RuntimeException();
    $previousSuppression=$wpdb->suppress_errors(true);
    require_once __DIR__.'/native-module-loader.php';
    require_once NativeSearchModuleLoader::directory().'CmsSearchReindexPlan.php';
    $deadline=hrtime(true)+30000000000;
    $check=static function()use($deadline,$wpdb):void {
        if(hrtime(true)>$deadline || $wpdb->last_error!=='')throw new RuntimeException();
    };
    $bounded=static function(mixed $value,int $maximumCount):bool {
        if(!is_array($value) || count($value)!==3 || array_diff(['n','largest','bytes'],array_keys($value)))return false;
        foreach($value as$number)if((!is_int($number) && !is_string($number))
            || strlen((string)$number)>16 || !preg_match('/^(?:0|[1-9][0-9]*)$/D',(string)$number))return false;
        return (int)$value['n']<=$maximumCount && (int)$value['largest']<=1048576 && (int)$value['bytes']<=16777216;
    };
    // Refuse an oversized cohort before WordPress hydrates its posts or meta cache.
    $bound=$wpdb->get_row("SELECT COUNT(*) AS n,COALESCE(MAX(OCTET_LENGTH(post_content)),0) AS largest,COALESCE(SUM(OCTET_LENGTH(post_content)+OCTET_LENGTH(post_title)+OCTET_LENGTH(post_excerpt)),0) AS bytes FROM weactnew_posts WHERE post_type IN ('weact_page','weact_story') AND post_status='publish'",ARRAY_A);
    $check();
    if(!$bounded($bound,1000))throw new RuntimeException();
    $metaBound=$wpdb->get_row("SELECT COUNT(*) AS n,COALESCE(MAX(OCTET_LENGTH(m.meta_value)),0) AS largest,COALESCE(SUM(OCTET_LENGTH(m.meta_value)),0) AS bytes FROM weactnew_postmeta m JOIN weactnew_posts p ON p.ID=m.post_id WHERE p.post_type IN ('weact_page','weact_story') AND p.post_status='publish'",ARRAY_A);
    $check();
    if(!$bounded($metaBound,100000))throw new RuntimeException();
    $ids=get_posts(['post_type'=>\Weact\Cms::TYPES,'post_status'=>'publish','fields'=>'ids','numberposts'=>1001,
        'orderby'=>'ID','order'=>'ASC','cache_results'=>false,'update_post_meta_cache'=>false,
        'update_post_term_cache'=>false,'suppress_filters'=>true]);
    $check();
    if(!is_array($ids) || !array_is_list($ids) || count($ids)!==(int)$bound['n'] || count($ids)>1000)throw new RuntimeException();
    $records=[];$bytes=0;
    foreach($ids as$id){
        $check();
        if(!is_int($id) || $id<1)throw new RuntimeException();
        clean_post_cache($id);wp_cache_delete($id,'post_meta');$post=get_post($id);$check();
        if(!$post instanceof WP_Post || $post->ID!==$id || !in_array($post->post_type,\Weact\Cms::TYPES,true)
            || $post->post_status!=='publish' || strlen($post->post_content)>1048576
            || ($bytes+=strlen($post->post_content.$post->post_title.$post->post_excerpt))>16777216)throw new RuntimeException();
        $uuid=get_post_meta($id,'_weact_public_id',true);
        $markers=get_post_meta($id,'_weact_search_digest',false);$check();
        if(!is_array($markers) || count($markers)>1 || ($markers && !is_string($markers[0])))throw new RuntimeException();
        $public=\Weact\Cms::isPublicPost($post) && ($post->post_type!=='weact_story'
            || (is_string($uuid) && preg_match('/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/D',$uuid)));
        $records[]=['id'=>$id,'public'=>$public,'sourceDigest'=>\Weact\CmsSearch::digest($post),'marker'=>$markers[0]??''];$check();
    }
    $plan=\Weact\CmsSearchReindexPlan::prepare($records);$check();
    $report=json_encode(['result'=>'PASS','plan'=>$plan->summary(),'customerWrites'=>0,'indexWrites'=>0,
        'markerWrites'=>0,'sourceRowsPersisted'=>false],JSON_THROW_ON_ERROR|JSON_UNESCAPED_SLASHES)."\n";
} catch(Throwable $error) {
    // Do not print SQL, exceptions, individual IDs, titles, body or marker values.
    $report="{\"result\":\"FAIL\",\"code\":\"SEARCH_AUDIT_UNAVAILABLE\"}\n";$exitCode=1;
} finally {
    if($previousSuppression!==null){try{$wpdb->suppress_errors($previousSuppression);}catch(Throwable $error){$report="{\"result\":\"FAIL\",\"code\":\"SEARCH_AUDIT_UNAVAILABLE\"}\n";$exitCode=1;}}
    while(ob_get_level()>$buffer)ob_end_clean();
}
echo $report;
if($exitCode!==0)exit($exitCode);
