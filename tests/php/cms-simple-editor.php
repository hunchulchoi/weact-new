<?php
declare(strict_types=1);
class WP_Post {public int $ID=7;public string $post_type='weact_story';public string $post_status='draft';public string $post_password='';public string $post_date_gmt='2026-01-01 00:00:00';}
class WP_User {public array $roles=[];}
$user=new WP_User();
function wp_get_current_user(){global$user;return$user;}
$filters=$actions=$assets=$inline=[];$client=true;$canEdit=true;$screen=(object)['post_type'=>'weact_story'];$post=new WP_Post();
function add_action($name,$callback,$priority=10,$args=1):void{global$actions;$actions[$name][]=$callback;}
function add_filter($name,$callback,$priority=10,$args=1):void{global$filters;$filters[$name][]=$callback;}
function apply_filters($name,$value,...$args){global$filters;foreach($filters[$name]??[]as$callback)$value=$callback($value,...$args);return$value;}
function current_user_can($cap,$id=null):bool{global$canEdit;return$canEdit;}
function get_post_meta($id,$key,$single=false){return$key==='_weact_board_tab'?'rescue':'';}
function get_current_screen(){global$screen;return$screen;}
function get_post($id=null){global$post;return$post;}
function wp_enqueue_script(...$args):void{global$assets;$assets['script']=$args;}
function wp_enqueue_style(...$args):void{global$assets;$assets['style']=$args;}
function wp_add_inline_script(...$args):void{global$inline;$inline[]=$args;}
function wp_script_is($handle,$list):bool{return$handle==='weact-cms-editor';}
function wp_json_encode($value,$flags=0):string{return json_encode($value,$flags);}
function wp_strip_all_tags($value):string{return strip_tags($value);}
function plugins_url($path,$file):string{return'https://site.test/wp-content/plugins/weact-core/'.$path;}
function home_url($path=''):string{return'https://site.test'.$path;}
function admin_url($path=''):string{return'https://site.test/wp-admin/'.$path;}
eval('namespace Weact; final class ClientPolicy {public static function isClient():bool{global $client;return $client;}}');
require __DIR__.'/../../wp-content/plugins/weact-core/src/Cms.php';
require __DIR__.'/../../wp-content/plugins/weact-core/src/CmsCategory.php';
require __DIR__.'/../../wp-content/plugins/weact-core/src/CmsEditor.php';
use Weact\CmsEditor as E;
$assertions=0;function check(bool $ok,string $message):void{global$assertions;++$assertions;if(!$ok)throw new RuntimeException($message);}
E::register();check(isset($actions['enqueue_block_editor_assets'],$filters['block_editor_settings_all'],$filters['admin_body_class']),'Native hooks registered');
$context=(object)['post'=>$post];$settings=['styles'=>[['css'=>'existing-template']],'codeEditingEnabled'=>true];
$limited=E::settings($settings,$context);
check($limited['codeEditingEnabled']===false && $limited['enableOpenverseMediaCategory']===false,'Raw code and external media disabled for clients');
check($limited['__experimentalBlockPatterns']===[] && $limited['__experimentalBlockPatternCategories']===[],'Patterns simplified');
check($limited['styles'][0]['css']==='existing-template','Existing template styles retained');
foreach(['core/paragraph','core/heading','core/image','core/gallery','core/table','core/list','core/quote','core/buttons']as$block)check(in_array($block,$limited['allowedBlockTypes'],true),'Required blog tool available');
foreach(['core/html','core/shortcode','core/embed','core/columns']as$block)check(!in_array($block,$limited['allowedBlockTypes'],true),'Advanced inserter hidden');
$client=false;check(E::settings($settings,$context)===$settings,'Developer native editor settings unchanged');E::enqueue();check(($assets['script'][0]??'')==='weact-cms-simple-editor','Authorized developer also receives blog editing toolbar');$assets=$inline=[];
$user->roles=['weact_operator'];check(E::settings($settings,$context)['codeEditingEnabled']===false,'Existing CMS operator receives simple blog tools');
check(str_contains(E::bodyClass('base'),'weact-simple-editor'),'Existing CMS operator receives simplified editor scope');
$user->roles=['administrator'];check(E::settings($settings,$context)===$settings,'Administrator keeps developer tools');
$user->roles=['administrator','weact_operator'];check(E::settings($settings,$context)===$settings,'Administrator with operator role keeps developer tools');$user->roles=[];
$client=true;$screen->post_type='post';E::enqueue();check($assets===[],'Unrelated editor receives no client assets');
check(E::settings($settings,(object)['post'=>(object)['post_type'=>'post']])===$settings,'Unrelated settings unchanged');
$screen->post_type='weact_story';
$fallback=E::context($post);check($fallback['operations']['edit']===true && $fallback['operations']['view']===true,'Native editor permissions support toolbar without workspace plugin');
check(count($fallback['categories'])===5,'Native permitted story categories available');
$canEdit=false;check(E::context($post)['operations']['edit']===false,'Native capability denial stays read-only');$canEdit=true;
add_filter('weact_cms_editor_context',static fn($config,$target)=>array_replace($config,[
    'resource'=>'stories:notice','label'=>'공지사항 <script>bad</script>','public_url'=>'https://site.test/?view=stories&tab=notice',
    'back_url'=>'https://site.test/wp-admin/admin.php?page=weact-client','operations'=>['view'=>true,'edit'=>true,'create'=>false,'delete'=>false],
    'categories'=>[['label'=>'공지사항','value'=>'notice'],['label'=>'bad','value'=>'html'],['label'=>'구조 소식','value'=>'rescue']],
    'user_secret'=>'never expose',
]));
$config=E::context($post);check($config['resource']==='stories:notice' && $config['operations']['edit']===true,'Server policy context respected');
check(!isset($config['user_secret']) && !str_contains($config['label'],'<script>'),'Only safe context fields reach client');
check(array_column($config['categories'],'value')===['notice','rescue'],'Only canonical provided category choices retained');
E::enqueue();check($assets['script'][0]==='weact-cms-simple-editor' && $assets['style'][0]==='weact-cms-simple-editor','Client assets enqueued');
check(in_array('wp-blocks',$assets['script'][2],true) && in_array('wp-api-fetch',$assets['script'][2],true),'Native media/block and preview APIs retained');
check($inline[0][0]==='weact-cms-editor' && $inline[0][2]==='before','Category choices available before existing editor plugin loads');
check(str_contains($inline[0][1],'WEACTCmsEditor'),'Stable root context global exposed');
check(str_contains(E::bodyClass('base'),'weact-simple-editor'),'Client editor body scoped');
$client=false;check(str_contains(E::bodyClass('base'),'weact-blog-editor') && !str_contains(E::bodyClass('base'),'weact-simple-editor'),'Developer toolbar scope without client simplification');
echo "CMS simple editor assertions passed: $assertions\n";
