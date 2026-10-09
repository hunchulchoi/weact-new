<?php
declare(strict_types=1);
namespace Weact { class Cms {public const TYPES=['weact_story','weact_page'];static function canManage(){return false;}} }
namespace {
class WP_Post {public string $post_name='', $post_mime_type='';public function __construct(public int $ID,public string $post_type='weact_story',public string $post_status='draft',public int $post_parent=0,public int $post_author=7,public string $post_excerpt='') {}}
class WP_Error {}
$posts=[10=>new WP_Post(10)];$meta=[];$actions=[];$checks=0;$throwHook=false;
function check($ok,$name){$GLOBALS['checks']++;if(!$ok)throw new RuntimeException($name);}
function get_post($id){return $GLOBALS['posts'][$id]??null;}
function get_post_meta($id,$key,$single=true){return $GLOBALS['meta'][$id][$key]??'';}
function get_current_user_id(){return 7;}
function wp_slash($v){return$v;}
function is_wp_error($v){return$v instanceof WP_Error;}
function wp_strip_all_tags($v){return strip_tags($v);}
function update_post_meta($id,$key,$v){$GLOBALS['meta'][$id][$key]=$v;return true;}
function add_action($name,$fn,$priority=10,$argc=1){$GLOBALS['actions'][$name][$priority][]=$fn;}
function remove_action($name,$fn,$priority=10){foreach($GLOBALS['actions'][$name][$priority]??[]as$i=>$v)if($v===$fn)unset($GLOBALS['actions'][$name][$priority][$i]);}
function wp_insert_attachment($input,$file=false,$parent=0,$error=false,$after=true){
 $id=30; $GLOBALS['posts'][$id]=new WP_Post($id,'attachment','inherit',$parent,$input['post_author']);
 $GLOBALS['posts'][$id]->post_name=$input['post_name'];$GLOBALS['posts'][$id]->post_mime_type=$input['post_mime_type'];
 foreach($input['meta_input']as$key=>$v)update_post_meta($id,$key,$v);
 $hooks=$GLOBALS['actions']['add_attachment']??[];ksort($hooks);foreach($hooks as$group)foreach($group as$fn)$fn($id);
 $GLOBALS['media']->offload($id);if($GLOBALS['throwHook'])throw new RuntimeException('hook failed');return$id;
}
require __DIR__.'/../../wp-content/plugins/weact-core/src/ImageProcessor.php';
require __DIR__.'/../../wp-content/plugins/weact-core/src/CmsMedia.php';
$store=new class {public array $puts=[];function put($kind,$key,$bytes,$mime){$this->puts[]=[$kind,$key,$bytes,$mime];}};
$media=new \Weact\CmsMedia(fn()=>$store);$uuid='a1421946-9047-4c01-b648-994433365967';
$im=imagecreatetruecolor(4,4);ob_start();imagepng($im);$bytes=ob_get_clean();imagedestroy($im);
$variants=\Weact\ImageProcessor::process($bytes,'image/png');
$m=$media->storePrepared($bytes,'image/png',$uuid,$variants,$store);
check(count($store->puts)===5,'five private objects');check($m['original']['sha256']===hash('sha256',$bytes),'original integrity');
foreach($m['variants']as$name=>$v)check($v['key']==="cms/derivatives/$uuid/v1/".\Weact\ImageProcessor::VERSION."/$name.webp",'stable native paths');
$before=count($store->puts);$invalid=$variants;$invalid['card_320']['sha256']='bad';
try{$media->storePrepared($bytes,'image/png',$uuid,$invalid,$store);check(false,'bad output must throw');}catch(RuntimeException $e){check(count($store->puts)===$before,'bad output rejected before writes');}
foreach(['../uuid',strtoupper($uuid)]as$badUuid){try{$media->storePrepared($bytes,'image/png',$badUuid,$variants,$store);check(false,'invalid UUID must throw');}catch(RuntimeException $e){check(count($store->puts)===$before,'invalid UUID no writes');}}
$pending=['version'=>1,'owner'=>10,'resource'=>'stories.rescue','actor'=>7,'fixtureRun'=>$uuid,'expiresAt'=>(time()+1800)*1000,'mutationId'=>$uuid,'requestHash'=>hash('sha256',$bytes),'state'=>'pending'];
$badPending=$pending;$badPending['owner']=11;$created=0;
try{$media->insertBridgeAttachment($posts[10],'stories.rescue',$m,$badPending,$created);check(false,'wrong owner must throw');}catch(DomainException $e){check($created===0 && !isset($posts[30]),'wrong owner no attachment');}
$created=0;$id=$media->insertBridgeAttachment($posts[10],'stories.rescue',$m,$pending,$created);
check($id===30 && $created===30,'created attachment tracked');check($meta[30][\Weact\CmsMedia::META]===$m,'manifest preserved');check($meta[30]['_weact_next_cms_pending_media']===$pending,'exact pending binding');
check($meta[30]['_wp_attached_file']==="weact-cms-private/$uuid/v1/detail_1600.webp",'private file marker');
check(isset($meta[30]['_wp_attachment_metadata']['sizes']['thumbnail']),'native derivative metadata');
$asset=$media->bridgeAsset($posts[10],'stories.rescue',30);check($asset['id']===30 && $asset['image']['id']==='wp:10','owner bound identity');check($asset['thumbnail']['variant']==='card_320' && $asset['image']['variant']==='detail_960','safe derivative pair');
check(!isset($asset['original']) && !isset($asset['image']['key']),'no original paths exposed');
$meta[30]['_weact_cms_media_fenced']='1';check($media->bridgeAsset($posts[10],'stories.rescue',30)===null,'fenced asset excluded');unset($meta[30]['_weact_cms_media_fenced']);
$throwHook=true;$created=0;try{$media->insertBridgeAttachment($posts[10],'stories.rescue',$m,$pending,$created);check(false,'hook must throw');}catch(RuntimeException $e){check($created===30,'early tracker survives hook failure');}
$throwHook=false;try{$media->offload(30);check(false,'context must be closed');}catch(Throwable $e){check(true,'temporary native bypass closed after exception');}
$meta[30][\Weact\CmsMedia::META]['variants']['detail_960']['sha256']='bad';check($media->bridgeAsset($posts[10],'stories.rescue',30)===null,'malformed manifest excluded');
echo 'Next CMS upload media '.$checks." assertions passed\n";
}
