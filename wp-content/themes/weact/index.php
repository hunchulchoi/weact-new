<?php
declare(strict_types=1);
if (!defined('ABSPATH')) { exit; }
$view = isset($_GET['view']) ? sanitize_key(wp_unslash($_GET['view'])) : 'home';
nocache_headers();
if ($view==='donation') { $view='donate'; }
if (!in_array($view,['home','adopt','about','stories','volunteer','donate'],true)) {
    status_header(404); $view='missing';
}
$animal = null;
if (!empty($_GET['animal'])) {
    $view = 'detail';
    if (class_exists('Weact\Repository')) {
        global $wpdb;
        $row = (new \Weact\Repository($wpdb))->get(sanitize_text_field(wp_unslash($_GET['animal'])));
        if ($row && \Weact\Policy::isPublic($row)) {
            $animal = (new \Weact\Repository($wpdb))->publicAnimal($row);
        }
    }
    if (!$animal) { status_header(404); nocache_headers(); $view='missing'; }
}
$config = ['view'=>$view,'asset_url'=>get_template_directory_uri().'/assets',
           'home_url'=>home_url('/'),'api_url'=>rest_url('weact/v1/animals'),
           'is_demo'=>getenv('WEACT_DEMO')!=='0','animal'=>$animal,'intro'=>null];
require __DIR__.'/template.php';
