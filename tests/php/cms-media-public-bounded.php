<?php
declare(strict_types=1);
const ARRAY_A='ARRAY_A';
$native=($argv[1]??'')==='native';
if($native){
    define('ABSPATH','/usr/src/wordpress/');define('WPINC','wp-includes');define('OBJECT','OBJECT');define('ARRAY_N','ARRAY_N');
    foreach(['class-wp-post.php','post.php','meta.php','post-thumbnail-template.php']as$file)require '/usr/src/wordpress/wp-includes/'.$file;
    function wp_cache_get($id,$group){return$group==='post_meta'?['unrelated'=>['cached']]:false;}
    function wp_installing(){return false;}
    function absint($value){return abs((int)$value);}
}else{
    #[AllowDynamicProperties]class WP_Post {function __construct(object $row){foreach(get_object_vars($row)as$k=>$v)$this->$k=$v;}}

function get_post($id){if($id instanceof WP_Post&&($id->filter??null)==='raw')return$id;$id=$id instanceof WP_Post?(int)$id->ID:(int)$id;$GLOBALS['rawCalls'][]=$id;$GLOBALS['rawTransferred'][]=strlen((string)($GLOBALS['posts'][$id]['post_content']??''));if($GLOBALS['forbidRaw'])throw new RuntimeException('Raw post SELECT-star forbidden');return isset($GLOBALS['posts'][$id])?new WP_Post((object)$GLOBALS['posts'][$id]):null;}
function clean_post_cache($id){$GLOBALS['cleanCalls'][]=$id;get_post($id);}
function get_post_meta($id,$key,$single=true){$v=apply_filters('get_post_metadata',null,$id,$key,$single);if($v!==null)return$single&&is_array($v)?$v[0]:$v;if($GLOBALS['forbidMeta']){get_post($id);throw new RuntimeException('Unbounded metadata/default read');}return$GLOBALS['meta'][$id][$key]??'';}
function get_post_thumbnail_id($post){$post=get_post($post);return$post?(int)get_post_meta($post->ID,'_thumbnail_id'):0;}
}
function add_filter($name,$callback,...$args){$GLOBALS['filters'][$name]=$callback;}function remove_filter($name,$callback,...$args){unset($GLOBALS['filters'][$name]);}
function apply_filters($name,$value,...$args){if($name==='get_post_metadata'&&($GLOBALS['metaHook']??null))($GLOBALS['metaHook'])(...$args);return isset($GLOBALS['filters'][$name])?($GLOBALS['filters'][$name])($value,...$args):$value;}
class WP_Error {function __construct(public string $code,public string $message,public array $data=[]) {}}
class WP_REST_Response {function __construct(public $data,public int $status=200,public array $headers=[]) {}}
function wp_cache_delete($id,$group){}
function parse_blocks($text){return json_decode($text,true)??[];}function current_user_can($cap,...$args){return$GLOBALS['manager'];}function wp_verify_nonce($nonce,$action){return$nonce==='valid';}
class Request {function __construct(public array $params,public array $headers=[]){}function get_url_params(){return$this->params;}function get_header($name){return$this->headers[$name]??'';}function get_param($name){return null;}}
// SELECT-only observer; emulates CASE so oversized raw values never cross into PHP rows.
class DB {
    public $prefix='weactnew_',$posts='weactnew_posts',$last_error='',$queries=[],$hook=null,$transferred=[];
    function get_row($sql){$GLOBALS['rawCalls'][]=$sql;throw new RuntimeException('Raw WordPress SELECT forbidden');}
    function prepare($sql,...$args){foreach($args as$arg)$sql=preg_replace('/%[sd]/',is_int($arg)?(string)$arg:"'".str_replace("'","''",$arg)."'",$sql,1);return$sql;}
    function get_results($sql,$mode){
        $this->queries[]=$sql;if($this->hook)($this->hook)($sql,count($this->queries));
        if(str_contains($sql,'public_media_owner')||str_contains($sql,'public_media_attachment')){
            $owner=str_contains($sql,'public_media_owner');$names=$owner?['ID','post_type','post_status','post_password','post_author','post_date','post_date_gmt','post_modified_gmt','post_name','post_title','post_excerpt','post_content']:['ID','post_type','post_status','post_parent','post_author','post_mime_type'];
            preg_match('/WHERE ID=([0-9]+)/',$sql,$match);$id=(int)$match[1];if(!isset($GLOBALS['posts'][$id]))return[];
            $row=array_intersect_key($GLOBALS['posts'][$id],array_fill_keys($names,true));$over=false;
            if($owner)foreach(['post_title'=>1200,'post_excerpt'=>65536,'post_content'=>1048576]as$key=>$cap)if(strlen((string)($row[$key]??''))>$cap)$over=true;
            preg_match('/\)>\s*([0-9]+)/',$sql,$budget);$bytes=1;foreach($row as$value)$bytes+=strlen((string)$value);if($bytes>(int)($budget[1]??PHP_INT_MAX))$over=true;
            if($over)foreach($row as&$value)$value=null;unset($value);$row['row_oversized']=$over?'1':'0';$rows=[$row];
        }else{
            $rows=$GLOBALS['metadataRows']??$this->metaRows();$bytes=0;$counts=[];
            foreach($rows as$row){$bytes+=strlen((string)$row['post_id'])+strlen((string)$row['meta_id'])+strlen((string)$row['meta_key'])+strlen((string)$row['meta_value'])+1;$k=$row['post_id'].'/'.$row['meta_key'];$counts[$k]=($counts[$k]??0)+1;}
            preg_match('/bounds.total_bytes<=([0-9]+)/',$sql,$budget);
            foreach($rows as&$row){$key=$row['post_id'].'/'.$row['meta_key'];if(count($rows)>10||$bytes>(int)$budget[1]||$counts[$key]!==1||strlen((string)$row['meta_value'])>($row['meta_key']==='_wp_attachment_image_alt'?8192:65536)){$row=['post_id'=>null,'meta_id'=>null,'meta_key'=>null,'meta_value'=>null,'meta_oversized'=>'1'];}}
            unset($row);$rows=array_slice($rows,0,11);
        }
        foreach($rows as$row)foreach($row as$value)$this->transferred[]=is_string($value)?strlen($value):0;
        return$rows;
    }
    function metaRows(){
        $rows=[];foreach($GLOBALS['meta']as$id=>$fields)foreach($fields as$key=>$value){if(!in_array($key,['_thumbnail_id','_weact_cms_media','_weact_cms_media_fenced','_wp_attached_file','_wp_attachment_image_alt'],true))continue;$rows[]=['post_id'=>(string)$id,'meta_id'=>(string)(count($rows)+1),'meta_key'=>$key,'meta_value'=>is_array($value)?serialize($value):(string)$value,'meta_oversized'=>'0'];}return$rows;
    }
}

