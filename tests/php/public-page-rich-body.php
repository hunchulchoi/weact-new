<?php
declare(strict_types=1);
namespace {
class WP_Error {function __construct(public string $code,public string $message,public array $data=[]){}function get_error_data(){return$this->data;}}
#[\AllowDynamicProperties] class WP_Post {function __construct(object $row){foreach(get_object_vars($row)as$key=>$value)$this->$key=$value;}}
class WP_REST_Response {public array $headers=[];function __construct(public array $data){}function header($key,$value){$this->headers[$key]=$value;}}
define('ARRAY_A','ARRAY_A');
$checks=0;function check($ok,$label){$GLOBALS['checks']++;if(!$ok)throw new \RuntimeException($label);}
function status($value,$code){check($value instanceof WP_Error&&$value->data['status']===$code,'fixed rich receipt error '.$code);if($value instanceof WP_Error)check(!preg_match('/PRIVATE|SQL|https|secret/',$value->message),'no private error payload');}
function rejected(string $html){try{Weact\PublicRichBodyParser::parse($html);throw new \LogicException('Parser accepted invalid body');}catch(\RuntimeException $error){check($error->getMessage()==='Public rich body unavailable','fixed parser failure');}}
function get_post($id){throw new \RuntimeException('Unbounded owner loader');}function get_posts($args){throw new \RuntimeException('Unbounded owner query');}
function get_post_meta($id,$key,$single=true){if($GLOBALS['metaHook'])($GLOBALS['metaHook'])($id,$key);$filter=$GLOBALS['filters']['get_post_metadata']??null;if($filter){$value=$filter(null,$id,$key,$single);if($value!==null)return$single&&is_array($value)?$value[0]:$value;}throw new \RuntimeException('Unbounded meta loader');}
function maybe_unserialize($value){return$value;}function add_filter($name,$callback,...$args){$GLOBALS['filters'][$name]=$callback;}function remove_filter($name,$callback,...$args){unset($GLOBALS['filters'][$name]);}
function add_action($hook,$callback){$callback();}function register_rest_route($namespace,$route,$config){$GLOBALS['routes'][$route]=[$namespace,$config];}
function wp_cache_set(...$args){throw new \RuntimeException('No snapshot cache writes');}
$parser=__DIR__.'/../../wp-content/plugins/weact-core/src/PublicRichBodyParser.php';check(is_file($parser),'Public rich parser module missing');require$parser;
require __DIR__.'/../../wp-content/plugins/weact-core/src/Cms.php';require __DIR__.'/../../wp-content/plugins/weact-core/src/CmsBridge.php';require __DIR__.'/../../wp-content/plugins/weact-core/src/PublicPageBridge.php';
use Weact\PublicRichBodyParser as P;use Weact\PublicPageBridge as B;
function canonicalTable($rows=1,$cols=2){$html='<table data-weact-table="1"><tbody>';for($y=0;$y<$rows;$y++){$html.='<tr>';for($x=0;$x<$cols;$x++)$html.='<'.($y===0?'th':'td').' colspan="1" rowspan="1"><p>셀 '.$y.'-'.$x.'</p></'.($y===0?'th':'td').'>';$html.='</tr>';}return$html.'</tbody></table>';}
function image(){return'<figure class="wp-block-image"><img src="https://PRIVATE.invalid/object" alt="원문 ALT" class="wp-image-1" /><figcaption>원문 사진 설명</figcaption></figure>';}
$samples=[
 '<p>  한국어 &amp; &lt;literal&gt; &#128054; &nbsp; 탭'."\t".'줄'."\n".'다음<br>뒤</p>',
 '<h2 style="text-align: center">소개</h2><h3>소제목</h3><p><strong>굵게</strong><em>기울임</em><u>밑줄</u><s>취소</s><code>코드</code></p>',
 '<ul><li><p>첫째</p><ol start="3"><li><p>중첩</p></li></ol></li></ul><blockquote><p>인용</p></blockquote><hr>',
 '<!-- wp:heading {"level":2} --><h2 class="wp-block-heading">원문 제목</h2><!-- /wp:heading --><!-- wp:list --><ul class="wp-block-list"><li>목록 <strong>강조</strong></li></ul><!-- /wp:list -->',
 canonicalTable(),
 '<table data-weact-table="1"><tbody><tr><th colspan="2" rowspan="2"><p>병합</p></th></tr><tr></tr></tbody></table>',
 '<!-- wp:table {"weactNextCms":1} -->'."\n".'<figure class="wp-block-table">'.str_replace(' data-weact-table="1"','',canonicalTable()).'</figure>'."\n".'<!-- /wp:table -->',
 '<p>앞</p>'.image().'<figure class="wp-block-gallery has-nested-images">'.image().image().'</figure><p>뒤</p>',
 '<p><a href="https://PRIVATE.invalid/"><strong>링크 문구</strong></a></p><script>PRIVATE_SCRIPT</script><style>PRIVATE_STYLE</style><p>보존</p>',
 '',
 '<p>페이지 원문</p><figure class="wp-block-gallery has-nested-images columns-default is-cropped"><figure class="wp-block-image size-full"><img src="https://PRIVATE.invalid/one" class="wp-image-1" alt="원문" /></figure></figure>',
 '<!-- wp:gallery {"linkTo":"none"} --><figure class="wp-block-gallery has-nested-images columns-default is-cropped">'.image().'<p>유실 없이 보존</p><p><strong>마지막 문단</strong></p>',
];
// CP188: exact original canonical ordinary href, never a normalized/fabricated URL.
$linkSamples=[];
foreach(['https://weact.org/','http://weact.org/','https://weact.org/path?x=1&y=2','https://www.youtube.com/watch?v=abcdefghijk']as$url){
 $html='<p>앞<a href="'.htmlspecialchars($url,ENT_QUOTES|ENT_HTML5,'UTF-8').'" target="_blank" rel="noopener" title="원문"><strong>링크</strong></a>뒤</p>';
 $linkSamples[]=$html;$value=P::parse($html);$linked=$value['document']['content'][0]['content'][1];
 check($linked===['type'=>'text','text'=>'링크','marks'=>[['type'=>'link','attrs'=>['href'=>$url]],['type'=>'bold']]],'CP188 exact safe original href + nested text mark');
 check($value['omittedLinks']===0&&$value['omittedMedia']===0,'CP188 approved ordinary link preserved');
 check(!str_contains(json_encode($value),'target')&&!str_contains(json_encode($value),'noopener'),'CP188 raw target/rel/title not wire authority');
}
foreach(['//weact.org/','/relative','#part','javascript:alert(1)','data:text/html,x','https://user:secret@weact.org/','https://weact.org:443/','https://127.0.0.1/','https://private.invalid/','https://WEACT.org/','https://weact.org','https://weact.org/../x','https://weact.org/%2e/x','https://weact.org/%0a','https://weact.org/%5C','https://weact.org/%7f','https://weact.org/%zz','https://weact.org/\\x',"https://weact.org/\t",'https://weact.org/#part','https://youtu.be/abcdefghijk']as$url){
 $value=P::parse('<p><a href="'.htmlspecialchars($url,ENT_QUOTES|ENT_HTML5,'UTF-8').'">보존</a></p>');
 check($value['omittedLinks']===1&&$value['document']['content'][0]['content']===[['type'=>'text','text'=>'보존']],'CP188 rejected href omits authority but preserves real text');
}
foreach(['<p><a href="https://weact.org/" onclick="bad">text</a></p>','<p><a href="https://weact.org/"><a href="https://weact.org/">nested</a></a></p>','<p><a href="https://weact.org/"><code>code</code></a></p>','<p><code><a href="https://weact.org/">code</a></code></p>',str_replace('<p>셀 0-0</p>','<p><a href="https://weact.org/">table</a></p>',canonicalTable())]as$html)rejected($html);
$value=P::parse('<p><a href="https://weact.org/">첫째<br>둘째</a></p>');
check($value['document']['content'][0]['content'][1]===['type'=>'hardBreak'],'CP188 existing linked break remains inert');
check($value['document']['content'][0]['content'][2]['marks']===[['type'=>'link','attrs'=>['href'=>'https://weact.org/']]],'CP188 href retained after break');
$maxHref='https://weact.org/'.str_repeat('x',2048-strlen('https://weact.org/'));
$value=P::parse('<p><a href="'.$maxHref.'">최대</a></p>');check($value['document']['content'][0]['content'][0]['marks'][0]['attrs']['href']===$maxHref&&$value['omittedLinks']===0,'CP188 editor URL maximum2048bytes preserved');
$value=P::parse('<p><a href="'.$maxHref.'x">초과 글자</a></p>');check($value['omittedLinks']===1&&!isset($value['document']['content'][0]['content'][0]['marks']),'CP188 over2048URL omits navigation only');
$urlFixtures=json_decode(file_get_contents(__DIR__.'/../../apps/cms/tests/fixtures/public-rich-link-urls.json'),true,512,JSON_THROW_ON_ERROR);
foreach($urlFixtures['approved']as$url){$html='<p><a href="'.htmlspecialchars($url,ENT_QUOTES|ENT_HTML5,'UTF-8').'">공통 링크</a></p>';$value=P::parse($html);check($value['omittedLinks']===0&&$value['document']['content'][0]['content'][0]['marks']===[['type'=>'link','attrs'=>['href'=>$url]]],'CP188 shared approved original URL');$linkSamples[]=$html;}
foreach($urlFixtures['rejected']as$url){$value=P::parse('<p><a href="'.htmlspecialchars($url,ENT_QUOTES|ENT_HTML5,'UTF-8').'">공통 문구</a></p>');check($value['omittedLinks']===1&&$value['document']['content'][0]['content']===[['type'=>'text','text'=>'공통 문구']],'CP188 shared rejected URL preserves child text');}
if(($argv[1]??'')==='--parity'){echo json_encode(array_map([P::class,'parse'],[...$samples,...$linkSamples]),JSON_THROW_ON_ERROR);exit;}
foreach($samples as$html){$result=P::parse($html);check(array_keys($result)===['document','omittedMedia','omittedLinks'],'exact safe parser shape');check(($result['document']['type']??null)==='doc','real structured doc');check(!preg_match('/PRIVATE|href|src|attachment|innerHTML/',json_encode($result)),'raw media/URL/HTML never emitted');}
$value=P::parse($samples[7]);check($value['omittedMedia']===3&&count($value['document']['content'])===2,'photo/gallery hidden prose preserved');
$value=P::parse($samples[8]);check($value['omittedLinks']===1&&count($value['document']['content'])===2,'link text preserved active nodes hidden');check($value['document']['content'][0]['content'][0]['text']==='링크 문구','actual anchor text remains');
$value=P::parse($samples[5]);check($value['document']['content'][0]['content'][0]['content'][0]['attrs']['rowspan']===2,'merged header rowspan preserved');check($value['document']['content'][0]['content'][1]['content']===[],'fully covered empty row preserved');
check(count(P::parse(canonicalTable(50,20))['document']['content'][0]['content'])===50,'max canonical table accepted');
check(P::parse($samples[10])['omittedMedia']===1,'actual legacy one-photo gallery class shape hidden without gallery JSON grant');
$legacy=P::parse($samples[11]);check($legacy['omittedMedia']===1&&$legacy['omittedLinks']===0,'CP179 exact legacy unclosed gallery only omits photo');check(count($legacy['document']['content'])===2,'CP179 trailing real paragraphs not lost');check($legacy['document']['content'][0]['content'][0]['text']==='유실 없이 보존'&&$legacy['document']['content'][1]['content'][0]['text']==='마지막 문단','CP179 real paragraph text retained');
$legacyOpen='<!-- wp:gallery {"linkTo":"none"} --><figure class="wp-block-gallery has-nested-images columns-default is-cropped">';
foreach([
 str_replace('linkTo":"none','linkTo":"media',$samples[11]),
 str_replace(' columns-default',' unknown-class',$samples[11]),
 str_replace('class="wp-block-image"','class="unknown-photo"',$samples[11]),
 $legacyOpen.str_replace('</figure>','',image()).'<p>tail</p>',
 $legacyOpen.image().'<p>unclosed',
 $legacyOpen.image().'<p><a href="x" href="y">bad</a></p>',
 $legacyOpen.image().'<section>unknown</section><p>tail</p>',
 $legacyOpen.image().'<p>tail</p><figure class="wp-block-gallery has-nested-images">'.image().'</figure>',
 $legacyOpen.'<p>no photo</p>',
 $legacyOpen.str_repeat(image(),21).'<p>tail</p>',
 $legacyOpen.'<img src="PRIVATE" /><p>tail</p>',
]as$html)rejected($html);
check(P::parse($legacyOpen.image().'</figure><p>already balanced</p>')['omittedMedia']===1,'balanced legacy gallery without end comment unchanged');

foreach(['<p>one<p>two</p>','<p><div>unknown</div></p>','<p title="PRIVATE">loss</p>','<h1>unsupported</h1>','<iframe src="https://PRIVATE/"></iframe>','<div>lost container</div>','<svg><text>lost</text></svg>','<!DOCTYPE html><p>x</p>','<!DOCTYPE x [<!ENTITY x SYSTEM "file:///PRIVATE">]><p>&x;</p>','<?xml version="1.0"?><p>x</p>','<p>&copy;</p>','<p>&amp</p>','<p>raw & text</p>','<p>&#0;</p>','<p><strong><strong>x</strong></strong></p>','<p><code><strong>x</strong></code></p>','<ul><p>bad child</p></ul>','<ol start="1.0"><li>x</li></ol>','<p><a href="x" href="y">duplicate</a></p>','<script>unclosed','<p>unclosed','<p onclick="PRIVATE">x</p>']as$html)rejected($html);
foreach([canonicalTable(51,1),canonicalTable(1,21),str_replace('data-weact-table="1"','data-weact-table="0"',canonicalTable()),str_replace('colspan="1"','colspan="21"',canonicalTable()),'<table><tbody><tr><td><p>unmarked</p></td></tr></tbody></table>','<table data-weact-table="1"><tbody><tr><td colspan="1" rowspan="1"><p>a</p></td><td colspan="1" rowspan="1"><p>b</p></td></tr><tr><td colspan="1" rowspan="1"><p>c</p></td></tr></tbody></table>','<table data-weact-table="1"><tbody><tr><td colspan="1" rowspan="2"><p>a</p></td><td colspan="1" rowspan="1"><p>b</p></td></tr><tr><td colspan="2" rowspan="1"><p>overlap</p></td></tr></tbody></table>','<blockquote>'.canonicalTable().'</blockquote>',str_replace('<p>셀 0-0</p>','<p style="text-align: center">bad</p>',canonicalTable()),str_replace('<p>셀 0-0</p>','<p><a href="PRIVATE">bad</a></p>',canonicalTable())]as$html)rejected($html);
foreach(["\xff",'<p>'."\0".'</p>',str_repeat('x',1048577),str_repeat('<blockquote>',33).'<p>x</p>'.str_repeat('</blockquote>',33)]as$html)rejected($html);
check(libxml_use_internal_errors()===false,'libxml error state restored after failure');
function row(){return['ID'=>'12','post_type'=>'weact_page','post_name'=>'about','post_title'=>'위액트 소개','post_excerpt'=>'<p>요약 &amp; 안내</p>','post_content'=>'<h2>원문</h2><p>본문</p>','post_status'=>'publish','post_password'=>'','post_author'=>'7','post_date'=>'2026-01-01 09:00:00','post_date_gmt'=>'2026-01-01 00:00:00','post_modified_gmt'=>'2026-01-02 00:00:00','text_oversized'=>'0'];}
class DB {public $prefix='weactnew_',$last_error='',$reads=0,$after=null,$queries=[];function prepare($sql,...$args){return$sql;}function get_results($sql,$mode){$this->reads++;$this->queries[]=$sql;if($this->after)($this->after)($sql,$this->reads);if(str_contains($sql,'meta_id'))return$GLOBALS['metadata'];return$GLOBALS['owners'];}function query($sql){throw new \RuntimeException('No DML');}function insert(...$args){throw new \RuntimeException('No inserts');}function update(...$args){throw new \RuntimeException('No updates');}}
function resetFixture(){global$wpdb;$wpdb=new DB;$GLOBALS['owners']=[row()];$GLOBALS['metadata']=[];$GLOBALS['metaHook']=null;$GLOBALS['filters']=[];$GLOBALS['routes']=[];$GLOBALS['wp_meta_keys']=['post'=>['weact_page'=>[]]];}
resetFixture();$plain=B::get('about');$plainSql=$wpdb->queries;resetFixture();$rich=B::getRich('about');check(is_array($rich),'anonymous rich page receipt');check(array_keys($rich)===['page','version','title','summary','document','omittedMedia','omittedLinks','publishedAt','modifiedAt','publication'],'exact10 rich receipt');foreach(['page','version','title','summary','publishedAt','modifiedAt','publication']as$key)check($rich[$key]===$plain[$key],'legacy canonical field unchanged '.$key);check($wpdb->queries===$plainSql&&$wpdb->reads===4,'same bounded SELECTs no extra reads');check($rich['document']['content'][0]['type']==='heading','actual HTML becomes structured nodes');check($GLOBALS['filters']===[],'scoped filter cleaned');
resetFixture();$GLOBALS['owners'][0]['post_content']='<p><a href="https://weact.org/path?x=1&amp;y=2">원문 주소</a></p>';$plain=B::get('about');$rich=B::getRich('about');
check($rich['version']===$plain['version']&&count($rich)===10,'CP188 link display never changes original receipt version/schema');
check($rich['document']['content'][0]['content'][0]['marks']===[['type'=>'link','attrs'=>['href'=>'https://weact.org/path?x=1&y=2']]],'CP188 native public receipt carries only approved original link');
resetFixture();$GLOBALS['owners'][0]['post_content']='<p><a href="https://weact.org/">원문</a></p>';$wpdb->after=static function($sql,$reads){if($reads===3)$GLOBALS['owners'][0]['post_content']='<p><a href="https://weact.org/changed">원문</a></p>';};status(B::getRich('about'),409);check($GLOBALS['filters']===[],'CP188 changed original href rejected before emit and filters restored');
foreach(['about','volunteer','donate','stories']as$slug){resetFixture();$GLOBALS['owners'][0]['post_name']=$slug;check(B::getRich($slug)['page']===$slug,'real fixed page slug');}
foreach(['unknown','About','%61bout']as$slug){resetFixture();status(B::getRich($slug),400);check($wpdb->reads===0,'invalid slug zero SQL');}
resetFixture();status(B::getRich('about',['q'=>'PRIVATE']),400);check($wpdb->reads===0,'query zero SQL');resetFixture();status(B::getRich('about',[],'x=1'),400);check($wpdb->reads===0,'rawquery zero SQL');
foreach(['draft','private','future','trash','pending']as$state){resetFixture();$GLOBALS['owners'][0]['post_status']=$state;status(B::getRich('about'),404);}
foreach(['body','owner','meta','private','deleted','title','duplicate']as$case){resetFixture();$wpdb->after=static function($sql,$reads)use($case){if($reads===3){if($case==='body')$GLOBALS['owners'][0]['post_content']='<p>late</p>';if($case==='owner')$GLOBALS['owners'][0]['post_author']='8';if($case==='meta')$GLOBALS['metadata'][]=['meta_id'=>'1','meta_key'=>'change','meta_value'=>'PRIVATE','meta_oversized'=>'0'];if($case==='private')$GLOBALS['owners'][0]['post_status']='private';if($case==='deleted')$GLOBALS['owners']=[];if($case==='title')$GLOBALS['owners'][0]['post_title']='late';if($case==='duplicate')$GLOBALS['owners'][]=array_replace(row(),['ID'=>'13']);}};status(B::getRich('about'),in_array($case,['private','deleted'],true)?404:($case==='duplicate'?503:409));check($GLOBALS['filters']===[],'race filter disposed');}
resetFixture();$GLOBALS['metaHook']=static function($id,$key){if($key==='_weact_next_cms_version')$GLOBALS['owners'][0]['post_status']='private';};status(B::getRich('about'),404);check($GLOBALS['filters']===[],'late native permission revoked');
resetFixture();$GLOBALS['owners'][0]['post_content']='<iframe src="PRIVATE"></iframe>';status(B::getRich('about'),503);check($GLOBALS['filters']===[],'parser failure restores filters');check(is_array(B::get('about')),'legacy unsupported body remains original text behavior');
resetFixture();$wpdb->after=static function(){$GLOBALS['wpdb']->last_error='PRIVATE SQL';};status(B::getRich('about'),503);
resetFixture();$GLOBALS['metadata']=[['meta_id'=>'1','meta_key'=>'_weact_cms_imported','meta_value'=>'1','meta_oversized'=>'0']];check(B::getRich('about')['publishedAt']===null,'unknown original date preserved');
resetFixture();$GLOBALS['owners'][0]['post_content']='<p>before</p>'.image().'<p>after</p>';check(B::getRich('about')['omittedMedia']===1,'photo omission count receipt');
class Request {function __construct(public string $method='GET',public array $query=[]){}function get_method(){return$this->method;}function get_url_params(){return['page'=>'about'];}function get_query_params(){return$this->query;}}
resetFixture();B::register();$routes=$GLOBALS['routes'];$key='/public-cms/page-bodies/(?P<page>about|volunteer|donate|stories)';check(isset($routes[$key]),'new strict anonymous rich route');check(isset($routes['/public-cms/pages/(?P<page>about|volunteer|donate|stories)']),'existing text route preserved');$config=$routes[$key][1];check($config['methods']==='GET','GET only');status(($config['permission_callback'])(new Request('HEAD')),405);status(($config['callback'])(new Request('HEAD')),405);check($wpdb->reads===0,'HEAD zero reads');$_SERVER['QUERY_STRING']='';check(($config['permission_callback'])(new Request())===true,'anonymous no nonce/cookie');$response=($config['callback'])(new Request());check($response instanceof WP_REST_Response&&$response->headers['Cache-Control']==='private, no-store'&&$response->headers['X-Content-Type-Options']==='nosniff','no-store/nosniff rich receipt');
echo"Public page rich body $checks assertions passed\n";
}
