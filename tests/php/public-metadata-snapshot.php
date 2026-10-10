<?php
declare(strict_types=1);
// Actual WordPress metadata defaults, without bootstrap, network or a database.
define('ABSPATH','/usr/src/wordpress/');define('WPINC','wp-includes');define('OBJECT','OBJECT');define('ARRAY_A','ARRAY_A');define('ARRAY_N','ARRAY_N');
require_once ABSPATH.WPINC.'/load.php';require_once ABSPATH.WPINC.'/plugin.php';require_once ABSPATH.WPINC.'/functions.php';require_once ABSPATH.WPINC.'/meta.php';require_once ABSPATH.WPINC.'/class-wp-post.php';require_once ABSPATH.WPINC.'/post.php';require_once ABSPATH.WPINC.'/formatting.php';
$GLOBALS['metaCache']=[12=>['identity'=>['uuid']]];
function wp_cache_get($id,$group){return $group==='post_meta'?($GLOBALS['metaCache'][$id]??[]):false;}
$wpdb=new class {public $posts='native_posts',$raw=0;function prepare($sql,...$args){return$sql;}function get_row($sql){$this->raw++;throw new RuntimeException('Unbounded native post read');}};
$GLOBALS['wp_meta_keys']=['post'=>['weact_story'=>['missing'=>['default'=>''],'_weact_content_kind'=>['default'=>'story'],'precedence'=>['default'=>'subtype']]]];
add_filter('default_post_metadata','filter_default_metadata',10,5);
require __DIR__.'/../../wp-content/plugins/weact-core/src/PublicContentBridge.php';
$checks=0;function check($ok,$message){$GLOBALS['checks']++;if(!$ok)throw new RuntimeException($message);}
try{get_post_meta(12,'missing',true);throw new RuntimeException('Expected native default lookup');}catch(RuntimeException $e){check($e->getMessage()==='Unbounded native post read'&&$wpdb->raw===1,'actual WordPress missing metadata defaults load SELECT-star');}
check(method_exists(Weact\PublicContentBridge::class,'metadataFilter'),'bounded metadata filter exists');
$rows=[['meta_key'=>'identity','meta_value'=>'uuid'],['meta_key'=>'identity','meta_value'=>'duplicate'],['meta_key'=>'serialized','meta_value'=>serialize(['safe'=>'value'])]];
$GLOBALS['wp_meta_keys']['post']['']=['precedence'=>['default'=>'global']];
$filter=Weact\PublicContentBridge::metadataFilter(12,$rows);$wpdb->raw=0;
add_filter('get_post_metadata',$filter,PHP_INT_MAX,4);
try{
 check(get_post_meta(12,'missing',true)==='','missing single retains empty string');
 check(get_post_meta(12,'missing',false)===[''],'registered missing multiple retains native default list');
 check(get_post_meta(12,'identity',true)==='uuid','first metadata value retained');
 check(get_post_meta(12,'identity',false)===['uuid','duplicate'],'metadata duplicates remain observable');
 check(get_post_meta(12,'serialized',true)===['safe'=>'value'],'native unserialization semantics');
 check(get_post_meta(12,'',false)===['identity'=>['uuid','duplicate'],'serialized'=>[serialize(['safe'=>'value'])]],'all metadata retains native raw serialized map');
 check(get_post_meta(12,'_weact_content_kind',true)==='story','native missing kind default remains story');
 check(get_post_meta(12,'precedence',true)==='global','native global default takes precedence over subtype');
 check(get_post_meta(12,'',true)===get_post_meta(12,'',false),'all metadata single uses full native map');
 check(get_post_meta(12,'unregistered',false)===[]&&get_post_meta(12,'unregistered',true)==='','unregistered missing values retain empty semantics');
 check($wpdb->raw===0,'actual WP defaults cannot reload owner body');
 check($filter('earlier',13,'missing',true)==='earlier','foreign owner filter untouched');
 check($filter(null,12,'missing',true)===[''],'explicit absence bypasses core default');
}finally{remove_filter('get_post_metadata',$filter,PHP_INT_MAX);}
try{get_post_meta(12,'missing',true);throw new RuntimeException('Expected restored native loader');}catch(RuntimeException $e){check($e->getMessage()==='Unbounded native post read'&&$wpdb->raw===1,'scoped filter cleanup restores native behavior');}
echo "Actual WordPress bounded metadata snapshot $checks assertions passed\n";
