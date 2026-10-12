<?php
declare(strict_types=1);
function weact_escape($value): string { return htmlspecialchars((string)$value,ENT_QUOTES|ENT_SUBSTITUTE,'UTF-8'); }
function weact_detail_date($value): string { return ''; }
function weact_asset_versions($dir): array { return ['style.css'=>'1','assets/site.js'=>'1']; }
function admin_url($path=''): string { return 'https://site.invalid/wp-admin/'.$path; }
function is_user_logged_in(): bool { return false; }
function current_user_can($cap): bool { return false; }
$config=json_decode(base64_decode($argv[1]??''),true);
if(!is_array($config))throw new RuntimeException('Home theme fixture missing');
$config+=['view'=>'home','asset_url'=>'/theme/assets','asset_versions'=>weact_asset_versions(''),
    'home_url'=>'/','api_url'=>'/api','is_demo'=>true,'real_data'=>false,'animal'=>null,'content'=>null,
    'news'=>[],'cms'=>null,'search_api_url'=>'/search','search_query'=>''];
require '/app/wp-content/themes/weact/template.php';