require __DIR__.'/../../wp-content/plugins/weact-core/src/ImageProcessor.php';require __DIR__.'/../../wp-content/plugins/weact-core/src/Cms.php';require __DIR__.'/../../wp-content/plugins/weact-core/src/CmsMedia.php';
$checks=0;function check($yes,$why){$GLOBALS['checks']++;if(!$yes)throw new RuntimeException($why);}function deny($v){check($v instanceof WP_Error&&$v->data['status']===404,'unchanged public failure404');}
function fixture(){global$wpdb;$wpdb=new DB;$GLOBALS['rawCalls']=[];$GLOBALS['rawTransferred']=[];$GLOBALS['cleanCalls']=[];$GLOBALS['filters']=[];$GLOBALS['forbidRaw']=true;$GLOBALS['forbidMeta']=true;$GLOBALS['manager']=false;$GLOBALS['metadataRows']=null;$GLOBALS['metaHook']=null;
 $bytes=base64_decode('UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEAAgA0JaQAA3AA/vuUAAA=');$info=getimagesizefromstring($bytes);if(!$info)throw new RuntimeException('Valid local static WebP fixture required');$uuid='11111111-2222-4333-8444-555555555555';$variants=[];foreach(['card_320','card_640','detail_960','detail_1600']as$name)$variants[$name]=['key'=>"cms/derivatives/$uuid/v1/".Weact\ImageProcessor::VERSION."/$name.webp",'width'=>$info[0],'height'=>$info[1],'bytes'=>strlen($bytes),'sha256'=>hash('sha256',$bytes),'mime'=>'image/webp'];$m=['uuid'=>$uuid,'version'=>1,'variants'=>$variants];
 $GLOBALS['posts']=[10=>['ID'=>'10','post_type'=>'weact_story','post_status'=>'publish','post_password'=>'','post_author'=>'7','post_date'=>'2020-01-01 09:00:00','post_date_gmt'=>'2020-01-01 00:00:00','post_modified_gmt'=>'2020-01-02 00:00:00','post_name'=>'story','post_title'=>'제목','post_excerpt'=>'','post_content'=>'[]','row_oversized'=>'0'],1=>['ID'=>'1','post_type'=>'attachment','post_status'=>'inherit','post_parent'=>'10','post_author'=>'7','post_mime_type'=>'image/webp','row_oversized'=>'0']];$GLOBALS['meta']=[10=>['_thumbnail_id'=>'1'],1=>['_weact_cms_media'=>$m,'_wp_attached_file'=>"weact-cms-private/$uuid/v1/detail_1600.webp"]];
 $GLOBALS['store']=new class($bytes){public int $reads=0;public $hook=null;function __construct(public string $bytes){}function get($kind,$key){$this->reads++;if(isset($GLOBALS['filters']['get_post_metadata']))throw new RuntimeException('Metadata scope leaked across storage');if($this->hook)($this->hook)();return$this->bytes;}};$GLOBALS['media']=new Weact\CmsMedia(fn()=>$GLOBALS['store']);$GLOBALS['request']=new Request(['attachment'=>'1','owner'=>'10','uuid'=>$uuid,'version'=>'1','sha'=>$variants['card_320']['sha256'],'variant'=>'card_320']);}
