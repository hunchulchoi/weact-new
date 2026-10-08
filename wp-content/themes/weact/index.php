<?php
declare(strict_types=1);
if (!defined('ABSPATH')) { exit; }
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
           'home_url'=>home_url('/'),'api_url'=>rest_url('weact/v1/animals'),
           'is_demo'=>getenv('WEACT_DEMO')!=='0','animal'=>$animal,'intro'=>null,'content'=>$content,'news'=>$news];
require __DIR__.'/template.php';
