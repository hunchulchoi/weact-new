<?php
declare(strict_types=1);
namespace Weact {
    final class Cms {
        public const TYPES=['weact_page','weact_story'];
        public static function canManage(): bool { return $GLOBALS['manager']; }
        public static function isPublicPost($p): bool { return $p && in_array($p->post_type,self::TYPES,true) && $p->post_status==='publish' && $p->post_password==='' && $p->post_date_gmt<=gmdate('Y-m-d H:i:s'); }
    }
}
namespace {
define('ABSPATH','/usr/src/wordpress/');
$GLOBALS['manager']=true;$GLOBALS['posts']=[];$GLOBALS['meta']=[];$GLOBALS['hooks']=[];$GLOBALS['nonce']='';
function add_filter($name,$callback,$priority=10,$argc=1){$GLOBALS['hooks'][$name]=[$callback,$argc];}
function remove_filter($name,$callback,$priority=10){if(($GLOBALS['hooks'][$name][0]??null)===$callback)unset($GLOBALS['hooks'][$name]);}
function add_action($name,$callback,$priority=10,$argc=1){add_filter($name,$callback,$priority,$argc);}
function add_shortcode($tag,$callback){}
function register_rest_route($ns,$path,$args){$GLOBALS['route']=[$ns,$path,$args];}
function get_post($id){return $id instanceof WP_Post?$id:($GLOBALS['posts'][$id]??null);}
function get_posts($args){return array_values(array_filter($GLOBALS['posts'],fn($p)=>in_array($p->post_type,\Weact\Cms::TYPES,true)));}
function get_post_meta($id,$key,$single=true){$value=apply_filters('get_post_metadata',null,$id,$key,$single);if($value!==null)return$single&&is_array($value)?$value[0]:$value;return $GLOBALS['meta'][$id][$key]??'';}
function update_post_meta($id,$key,$value){if(!empty($GLOBALS['meta_fail']) || ($GLOBALS['meta_fail_key']??null)===$key)return false;$GLOBALS['meta'][$id][$key]=$value;return true;}
function clean_post_cache($id){}
function wp_cache_delete($id,$group){}
function get_attached_file($id,$unfiltered=false){return get_post_meta($id,'_wp_attached_file');}
function wp_get_upload_dir(){return ['basedir'=>sys_get_temp_dir(),'baseurl'=>'https://example.test/wp-content/uploads','error'=>false];}
function wp_generate_uuid4(){static $n=0;$n++;return '11111111-2222-4333-8444-'.str_pad((string)$n,12,'0',STR_PAD_LEFT);}
function rest_url($p){return 'https://example.test/wp-json/'.$p;}
function wp_create_nonce($a){return 'valid';}
function wp_verify_nonce($n,$a){return $n==='valid';}
function current_user_can($cap,...$args){return $GLOBALS['manager'] && !in_array($cap.(!empty($args)?':'.$args[0]:''),$GLOBALS['denied_caps']??[],true);}
function is_admin(){return $GLOBALS['admin']??false;}
function get_post_thumbnail_id($id){return (int)get_post_meta($id instanceof WP_Post?$id->ID:$id,'_thumbnail_id');}
function parse_blocks($content){return json_decode($content,true)??[];}
function get_post_mime_type($post){return $post->post_mime_type??'image/png';}
function wp_get_image_mime($file){return is_file($file)?(new finfo(FILEINFO_MIME_TYPE))->file($file):false;}
function wp_attachment_is($type,$post){return false;}
function apply_filters($name,$value,...$args){return isset($GLOBALS['hooks'][$name])?($GLOBALS['hooks'][$name][0])($value,...$args):$value;}
function wp_basename($file){return basename($file);}
function trailingslashit($s){return rtrim($s,'/').'/';}
function is_ssl(){return true;}
function absint($v){return abs((int)$v);}
function wp_fuzzy_number_match($a,$b){return abs($a-$b)<=1;}
function wp_get_attachment_url($id){return $GLOBALS['media']->attachmentUrl('',(int)$id);}
function wp_get_attachment_metadata($id){return $GLOBALS['media']->metadata([], (int)$id);}
function wp_attachment_is_image($id){return true;}
function wp_parse_args($args,$defaults=[]){if(!is_array($args))parse_str($args,$args);return array_replace($defaults,$args);}
function esc_attr($v){return htmlspecialchars((string)$v,ENT_QUOTES);}
function wp_has_noncharacters($v){return false;}
function wp_kses_uri_attributes(){return ['href','src'];}
function delete_post_meta($id,$key){unset($GLOBALS['meta'][$id][$key]);return true;}
function esc_url($s){return htmlspecialchars($s,ENT_QUOTES);}
class WP_Error {public function __construct(public $code,public $message,public $data=[]){} }
class WP_REST_Response {public function __construct(public $data=[],public $status=200,public $headers=[]){} public function get_data(){return $this->data;}public function set_data($v){$this->data=$v;}public function get_headers(){return $this->headers;}public function get_status(){return $this->status;} }
class Request {public function __construct(public $params,public $headers=[],public $method='GET',public $route='/weact/v1/cms-media/test'){ }public function get_method(){return $this->method;}public function get_url_params(){return $this->params;}public function get_header($key){return $this->headers[$key]??'';}public function get_param($key){return $key==='_wpnonce'?$GLOBALS['nonce']:null;}public function get_route(){return $this->route;} }
class Store {public $objects=[];public $fail=false;public $onGet=null;public $gets=0;public function put($kind,$key,$bytes,$mime){if($this->fail)throw new RuntimeException('secret');$this->objects[$kind.'/'.$key]=$bytes;}public function get($kind,$key){$this->gets++;if($this->onGet)($this->onGet)();return $this->objects[$kind.'/'.$key];}}
// Public binary snapshots use the actual new bounded SELECT path; no DB connection.
require_once '/usr/src/wordpress/wp-includes/class-wp-post.php';if(!defined('ARRAY_A'))define('ARRAY_A','ARRAY_A');
$wpdb=new class {public $prefix='weactnew_',$last_error='';function prepare($sql,...$args){foreach($args as$arg)$sql=preg_replace('/%[ds]/',is_int($arg)?(string)$arg:"'".addslashes((string)$arg)."'",$sql,1);return$sql;}
    function get_results($sql,$mode){
        if(str_contains($sql,'public_media_metadata')){
            preg_match('/post_id IN \(([0-9]+),([0-9]+)\)/',$sql,$match);$rows=[];$seen=[];$size=0;$largest=false;
            foreach(array_unique([(int)$match[1],(int)$match[2]])as$id)foreach($GLOBALS['meta'][$id]??[]as$key=>$value){if(!in_array($key,['_thumbnail_id','_weact_cms_media','_weact_cms_media_fenced','_wp_attached_file','_wp_attachment_image_alt'],true))continue;$raw=is_array($value)?serialize($value):(string)$value;$size+=strlen($raw)+strlen($key);$largest=$largest||strlen($raw)>($key==='_wp_attachment_image_alt'?8192:65536);$rows[]=['post_id'=>(string)$id,'meta_id'=>(string)(count($rows)+1),'meta_key'=>$key,'meta_value'=>$raw,'meta_oversized'=>'0'];}
            if($largest||$size>655360||count($rows)>10)foreach($rows as&$row){$row['meta_value']=null;$row['meta_oversized']='1';}return$rows;
        }
        preg_match('/WHERE ID=([0-9]+)/',$sql,$match);$id=(int)($match[1]??0);if(!isset($GLOBALS['posts'][$id]))return[];$owner=str_contains($sql,'public_media_owner');
        $keys=$owner?['ID','post_type','post_status','post_password','post_author','post_date','post_date_gmt','post_modified_gmt','post_name','post_title','post_excerpt','post_content']:['ID','post_type','post_status','post_parent','post_author','post_mime_type'];$object=$GLOBALS['posts'][$id];$row=[];foreach($keys as$key)$row[$key]=(string)($object->$key??($key==='post_author'?'0':''));$row['row_oversized']='0';if($owner)foreach(['post_title'=>1200,'post_excerpt'=>65536,'post_content'=>1048576]as$key=>$limit)if(strlen($row[$key])>$limit){$row[$key]=null;$row['row_oversized']='1';}return[$row];
    }
};
require '/app/wp-content/plugins/weact-core/src/ImageProcessor.php';
require '/app/wp-content/plugins/weact-core/src/CmsMedia.php';
require '/usr/src/wordpress/wp-admin/includes/image.php';
require '/usr/src/wordpress/wp-includes/media.php';
require '/usr/src/wordpress/wp-includes/class-wp-token-map.php';
foreach(['class-wp-html-attribute-token.php','class-wp-html-text-replacement.php','class-wp-html-span.php','html5-named-character-references.php','class-wp-html-decoder.php','class-wp-html-tag-processor.php']as$f)require '/usr/src/wordpress/wp-includes/html-api/'.$f;
// Execute the real pinned native featured-media helper without loading WP/DB.
$postSource=file_get_contents('/usr/src/wordpress/wp-includes/post.php');
$start=strpos($postSource,'function set_post_thumbnail(');$end=strpos($postSource,"\n}\n",$start)+3;eval(substr($postSource,$start,$end-$start));
$count=0;function ok($v,$why){global $count;$count++;if(!$v)throw new RuntimeException($why);}function denied(callable $fn){try{$fn();return false;}catch(Throwable $e){return true;}}
$store=new Store();$media=new \Weact\CmsMedia(fn()=>$store);$GLOBALS['media']=$media;$media->register();
add_filter('pre_wp_get_loading_optimization_attributes',fn()=>[]);
foreach(['wp_handle_upload_prefilter','wp_handle_sideload_prefilter','add_attachment','wp_generate_attachment_metadata','wp_get_attachment_url','image_downsize','wp_calculate_image_srcset','rest_prepare_attachment','wp_prepare_attachment_for_js','wp_insert_post_data','delete_attachment','wp_trash_post']as$h)ok(isset($GLOBALS['hooks'][$h]),'missing hook '.$h);
$GLOBALS['hooks']['rest_api_init'][0]();ok($GLOBALS['route'][0]==='weact/v1','route registration');
$image=imagecreatetruecolor(4,3);ob_start();imagepng($image);$bytes=ob_get_clean();imagedestroy($image);
$file=tempnam(sys_get_temp_dir(),'cms-test-');file_put_contents($file,$bytes);
$upload=['tmp_name'=>$file,'name'=>'test.png','type'=>'image/png','size'=>strlen($bytes),'error'=>0];
ok(empty($media->prefilter($upload)['error']),'valid image');
foreach([['type'=>'image/jpeg'],['size'=>20971521],['name'=>'bad.svg','type'=>'image/svg+xml']]as$change)ok(!empty($media->prefilter(array_replace($upload,$change))['error']),'invalid upload rejected');
$GLOBALS['manager']=false;ok(!empty($media->prefilter($upload)['error']),'upload permission');$GLOBALS['manager']=true;
$GLOBALS['denied_caps']=['upload_files'];ok(!empty($media->prefilter($upload)['error']),'native upload_files required');$GLOBALS['denied_caps']=[];
$GLOBALS['posts'][1]=(object)['ID'=>1,'post_type'=>'attachment','post_status'=>'inherit','post_parent'=>10];$GLOBALS['meta'][1]['_wp_attached_file']=$file;
$GLOBALS['posts'][10]=(object)['ID'=>10,'post_type'=>'weact_story','post_status'=>'draft','post_password'=>'','post_date_gmt'=>'2020-01-01 00:00:00','post_content'=>'[]'];
$media->offload(1);ok(!file_exists($file),'local source removed');ok(count($store->objects)===5,'private original plus four variants');
$manifest=get_post_meta(1,\Weact\CmsMedia::META);ok(count($manifest['variants'])===4,'manifest');
$md=$media->metadata([],1);ok(count($md['sizes'])===4 && !isset($md['original_image']),'only derivative metadata');
ok(wp_generate_attachment_metadata(1,$file)===$md,'real WP metadata generation after local removal');
ok(get_post_meta(1,'_wp_attached_file')===$md['file'],'attached file synthetic marker');
$GLOBALS['manager']=false;ok($media->attachmentUrl('https://uploads/original.png',1)==='','draft no original fallback');
$v=$manifest['variants']['detail_1600'];$params=['owner'=>'10','attachment'=>'1','uuid'=>$manifest['uuid'],'version'=>'1','sha'=>$v['sha256'],'variant'=>'detail_1600'];
ok($media->serve(new Request($params)) instanceof WP_Error,'draft guest denied');
$GLOBALS['manager']=true;ok($media->serve(new Request($params)) instanceof WP_Error,'editor requires nonce');
$response=$media->serve(new Request($params,['x_wp_nonce'=>'valid']));ok($response instanceof WP_REST_Response && $response->data===$store->objects['derivatives/'.$v['key']],'private derivative');ok($response->headers['Cache-Control']==='private, no-store','private no-store');
$GLOBALS['manager']=false;$GLOBALS['posts'][10]->post_status='publish';
ok($media->serve(new Request($params)) instanceof WP_Error,'published parent alone never exposes uninserted upload');
$GLOBALS['posts'][10]->post_content=json_encode([['blockName'=>'core/image','attrs'=>['id'=>1],'innerBlocks'=>[]]]);
$response=$media->serve(new Request($params));ok($response instanceof WP_REST_Response,'saved public image reference');ok($response->headers['Cache-Control']==='private, no-store','public revocation no-store');
ob_start();$served=($GLOBALS['hooks']['rest_pre_serve_request'][0])(false,$response,new Request($params));$raw=ob_get_clean();ok($served===true && $raw===$response->data,'raw REST bytes without JSON encoding');
foreach(['/weact/v1/cms-media/test','/weact/v1/next-cms/media']as$route){
    ob_start();$served=($GLOBALS['hooks']['rest_pre_serve_request'][0])(false,$response,new Request($params,[],'HEAD',$route));$raw=ob_get_clean();
    ok($served===true && $raw==='','HEAD validates but emits no binary body');
}
$GLOBALS['posts'][10]->post_password='protected';ok($media->serve(new Request($params)) instanceof WP_Error,'password fence');$GLOBALS['posts'][10]->post_password='';
$GLOBALS['posts'][10]->post_date_gmt='2999-01-01 00:00:00';ok($media->serve(new Request($params)) instanceof WP_Error,'future fence');$GLOBALS['posts'][10]->post_date_gmt='2020-01-01 00:00:00';
$GLOBALS['posts'][1]->post_parent=0;$GLOBALS['posts'][10]->post_content='[]';ok($media->serve(new Request($params)) instanceof WP_Error,'unassociated denied');
$GLOBALS['posts'][10]->post_content=json_encode([['blockName'=>'core/gallery','attrs'=>['ids'=>[1]],'innerBlocks'=>[]]]);ok($media->serve(new Request($params)) instanceof WP_REST_Response,'gallery association');
$GLOBALS['posts'][10]->post_content=json_encode([['blockName'=>'core/group','attrs'=>[],'innerBlocks'=>[['blockName'=>'core/image','attrs'=>['id'=>1],'innerBlocks'=>[]]]]]);ok($media->serve(new Request($params)) instanceof WP_REST_Response,'nested image');
foreach([['blockName'=>'core/cover','attrs'=>['id'=>1]],['blockName'=>'core/media-text','attrs'=>['mediaId'=>1]]]as$block){$GLOBALS['posts'][10]->post_content=json_encode([$block]);ok($media->serve(new Request($params)) instanceof WP_REST_Response,'saved cover/media-text reference');}
$GLOBALS['posts'][10]->post_content='[]';$GLOBALS['meta'][10]['_thumbnail_id']=1;ok($media->serve(new Request($params)) instanceof WP_REST_Response,'featured image');
$params['version']='2';ok($media->serve(new Request($params)) instanceof WP_Error,'version fence');$params['version']='1';$params['sha']=str_repeat('0',64);ok($media->serve(new Request($params)) instanceof WP_Error,'digest fence');$params['sha']=$v['sha256'];
$old=$store->objects['derivatives/'.$v['key']];$store->objects['derivatives/'.$v['key']]='not webp';ok($media->serve(new Request($params)) instanceof WP_Error,'byte integrity');$store->objects['derivatives/'.$v['key']]=$old;
$store->onGet=function(){$GLOBALS['posts'][10]->post_status='draft';};ok($media->serve(new Request($params)) instanceof WP_Error,'revoked during fetch');$store->onGet=null;$GLOBALS['posts'][10]->post_status='publish';
$src=$media->downsize(false,1,'full');ok($src[1]===4 && $src[2]===3 && !str_contains($src[0],'source.png'),'full means derivative');
$sources=$media->srcset([],[$src[1],$src[2]],$src[0],$md,1);ok(count($sources)===1 && !str_contains(json_encode($sources),'originals'),'deduplicated detail srcset');
ok(isset($sources[4]) && str_contains($sources[4]['url'],'detail_1600'),'srcset retains aspect ratio for tiny full images');
$GLOBALS['manager']=true;$GLOBALS['admin']=true;$url=$media->attachmentUrl('',1);ok(str_contains($url,'_wpnonce=valid'),'runtime editor nonce');
$data=$media->stripSavedNonces(['post_content'=>'<img src="'.$url.'" srcset="'.$url.' 4w">']);ok(!str_contains($data['post_content'],'_wpnonce'),'nonce never persisted');
foreach(['?foo=1&amp;_wpnonce=valid','?foo=1\\u0026_wpnonce=valid','?_wpnonce=valid&amp;foo=1','?foo=1&#038;_wpnonce=valid']as$query){
    $data=$media->stripSavedNonces(['post_content'=>'<img src="https://example.test/image'.$query.'">']);ok(!str_contains($data['post_content'],'_wpnonce') && str_contains($data['post_content'],'foo=1'),'all serialized nonce delimiters removed');
}
// Saved editor URL owner0 must become the actual public post owner, without nonce.
$GLOBALS['manager']=false;$html=\Weact\CmsMedia::renderBody('<img src="'.preg_replace('~/cms-media/10/~','/cms-media/0/',$url).'">',10);
ok(str_contains($html,'/cms-media/10/1/') && !str_contains($html,'_wpnonce'),'render public owner binding');
$GLOBALS['posts'][10]->post_status='draft';ok(!str_contains(\Weact\CmsMedia::renderBody('<img src="'.$url.'">',10),'/cms-media/'),'draft guest render denied');
$GLOBALS['manager']=true;ok(str_contains(\Weact\CmsMedia::renderBody('<img src="'.$url.'">',10),'_wpnonce=valid'),'draft editor render nonce');$GLOBALS['posts'][10]->post_status='publish';
$rest=$media->restAttachment(new WP_REST_Response(['source_url'=>'original','media_details'=>['original_image'=>'original']]),get_post(1),new Request([],['x_wp_nonce'=>'valid']));ok($rest->data['mime_type']==='image/webp' && !str_contains(json_encode($rest->data),'original_image'),'REST webp metadata');
$media->fence(1);ok($media->serve(new Request($params,['x_wp_nonce'=>'valid'])) instanceof WP_Error,'deleted fence includes editor');ok(count($store->objects)===5,'retention originals preserved');
ok($media->attachmentCaps(['edit_posts'],'edit_post',5,[1])===['edit_weact_contents'],'fenced CMS media remains manageable');
ok($media->attachmentCaps(['edit_posts'],'edit_post',5,[99])===['edit_posts'],'unmanaged attachment cap unchanged');
// Real core srcset and featured-media flow on a draft/unattached large image.
$file=tempnam(sys_get_temp_dir(),'cms-test-');$image=imagecreatetruecolor(1500,900);ob_start();imagepng($image);$large=ob_get_clean();imagedestroy($image);file_put_contents($file,$large);
$GLOBALS['posts'][3]=(object)['ID'=>3,'post_type'=>'attachment','post_status'=>'inherit','post_parent'=>0];$GLOBALS['meta'][3]['_wp_attached_file']=$file;$GLOBALS['manager']=true;$GLOBALS['admin']=false;$media->offload(3);
$GLOBALS['posts'][10]->post_status='draft';ok(set_post_thumbnail(10,3)!==false && get_post_thumbnail_id(10)===3,'native REST draft featured selection without generic edit_posts');
$draftManifest=get_post_meta(3,\Weact\CmsMedia::META);$draftV=$draftManifest['variants']['detail_1600'];$draftParams=['owner'=>'10','attachment'=>'3','uuid'=>$draftManifest['uuid'],'version'=>'1','sha'=>$draftV['sha256'],'variant'=>'detail_1600'];
$GLOBALS['denied_caps']=['edit_post:10'];ok($media->serve(new Request($draftParams,['x_wp_nonce'=>'valid'])) instanceof WP_Error,'private owner edit cap required');$GLOBALS['denied_caps']=[];
$GLOBALS['nonce']='valid';ok($media->serve(new Request($draftParams)) instanceof WP_REST_Response,'image nonce query supported');$GLOBALS['nonce']='';
$editor=\Weact\CmsMedia::editorContent('<!-- wp:image {"id":3,"url":"'.$media->stripSavedNonces(['post_content'=>$media->attachmentUrl('',3)])['post_content'].'"} --><img src="'.$media->attachmentUrl('',3).'">',10);
ok(str_contains($editor,'/cms-media/10/3/') && str_contains($editor,'_wpnonce=valid'),'editor reopen transient URL owner and nonce');ok(!str_contains($media->stripSavedNonces(['post_content'=>$editor])['post_content'],'_wpnonce'),'editor raw block and HTML tokens removed on save');
$source=wp_get_attachment_image_src(3,'full');$set=wp_calculate_image_srcset([$source[1],$source[2]],$source[0],wp_get_attachment_metadata(3),3);
ok(is_string($set) && str_contains($set,'960w') && str_contains($set,'1500w') && !str_contains($set,'uploads'),'real core responsive srcset');
ok(str_contains(wp_get_attachment_image(3,'full'),'srcset='),'native image HTML srcset');
$GLOBALS['posts'][10]->post_status='publish';$html=\Weact\CmsMedia::renderBody('<img src="'.$source[0].'">',10);
ok(str_contains($html,'width="1500"') && str_contains($html,'height="900"'),'rendered image intrinsic dimensions reserve layout');
ok(str_contains($html,'srcset=') && str_contains($html,'sizes=') && !str_contains($html,'_wpnonce'),'public rendered responsive HTML nonce free');
$plain=str_replace('/wp-json/','/?rest_route=/',$source[0]);$html=\Weact\CmsMedia::renderBody('<img src="'.$plain.'">',10);ok(str_contains($html,'/cms-media/10/3/'),'plain permalink render binding');
$GLOBALS['manager']=false;
$projectionReads=$store->gets;
$GLOBALS['meta'][3]['_wp_attachment_image_alt']='<b>구조</b> 사진';
$card=\Weact\CmsMedia::publicImage(3,10);
ok(is_array($card) && $card['width']===640 && $card['height']===640 && $card['alt']==='구조 사진','public card dimensions and text alt');
ok(str_contains($card['url'],'/cms-media/10/3/') && str_contains($card['url'],'/'.$draftManifest['variants']['card_640']['sha256'].'/card_640.webp') && !str_contains(json_encode($card),'_wpnonce'),'public explicit owner and digest without nonce');
ok(str_contains($card['srcset'],'320w') && str_contains($card['srcset'],'640w') && !str_contains($card['srcset'],'detail_'),'card srcset only square variants');
$smallCard=\Weact\CmsMedia::publicImage(3,10,'card_320');ok($smallCard['width']===320 && $smallCard['height']===320 && str_contains($smallCard['url'],'card_320.webp'),'explicit 320 square projection');
$GLOBALS['manager']=true;ok(!str_contains(json_encode(\Weact\CmsMedia::publicImage(3,10)),'_wpnonce'),'authenticated public helper still emits public URLs');$GLOBALS['manager']=false;
foreach(['detail_960','detail_1600']as$name){$feed=\Weact\CmsMedia::publicImage(3,10,$name);ok($feed['width']===$draftManifest['variants'][$name]['width'] && $feed['height']===$draftManifest['variants'][$name]['height'] && str_contains($feed['srcset'],'960w') && str_contains($feed['srcset'],'1500w') && !str_contains($feed['srcset'],'card_'),'feed srcset original ratio');}
foreach(['draft','private','future','trash']as$status){$GLOBALS['posts'][10]->post_status=$status;$GLOBALS['manager']=true;ok(\Weact\CmsMedia::publicImage(3,10)===null,'public helper never bypasses status for editors');}$GLOBALS['posts'][10]->post_status='publish';$GLOBALS['manager']=false;
$GLOBALS['posts'][10]->post_password='protected';ok(\Weact\CmsMedia::publicImage(3,10)===null,'public helper password fence');$GLOBALS['posts'][10]->post_password='';
$GLOBALS['posts'][10]->post_date_gmt='2999-01-01 00:00:00';ok(\Weact\CmsMedia::publicImage(3,10)===null,'public helper future date fence');$GLOBALS['posts'][10]->post_date_gmt='2020-01-01 00:00:00';
unset($GLOBALS['meta'][10]['_thumbnail_id']);$GLOBALS['posts'][3]->post_parent=10;ok(\Weact\CmsMedia::publicImage(3,10)===null,'public helper rejects parent only');
foreach([['blockName'=>'core/image','attrs'=>['id'=>3]],['blockName'=>'core/gallery','attrs'=>['ids'=>[3]]],['blockName'=>'core/gallery','innerBlocks'=>[['blockName'=>'core/image','attrs'=>['id'=>3]]]],['blockName'=>'core/cover','attrs'=>['id'=>3]],['blockName'=>'core/media-text','attrs'=>['mediaId'=>3]]]as$block){$GLOBALS['posts'][10]->post_content=json_encode([$block]);ok(\Weact\CmsMedia::publicImage(3,10)!==null,'public helper saved block references');}
$GLOBALS['posts'][10]->post_content='[]';$GLOBALS['meta'][10]['_thumbnail_id']=3;
ok(\Weact\CmsMedia::publicImage(3,10,'original')===null && \Weact\CmsMedia::publicImage(3,0)===null && \Weact\CmsMedia::publicImage(0,10)===null && \Weact\CmsMedia::publicImage(999,10)===null,'public helper invalid identities');
$GLOBALS['posts'][3]->post_status='trash';ok(\Weact\CmsMedia::publicImage(3,10)===null,'public helper attachment trash fence');$GLOBALS['posts'][3]->post_status='inherit';
$GLOBALS['meta'][3]['_weact_cms_media_fenced']='1';ok(\Weact\CmsMedia::publicImage(3,10)===null,'public helper deletion access fence');unset($GLOBALS['meta'][3]['_weact_cms_media_fenced']);
$GLOBALS['meta'][3]['_wp_attachment_image_alt']=[];ok(\Weact\CmsMedia::publicImage(3,10)['alt']==='','invalid alt has empty fallback');
unset($GLOBALS['meta'][1]['_weact_cms_media_fenced']);$GLOBALS['meta'][10]['_thumbnail_id']=1;$tiny=\Weact\CmsMedia::publicImage(1,10);ok(count(explode(', ',$tiny['srcset']))===1,'public srcset deduplicates tiny dimensions');$GLOBALS['meta'][1]['_weact_cms_media_fenced']='1';$GLOBALS['meta'][10]['_thumbnail_id']=3;
$savedAttachment=$GLOBALS['posts'][3];unset($GLOBALS['posts'][3]);ok(\Weact\CmsMedia::publicImage(3,10)===null,'hard deleted attachment denied');$GLOBALS['posts'][3]=$savedAttachment;
foreach([['version'=>0],['version'=>2],['variants'=>array_replace($draftManifest['variants'],['card_640'=>array_replace($draftManifest['variants']['card_640'],['sha256'=>'invalid'])])]]as$change){$GLOBALS['meta'][3][\Weact\CmsMedia::META]=array_replace($draftManifest,$change);ok(\Weact\CmsMedia::publicImage(3,10)===null,'public version and sha metadata fence');}$GLOBALS['meta'][3][\Weact\CmsMedia::META]=$draftManifest;
ok($store->gets===$projectionReads,'public projection does not fetch objects');
foreach([['key'=>'cms/originals/'.$draftManifest['uuid'].'/v1/source.png'],['mime'=>'image/png'],['width'=>'1500'],['height'=>0],['bytes'=>20971521],['sha256'=>str_repeat('f',64)]]as$change){
    $bad=$draftManifest;$bad['variants']['detail_1600']=array_replace($draftV,$change);$GLOBALS['meta'][3][\Weact\CmsMedia::META]=$bad;$before=$store->gets;
    ok($media->serve(new Request($draftParams)) instanceof WP_Error && $store->gets===$before,'invalid manifest blocked before storage');
    if(($change['sha256']??null)!==str_repeat('f',64))ok(\Weact\CmsMedia::publicImage(3,10)===null,'public helper invalid manifest rejected');
}
$GLOBALS['meta'][3][\Weact\CmsMedia::META]=$draftManifest;
$GLOBALS['meta'][3]['_wp_attached_file']='original.png';ok($media->serve(new Request($draftParams)) instanceof WP_Error,'attached-file drift denied');$GLOBALS['meta'][3]['_wp_attached_file']=$media->metadata([],3)['file']??'';
$GLOBALS['meta'][3]['_wp_attached_file']='weact-cms-private/'.$draftManifest['uuid'].'/v1/detail_1600.webp';
$bad=$draftManifest;$bad['variants']['detail_1600']['sha256']=hash('sha256',$bytes);$bad['variants']['detail_1600']['bytes']=strlen($bytes);$GLOBALS['meta'][3][\Weact\CmsMedia::META]=$bad;$store->objects['derivatives/'.$draftV['key']]=$bytes;$magicParams=$draftParams;$magicParams['sha']=hash('sha256',$bytes);
ok($media->serve(new Request($magicParams)) instanceof WP_Error,'matching checksum cannot disguise PNG as WebP');$GLOBALS['meta'][3][\Weact\CmsMedia::META]=$draftManifest;
foreach(['-1','01',str_repeat('9',50)]as$id){$bad=$draftParams;$bad['attachment']=$id;ok($media->serve(new Request($bad)) instanceof WP_Error,'canonical route IDs required');}
$GLOBALS['manager']=true;
// A readback/marker failure must not publish even a fully written S3 manifest.
$file=tempnam(sys_get_temp_dir(),'cms-test-');file_put_contents($file,$bytes);$GLOBALS['posts'][4]=(object)['ID'=>4,'post_type'=>'attachment','post_status'=>'inherit','post_parent'=>10];$GLOBALS['meta'][4]['_wp_attached_file']=$file;$GLOBALS['meta_fail_key']='_wp_attached_file';
ok(denied(fn()=>$media->offload(4)),'attached marker readback failure aborts');ok(!file_exists($file) && $media->attachmentUrl('https://uploads/original.png',4)==='','marker failure remains inaccessible');$GLOBALS['meta_fail_key']=null;
// Failure must remove accepted local bytes and never expose a local URL.
$file=tempnam(sys_get_temp_dir(),'cms-test-');file_put_contents($file,$bytes);$GLOBALS['posts'][2]=(object)['ID'=>2,'post_type'=>'attachment','post_status'=>'inherit','post_parent'=>0];$GLOBALS['meta'][2]['_wp_attached_file']=$file;$store->fail=true;
ok(denied(fn()=>$media->offload(2)),'storage failure');ok(!file_exists($file) && $media->attachmentUrl('https://uploads/original.png',2)==='','failed source removed and fenced');
$rest=$media->restAttachment(new WP_REST_Response(['guid'=>['raw'=>'local-original','rendered'=>'local-original']]),get_post(2),new Request([],['x_wp_nonce'=>'valid']));ok(!str_contains(json_encode($rest->data),'local-original'),'failed attachment GUID never falls back to original');
echo "cms media assertions passed ($count)\n";
}