fixture();$v=$media->serve($request);check($v instanceof WP_REST_Response&&$v->data===$store->bytes,'anonymous bounded binary route returns exact validated WebP');check($rawCalls===[]&&$cleanCalls===[],'anonymous route never loads raw owner/attachment posts');check($store->reads===1&&$filters===[],'one GET and scoped cleanup');check($v->headers===['Content-Type'=>'image/webp','Cache-Control'=>'private, no-store','X-Content-Type-Options'=>'nosniff','Content-Length'=>(string)strlen($store->bytes)],'unchanged binary headers');

// The SQL model enforces producer caps before returning LONGTEXT, not after PHP reads it.
foreach($wpdb->queries as$sql){check(!str_contains($sql,'SELECT *'),'no raw SELECT-star');if(str_contains($sql,'public_media_owner'))check(str_contains($sql,'CASE WHEN')&&str_contains($sql,'OCTET_LENGTH(COALESCE(post_content'),'owner caps applied in SELECT');if(str_contains($sql,'public_media_metadata'))check(str_contains($sql,'bounds.total_bytes<=')&&str_contains($sql,'per.key_count=1')&&str_contains($sql,'LIMIT 11'),'metadata aggregate/count/duplicate bounds in same statement');}
check(count($wpdb->queries)===12,'bounded two-phase snapshots twelve core reads');
foreach(['weact_page','weact_story']as$type){fixture();$posts[10]['post_type']=$type;check($media->serve($request)instanceof WP_REST_Response,'both existing native CMS types');}
foreach(['draft','private','future','trash']as$status){fixture();$posts[10]['post_status']=$status;deny($media->serve($request));check($store->reads===0,'not public before storage');}
foreach(['password','date','wrongType','noReference','parentOnly','missing','trashAsset','wrongAsset','fence','marker','ownerZero']as$case){fixture();switch($case){case'password':$posts[10]['post_password']='secret';break;case'date':$posts[10]['post_date_gmt']='2999-01-01 00:00:00';break;case'wrongType':$posts[10]['post_type']='post';break;case'noReference':case'parentOnly':unset($meta[10]['_thumbnail_id']);break;case'missing':unset($meta[1]['_weact_cms_media']);break;case'trashAsset':$posts[1]['post_status']='trash';break;case'wrongAsset':$posts[1]['post_type']='page';break;case'fence':$meta[1]['_weact_cms_media_fenced']='1';break;case'marker':$meta[1]['_wp_attached_file']='foreign';break;case'ownerZero':$request->params['owner']='0';}deny($media->serve($request));check($store->reads===0&&$filters===[],'before-storage refusal and cleanup '.$case);}
foreach(['core/image','core/cover','core/media-text','core/gallery','nested']as$name){fixture();unset($meta[10]['_thumbnail_id']);$b=['blockName'=>$name,'attrs'=>$name==='core/media-text'?['mediaId'=>1]:($name==='core/gallery'?['ids'=>[1]]:['id'=>1])];if($name==='nested')$b=['blockName'=>'core/group','innerBlocks'=>[['blockName'=>'core/image','attrs'=>['id'=>1]]]];$posts[10]['post_content']=json_encode([$b]);check($media->serve($request)instanceof WP_REST_Response,'native saved reference '.$name);check($rawCalls===[],'no raw metadata default when thumbnail absent');}
foreach(['post_title'=>1201,'post_excerpt'=>65537,'post_content'=>2097152]as$key=>$length){fixture();$posts[10][$key]=str_repeat('x',$length);deny($media->serve($request));check($store->reads===0&&$rawCalls===[],'oversized owner refused before storage/raw loads');check(max($wpdb->transferred)<=1200,'oversized raw body never transferred by SQL model');}
fixture();foreach(['post_title','post_excerpt','post_content']as$key)$posts[1][$key]=str_repeat('x',2097152);check($media->serve($request)instanceof WP_REST_Response,'attachment arbitrary text is never transferred');foreach($wpdb->queries as$sql)if(str_contains($sql,'public_media_attachment'))check(!str_contains($sql,'post_title')&&!str_contains($sql,'post_excerpt')&&!str_contains($sql,'post_content'),'six-field attachment only');
foreach(['body','title','excerpt','private','password','metadata','parent','fence','version']as$case){fixture();$changed=false;$metaHook=static function()use($case,&$changed){if($changed)return;$changed=true;switch($case){case'body':$GLOBALS['posts'][10]['post_content']=str_repeat('x',2097152);break;case'title':$GLOBALS['posts'][10]['post_title']=str_repeat('x',1201);break;case'excerpt':$GLOBALS['posts'][10]['post_excerpt']=str_repeat('x',65537);break;case'private':$GLOBALS['posts'][10]['post_status']='private';break;case'password':$GLOBALS['posts'][10]['post_password']='secret';break;case'metadata':$GLOBALS['meta'][10]['_thumbnail_id']='2';break;case'parent':$GLOBALS['posts'][1]['post_parent']='20';break;case'fence':$GLOBALS['meta'][1]['_weact_cms_media_fenced']='1';break;case'version':$GLOBALS['meta'][1]['_weact_cms_media']['version']=2;}};deny($media->serve($request));check($changed&&$store->reads===0&&$rawCalls===[]&&$filters===[],'metadata-hook race refused before storage '.$case);}
foreach(['body','private','password','date','reference','parent','trash','fence','manifest','alt']as$case){fixture();$store->hook=static function()use($case){switch($case){case'body':$GLOBALS['posts'][10]['post_content']=str_repeat('x',2097152);break;case'private':$GLOBALS['posts'][10]['post_status']='private';break;case'password':$GLOBALS['posts'][10]['post_password']='secret';break;case'date':$GLOBALS['posts'][10]['post_date_gmt']='2999-01-01 00:00:00';break;case'reference':$GLOBALS['meta'][10]['_thumbnail_id']='2';break;case'parent':$GLOBALS['posts'][1]['post_parent']='20';break;case'trash':$GLOBALS['posts'][1]['post_status']='trash';break;case'fence':$GLOBALS['meta'][1]['_weact_cms_media_fenced']='1';break;case'manifest':$GLOBALS['meta'][1]['_weact_cms_media']['variants']['card_640']['width']=2;break;case'alt':$GLOBALS['meta'][1]['_wp_attachment_image_alt']='changed';}};deny($media->serve($request));check($store->reads===1&&$rawCalls===[]&&$filters===[],'post-storage race no byte response '.$case);}
foreach(['uuid'=>'00000000-0000-4000-8000-000000000000','version'=>'2','sha'=>str_repeat('0',64),'variant'=>'original']as$key=>$value){fixture();$request->params[$key]=$value;deny($media->serve($request));check($store->reads===0,'path identity before GET '.$key);}
foreach(['invalid','truncated','extra']as$case){fixture();$store->bytes=$case==='invalid'?'not webp':($case==='truncated'?substr($store->bytes,0,-1):$store->bytes.'x');deny($media->serve($request));check($filters===[],'bad bytes no leaked scope');}
fixture();$meta[1]['_weact_cms_media']['variants']['card_320']['width']=2;deny($media->serve($request));check($store->reads===1,'actual WebP dimensions rechecked');
foreach(['sql','malformedRow','duplicate','oversizeMeta','serializedObject','serializedBad','serializedCycle','foreignMeta','metaOrder']as$case){fixture();if($case==='sql')$wpdb->hook=static function(){$GLOBALS['wpdb']->last_error='SQL failed';};elseif($case==='malformedRow')$posts[10]['extra']='extra';elseif($case==='serializedObject')$meta[1]['_weact_cms_media']='O:8:"stdClass":0:{}';elseif($case==='serializedCycle')$meta[1]['_weact_cms_media']='a:1:{i:0;R:1;}';elseif($case==='serializedBad')$meta[1]['_weact_cms_media']='a:bad';else{$metadataRows=$wpdb->metaRows();if($case==='duplicate'){$r=$metadataRows[0];$r['meta_id']='4';$metadataRows[]=$r;}if($case==='oversizeMeta')$metadataRows[1]['meta_value']=str_repeat('x',65537);if($case==='foreignMeta')$metadataRows[0]['post_id']='99';if($case==='metaOrder')$metadataRows[1]['meta_id']='1';}if($case==='malformedRow')unset($posts[10]['post_title']);deny($media->serve($request));check($store->reads===0&&$filters===[],'malformed/sql metadata refusal '.$case);}
fixture();$meta[1]['unrelated-long-private-meta']=str_repeat('x',2097152);check($media->serve($request)instanceof WP_REST_Response,'unrelated LONGTEXT metadata is excluded at SQL boundary');check(max($wpdb->transferred)<65536,'unrelated giant metadata never transferred');
fixture();$meta[1]['_wp_attachment_image_alt']=str_repeat('x',8193);deny($media->serve($request));check($store->reads===0&&max($wpdb->transferred)<8193,'oversized selected metadata CASE hides raw value');
fixture();$meta[1]['_wp_attachment_image_alt']="\xff";deny($media->serve($request));check($store->reads===0,'invalid UTF8 selected metadata refuses');
fixture();$metadataRows=$wpdb->metaRows();for($i=0;$i<12;$i++)$metadataRows[]=['post_id'=>'1','meta_id'=>(string)($i+4),'meta_key'=>'_wp_attachment_image_alt','meta_value'=>str_repeat('x',8192),'meta_oversized'=>'0'];deny($media->serve($request));check($store->reads===0&&max($wpdb->transferred)<8192,'metadata row-count/duplicate aggregate CASE before transfer');
// A manager without nonce stays on the same anonymous reference/publication path.
fixture();$manager=true;$posts[10]['post_status']='draft';deny($media->serve($request));check($rawCalls===[]&&$store->reads===0,'nonce-less manager cannot expose draft');
if($native){
    // Real WordPress default metadata uses object subtype -> get_post_type -> SELECT-star.
    fixture();$GLOBALS['wp_meta_keys']=['post'=>['weact_story'=>['_thumbnail_id'=>['default'=>1]]]];add_filter('default_post_metadata','filter_default_metadata');unset($meta[10]['_thumbnail_id']);$posts[10]['post_content']=json_encode([['blockName'=>'core/image','attrs'=>['id'=>1]]]);
    $v=$media->serve($request);check($v instanceof WP_REST_Response&&$rawCalls===[],'actual WP missing metadata default is short-circuited');
    try{get_post_meta(10,'_thumbnail_id',true);throw new RuntimeException('Expected raw default loader');}catch(RuntimeException $e){check($e->getMessage()==='Raw WordPress SELECT forbidden'&&count($rawCalls)===1,'actual native default control invokes raw SELECT-star');}
    echo "Actual pinned WP metadata/thumbnail paths exercised; absent native default control loads raw post\n";
}else{
    fixture();$forbidRaw=false;$forbidMeta=false;$manager=true;$posts[10]['post_status']='draft';$request->headers=['x_wp_nonce'=>'valid'];$v=$media->serve($request);check($v instanceof WP_REST_Response&&$store->reads===1,'private nonce path remains allowed');check($wpdb->queries===[]&&$cleanCalls===[1,10,1,10]&&$rawCalls!==[],'private path retains old freshness and native permissions');
    fixture();$forbidRaw=false;$forbidMeta=false;$manager=true;$posts[10]['post_status']='draft';$request->headers=['x_wp_nonce'=>'valid'];$store->hook=static function(){$GLOBALS['meta'][1]['_weact_cms_media_fenced']='1';};deny($media->serve($request));check($store->reads===1,'private late attachment fence unchanged');
}
echo "Public bounded CMS media $checks assertions passed\n";
