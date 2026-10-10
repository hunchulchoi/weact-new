<?php
declare(strict_types=1);
namespace {
class WP_Error {public function __construct(public string $code,public string $message,public array $data=[]){}function get_error_data(){return $this->data;}}
#[\AllowDynamicProperties]
class WP_Post {public function __construct(object $row){foreach(get_object_vars($row)as$k=>$v)$this->$k=$v;}}
function get_post_meta($id,$key,$single=true){if($GLOBALS['metaHook']??null)($GLOBALS['metaHook'])($id,$key);$filter=$GLOBALS['scopedFilters']['get_post_metadata']??null;if($filter){$v=$filter(null,$id,$key,$single);if($v!==null)return $single&&is_array($v)?$v[0]:$v;}$values=isset($GLOBALS['cachedMeta'][$id])?($GLOBALS['cachedMeta'][$id][$key]??[]):(isset($GLOBALS['metaValues'][$key])?[$GLOBALS['metaValues'][$key]]:[]);return $single?($values[0]??''):$values;}
function maybe_unserialize($value){return$value;}function add_filter($name,$callback,...$args){$GLOBALS['scopedFilters'][$name]=$callback;}function remove_filter($name,$callback,...$args){unset($GLOBALS['scopedFilters'][$name]);}function clean_post_cache($id){throw new RuntimeException('Unbounded cache loader forbidden');}function wp_cache_delete($id,$group){unset($GLOBALS['cachedMeta'][$id]);}function wp_cache_set($id,$value,$group){if($GLOBALS['cacheSetFail']??false)return false;$GLOBALS['cachedMeta'][$id]=$value;return true;}function apply_filters($name,$value,...$args){return$value;}
define('ARRAY_A','ARRAY_A');$checks=0;
function check($ok,$why){$GLOBALS['checks']++;if(!$ok)throw new RuntimeException($why);}
function status($v,$wanted){check($v instanceof WP_Error && $v->data['status']===$wanted,'safe error status '.$wanted);}
}
namespace {
require __DIR__.'/../../wp-content/plugins/weact-core/src/CmsCategory.php';
require __DIR__.'/../../wp-content/plugins/weact-core/src/CmsBridge.php';
require __DIR__.'/../../wp-content/plugins/weact-core/src/PublicContentBridge.php';
require __DIR__.'/../../wp-content/plugins/weact-core/src/PublicRichBodyParser.php';
use Weact\PublicContentBridge as B;
$uuid='12345678-1234-4234-8234-123456789abc';
function nativeRow(){return ['ID'=>'12','post_type'=>'weact_story','post_status'=>'publish','post_password'=>'','post_author'=>'7','post_title'=>'공개 글','post_content'=>'<p>본문 &amp; 🐕</p><script>private()</script><p>다음</p>','post_excerpt'=>'<p>요약</p>','post_date_gmt'=>'2026-01-01 00:00:00','post_modified_gmt'=>'2026-01-02 00:00:00','post_date'=>'2026-01-01 09:00:00','post_name'=>'owned'];}
function contentRow(){return ['id'=>'1','public_id'=>$GLOBALS['uuid'],'kind'=>'story','category_code'=>null,'title'=>'공개 글','summary'=>'요약','body_html'=>'<p>본문</p>','publication_status'=>'published','deleted_at'=>null,'author_ref'=>'wp:7','source_published_at'=>'2026-01-01 00:00:00.000000','created_at'=>'2026-01-01 00:00:00.000000','updated_at'=>'2026-01-02 00:00:00.000000','version'=>'2'];}
class DB {public $prefix='weactnew_',$last_error='',$reads=0,$after=null,$queries=[];function prepare($sql,...$args){return $sql;}function get_results($sql,$mode){$this->last_error='';$this->reads++;$this->queries[]=$sql;if($this->after)($this->after)($sql,$this->reads);if(str_contains($sql,'weact_contents'))return $GLOBALS['visible']?[$GLOBALS['content']]:[];if(str_contains($sql,'meta_id')){if($GLOBALS['metadataRows']!==null)return $GLOBALS['metadataRows'];$out=[];foreach($GLOBALS['metaValues']as$k=>$v)$out[]=['meta_id'=>(string)(count($out)+1),'meta_key'=>$k,'meta_value'=>$v,'meta_oversized'=>'0'];return $out;}return [$GLOBALS['native']];}}
function resetFixture(){global $wpdb,$content,$native,$visible,$metaValues,$uuid;$GLOBALS['cachedMeta']=[];$GLOBALS['cacheSetFail']=false;$GLOBALS['metadataRows']=null;$GLOBALS['metaHook']=null;$wpdb=new DB;$content=contentRow();$native=nativeRow();$visible=true;$metaValues=['_weact_public_id'=>$uuid,'_weact_board_tab'=>'rescue','_weact_content_kind'=>'story'];}

check(method_exists(B::class,'getRich'),'Native rich content method missing');
resetFixture();$plain=B::get($uuid);$sql=$wpdb->queries;
resetFixture();$rich=B::getRich($uuid);check(is_array($rich),'anonymous rich content receipt');
check(array_keys($rich)===['publicId','version','kind','category','title','summary','document','omittedMedia','omittedLinks','publishedAt','modifiedAt','publication'],'exact12 rich receipt');
foreach(['publicId','version','kind','category','title','summary','publishedAt','modifiedAt','publication']as$key)check($rich[$key]===$plain[$key],'plain identity and facts unchanged '.$key);
check($wpdb->queries===$sql,'same bounded SQL snapshots');check($rich['document']['content'][0]['content'][0]['text']==='본문 & 🐕','native canonical HTML selected');
check(!str_contains(json_encode($rich),'private()'),'script content omitted');check($GLOBALS['cachedMeta']===[]&&empty($GLOBALS['scopedFilters']),'cache and metadata resolver cleaned');
$parity=[$rich];
resetFixture();$content['author_ref']=null;$content['body_html']='<h2>독립 글</h2><p><strong>본문</strong></p>';$native['post_content']='<p>not source</p>';
$value=B::getRich($uuid);check($value['document']['content'][0]['type']==='heading','independent canonical body selected');$parity[]=$value;
resetFixture();$native['post_content']='<p>앞<a href="https://PRIVATE.invalid">링크</a></p><figure class="wp-block-image"><img src="https://PRIVATE.invalid/photo" alt="private" /></figure><p>뒤</p>';
$value=B::getRich($uuid);check($value['omittedMedia']===1&&$value['omittedLinks']===1,'native omissions counted');check(!str_contains(json_encode($value),'PRIVATE')&&!str_contains(json_encode($value),'href')&&!str_contains(json_encode($value),'src'),'no media URLs or grant');$parity[]=$value;
if(($argv[1]??'')==='--parity'){echo json_encode($parity,JSON_THROW_ON_ERROR);exit;}
foreach(['upper','query','raw']as$case){resetFixture();$value=$case==='upper'?B::getRich(strtoupper($uuid)):($case==='query'?B::getRich($uuid,['x'=>'private']):B::getRich($uuid,[],'x=1'));status($value,400);check($wpdb->reads===0,'invalid request zero SQL');}
foreach(['draft','private','future','trash','pending']as$state){resetFixture();$native['post_status']=$state;status(B::getRich($uuid),404);}
foreach(['password','future','missing','owner','kind']as$case){resetFixture();if($case==='password')$native['post_password']='private';if($case==='future')$native['post_date_gmt']='2999-01-01 00:00:00';if($case==='missing')$visible=false;if($case==='owner')$content['author_ref']='wp:8';if($case==='kind')$content['kind']='report';status(B::getRich($uuid),in_array($case,['owner','kind'],true)?409:404);}
foreach(['hidden','projection','native','title','owner','meta','version','media']as$case){resetFixture();$wpdb->after=static function($sql,$read)use($case){if($read===5){if($case==='hidden')$GLOBALS['visible']=false;if($case==='projection')$GLOBALS['content']['body_html']='<p>late</p>';if($case==='native')$GLOBALS['native']['post_content']='<p>late</p>';if($case==='title')$GLOBALS['native']['post_title']='late';if($case==='owner')$GLOBALS['native']['post_author']='8';if($case==='meta')$GLOBALS['metaValues']['_weact_board_tab']='press';if($case==='version')$GLOBALS['content']['version']='3';if($case==='media')$GLOBALS['metaValues']['_thumbnail_id']='25';}};status(B::getRich($uuid),$case==='hidden'?404:409);check($GLOBALS['cachedMeta']===[]&&empty($GLOBALS['scopedFilters']),'race clean snapshot scope');}
foreach(['native','independent']as$owner){resetFixture();if($owner==='independent'){$content['author_ref']=null;$content['body_html']='<section>unsupported body</section>';}else$native['post_content']='<section>unsupported body</section>';status(B::getRich($uuid),503);check(is_array(B::get($uuid)),'plain legacy unsupported body still works');check($GLOBALS['cachedMeta']===[]&&empty($GLOBALS['scopedFilters']),'parser error cache clean');}
foreach(['sql','oversize','badUTF8','cache']as$case){resetFixture();if($case==='sql')$wpdb->after=static function(){$GLOBALS['wpdb']->last_error='PRIVATE SQL';};if($case==='oversize')$native['post_content']=str_repeat('x',1048577);if($case==='badUTF8')$native['post_content']="\xff";if($case==='cache')$GLOBALS['cacheSetFail']=true;status(B::getRich($uuid),503);}
resetFixture();$metaValues['_weact_cms_imported']='1';$metaValues['_weact_source_published_at']='';check(B::getRich($uuid)['publishedAt']===null,'unknown publication not invented');
resetFixture();$content['author_ref']=null;$content['category_code']='animal_updates';check(B::getRich($uuid)['category']==='animal_updates','existing independent category');
function add_action($hook,$callback){$callback();}function register_rest_route($namespace,$route,$config){$GLOBALS['routes'][$route]=[$namespace,$config];}
class WP_REST_Response {public array $headers=[];function __construct(public array $data){}function header($k,$v){$this->headers[$k]=$v;}}
class Request {function __construct(public string $method='GET',public array $query=[]){}function get_method(){return$this->method;}function get_url_params(){return['uuid'=>$GLOBALS['uuid']];}function get_query_params(){return$this->query;}}
resetFixture();B::register();$route='/public-cms/content-bodies/(?P<uuid>[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})';check(isset($GLOBALS['routes'][$route]),'native rich content route');$config=$GLOBALS['routes'][$route][1];
check($config['methods']==='GET','GET only');status(($config['permission_callback'])(new Request('HEAD')),405);status(($config['callback'])(new Request('HEAD')),405);check($wpdb->reads===0,'HEAD no SQL');
$_SERVER['QUERY_STRING']='x=1';status(($config['callback'])(new Request()),400);check($wpdb->reads===0,'rawquery no SQL');$_SERVER['QUERY_STRING']='';check(($config['permission_callback'])(new Request())===true,'anonymous no cookie/nonce');$response=($config['callback'])(new Request());check($response instanceof WP_REST_Response&&$response->headers===['Cache-Control'=>'private, no-store','X-Content-Type-Options'=>'nosniff'],'private native rich response');
echo "Public content rich body $checks assertions passed\n";
}
