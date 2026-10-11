<?php
declare(strict_types=1);
namespace Weact {class Cms {const TYPES=['weact_story','weact_page'];static function isPublicPost($p){return$p->post_status==='publish';}}class CmsBridge {static function postFor($resource,$id,$op='view'){return $GLOBALS['authorized'] && $resource==='stories.rescue'?\get_post($id):new \WP_Error('FORBIDDEN','',['status'=>403]);}static function refreshSession(){return $GLOBALS['authorized']?['actor'=>['id'=>7]]:new \WP_Error('AUTH_REQUIRED','',['status'=>401]);}}}
namespace {
#[AllowDynamicProperties]class WP_Post {public $ID,$post_type,$post_status,$post_parent,$post_content;function __construct(int|object $ID,string $post_type='',string $post_status='draft',int $post_parent=0,string $post_content=''){if(is_object($ID)){foreach(get_object_vars($ID)as$key=>$value)$this->$key=$value;}else{$this->ID=$ID;$this->post_type=$post_type;$this->post_status=$post_status;$this->post_parent=$post_parent;$this->post_content=$post_content;}}}
class WP_Error {function __construct(public string $code,public string $message,public array $data=[]){} }
class WP_REST_Response {function __construct(public $data,public int $status,public array $headers){} }
$posts=[10=>new WP_Post(10,'weact_story'),3=>new WP_Post(3,'attachment','inherit',10)];$meta=[];$authorized=true;$checks=0;
function get_post($id){return $GLOBALS['posts'][$id]??null;}function get_post_meta($id,$key,$single=true){if(isset($GLOBALS['media_meta_hook']))($GLOBALS['media_meta_hook'])($id,$key);$filtered=function_exists('apply_filters')?apply_filters('get_post_metadata',null,$id,$key,$single):null;if($filtered!==null)return$single&&is_array($filtered)?$filtered[0]:$filtered;return$GLOBALS['meta'][$id][$key]??'';}
function get_post_thumbnail_id($id){return (int)get_post_meta($id instanceof WP_Post?$id->ID:$id,'_thumbnail_id');}function parse_blocks($html){return json_decode($html,true)??[];}
function clean_post_cache($id){}function wp_cache_delete($id,$group){}
function check($ok,$name){$GLOBALS['checks']++;if(!$ok)throw new RuntimeException($name);}
require __DIR__.'/../../wp-content/plugins/weact-core/src/ImageProcessor.php';
require __DIR__.'/../../wp-content/plugins/weact-core/src/CmsMedia.php';
$im=imagecreatetruecolor(4,4);ob_start();imagewebp($im);$bytes=ob_get_clean();imagedestroy($im);$uuid='a1421946-9047-4c01-b648-994433365967';$sha=hash('sha256',$bytes);$variants=[];
foreach(['card_320','card_640','detail_960','detail_1600']as$v)$variants[$v]=['key'=>"cms/derivatives/$uuid/v1/".\Weact\ImageProcessor::VERSION."/$v.webp",'sha256'=>$sha,'width'=>4,'height'=>4,'bytes'=>strlen($bytes),'mime'=>'image/webp'];
$manifest=['uuid'=>$uuid,'version'=>1,'variants'=>$variants];$meta[3][\Weact\CmsMedia::META]=$manifest;$meta[3]['_wp_attached_file']='weact-cms-private/'.$uuid.'/v1/detail_1600.webp';$meta[10]['_thumbnail_id']=3;
$store=new class($bytes){public int $reads=0;public $onRead=null;function __construct(public string $bytes){}function get($bucket,$key){$this->reads++;if($this->onRead)($this->onRead)();return$this->bytes;}};
$media=new \Weact\CmsMedia(fn()=>$store);$q=['resource'=>'stories.rescue','id'=>'10','attachment'=>'3','uuid'=>$uuid,'version'=>'1','sha'=>$sha,'variant'=>'detail_960'];
$r=$media->readForBridge($q);check($r instanceof WP_REST_Response && $r->data===$bytes,'private view returns exact derivative');check($r->headers['Vary']==='Cookie' && $r->headers['Cache-Control']==='private, no-store','private binary headers');
foreach([['actor'=>'7'],['id'=>'0'],['id'=>'01'],['attachment'=>['3']],['version'=>'9007199254740992'],['uuid'=>strtoupper($uuid)],['variant'=>'original'],['resource'=>'animals']]as$bad){$before=$store->reads;$r=$media->readForBridge(array_merge($q,$bad));check($r instanceof WP_Error && $r->data['status']===400,'strict identity rejected');check($store->reads===$before,'invalid input never reads storage');}
$authorized=false;$r=$media->readForBridge($q);check($r instanceof WP_Error && $r->data['status']===403,'resource view required');$authorized=true;
$meta[10]['_thumbnail_id']='';$before=$store->reads;$r=$media->readForBridge($q);check($r instanceof WP_Error && $r->data['status']===404 && $store->reads===$before,'parent alone never binds');
foreach([['blockName'=>'core/image','attrs'=>['id'=>3]],['blockName'=>'core/gallery','attrs'=>['ids'=>[3]]],['blockName'=>'core/gallery','innerBlocks'=>[['blockName'=>'core/image','attrs'=>['id'=>3]]]],['blockName'=>'core/cover','attrs'=>['id'=>3]],['blockName'=>'core/media-text','attrs'=>['mediaId'=>3]]]as$block){$posts[10]->post_content=json_encode([$block]);check($media->readForBridge($q) instanceof WP_REST_Response,'saved native image reference accepted');}
$store->onRead=static function()use(&$authorized){$authorized=false;};$r=$media->readForBridge($q);check($r instanceof WP_Error && $r->data['status']===401,'token/permission revoked during read');$authorized=true;
$store->onRead=static function()use(&$posts){$posts[10]->post_content='';};$r=$media->readForBridge($q);check($r instanceof WP_Error && $r->data['status']===404,'saved reference removed during read');$posts[10]->post_content=json_encode([['blockName'=>'core/image','attrs'=>['id'=>3]]]);
$store->onRead=static function()use(&$meta){$meta[3]['_weact_cms_media_fenced']='1';};$r=$media->readForBridge($q);check($r instanceof WP_Error && $r->data['status']===404,'attachment fenced during read');unset($meta[3]['_weact_cms_media_fenced']);$store->onRead=null;
$store->bytes.='bad';check($media->readForBridge($q) instanceof WP_Error,'length/hash integrity');$store->bytes=$bytes;
$posts[10]->post_status='trash';check($media->readForBridge($q) instanceof WP_Error,'trashed owner denied');
echo 'Next CMS media '.$checks." assertions passed\n";
}
