<?php
declare(strict_types=1);
if (!defined('ABSPATH')) { exit; }
require_once __DIR__.'/asset-versions.php';
global $wpdb;
$view = isset($_GET['view']) && is_string($_GET['view']) ? sanitize_key(wp_unslash($_GET['view'])) : (isset($_GET['view'])?'missing':'home');
nocache_headers();
if ($view==='donation') { $view='donate'; }
if (!in_array($view,['home','adopt','about','stories','volunteer','donate'],true)) {
    status_header(404); $view='missing';
}
$animal = null;
$content=null;$news=[];
if (isset($_GET['animal'])) {
    $view = 'detail';
    if (is_string($_GET['animal']) && class_exists('Weact\Repository')) {
        global $wpdb;
        $row = (new \Weact\Repository($wpdb))->get(sanitize_text_field(wp_unslash($_GET['animal'])));
        if ($row && \Weact\Policy::isPublic($row)) {
            $animal = (new \Weact\Repository($wpdb))->publicAnimal($row);
        }
    }
    if (!$animal) { status_header(404); nocache_headers(); $view='missing'; }
}
if(isset($_GET['content'])){
    $view='content';$animal=null;
    if(!isset($_GET['animal']) && is_string($_GET['content']) && class_exists('Weact\Contents')){
        global $wpdb;$content=(new \Weact\Contents($wpdb))->publicGet(wp_unslash($_GET['content']));
    }
    if(!$content){status_header(404);$view='missing';}
}
if($view==='home' && class_exists('Weact\Contents')){
    global $wpdb;$news=(new \Weact\Contents($wpdb))->publicList(3)['items'];
}
$config = ['view'=>$view,'asset_url'=>get_template_directory_uri().'/assets',
           'asset_versions'=>weact_asset_versions(__DIR__),
           'home_url'=>home_url('/'),'api_url'=>rest_url('weact/v1/animals'),
           'is_demo'=>getenv('WEACT_DEMO')!=='0' && !get_option('weact_collection_live'), 'real_data'=>(bool)get_option('weact_collection_live'),'animal'=>$animal,'intro'=>null,'content'=>$content,'news'=>$news];
$render=static function()use($config): string {
    ob_start();
    try{require __DIR__.'/template.php';return (string)ob_get_clean();}
    catch(Throwable $e){ob_end_clean();throw $e;}
};
$cacheStatus='BYPASS';
if(class_exists('Weact\\HtmlCache') && $view!=='missing'
    && \Weact\HtmlCache::eligible($_SERVER,$_GET,is_user_logged_in(),http_response_code()?:200)){
    // No permission data is cached. The freshly resolved public projection above fences
    // hidden/deceased records, current application state, photo rights and related stories.
    try{
        $key=\Weact\HtmlCache::key($_GET,$config,hash_file('sha256',__DIR__.'/template.php').hash_file('sha256',__FILE__));
        $directory=sys_get_temp_dir().'/weact-html-'.hash('sha256',ABSPATH.'|'.$wpdb->prefix.'|'.home_url('/'));
        $result=(new \Weact\HtmlCache($directory))->remember($key,$render);
        $html=$result['body'];$cacheStatus=$result['status'];
    }catch(Throwable $e){$html=$render();$cacheStatus='FALLBACK';}
}else{$html=$render();}
header('X-Weact-HTML-Cache: '.$cacheStatus);
echo $html;
