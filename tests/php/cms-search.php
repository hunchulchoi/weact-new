<?php
declare(strict_types=1);
class WP_Post{public int $ID,$post_author=1;public string $post_type='weact_story',$post_status='publish',$post_password='',$post_date_gmt='2020-01-01 00:00:00',$post_modified_gmt='2020-01-01 00:00:00',$post_title='구조된 강아지',$post_content='구조된 강아지가 입양되었습니다.',$post_excerpt='구조 소식',$post_name='story';function __construct($id){$this->ID=$id;}}
class WP_Query{public array$query_vars=[],$posts=[];public int$found_posts=0;function parse_query($a){$this->query_vars=$a;}function get($k){return$this->query_vars[$k]??null;}}
$posts=[];$meta=[];$filters=[];$removed=[];$expectedTerms='구조 강아지';$queryCalls=0;$lastQuery=[];$checks=0;
function add_filter($n,$c,$p=10,$a=1){global$filters;$filters[$n][]=$c;}
function remove_filter($n,$c,$p=10){global$filters;$filters[$n]=array_values(array_filter($filters[$n]??[],fn($x)=>$x!==$c));}
function apply_filters($n,$v,...$args){global$filters;foreach($filters[$n]??[]as$f)$v=$f($v,...$args);return$v;}
function get_post($id){global$posts;return$posts[$id]??null;}
function get_post_meta($id,$key,$single=true){global$meta;return$meta[$id][$key]??'';}
function update_post_meta($id,$key,$v){global$meta;$meta[$id][$key]=$v;}
function delete_post_meta($id,$key){global$meta;unset($meta[$id][$key]);}
function clean_post_cache($id){}function wp_cache_delete(...$args){}
function wp_strip_all_tags($s){return strip_tags($s);}function strip_shortcodes($s){return$s;}
function wp_json_encode($s){return json_encode($s);}function wp_next_scheduled(...$args){return false;}function wp_schedule_single_event(...$args){return true;}
if(($argv[1]??'')!=='missing-index'){function relevanssi_do_query($q){
 global$posts,$expectedTerms,$queryCalls,$lastQuery;$queryCalls++;$lastQuery=$q->query_vars;
 check($q->get('post_type')===['weact_page','weact_story'] && $q->get('post_status')==='publish' && $q->get('has_password')===false && $q->get('fields')==='ids','Native public search fences');
 check($q->get('s')===$expectedTerms,'Nori morphology feeds actual Relevanssi query');
 $ids=[];foreach($posts as$id=>$p)if(apply_filters('relevanssi_post_ok',true,$id))$ids[]=$id;
 $q->found_posts=count($ids);$q->posts=array_slice($ids,($q->get('paged')-1)*$q->get('posts_per_page'),$q->get('posts_per_page'));
}}
function wp_clear_scheduled_hook(...$args){}
function relevanssi_remove_doc($id){global$removed;$removed[]=$id;}
class FakeDb{public string$last_error='';} $wpdb=new FakeDb();
function check($ok,$msg){++$GLOBALS['checks'];if(!$ok)throw new RuntimeException($msg);}
require __DIR__.'/../../wp-content/plugins/weact-core/src/CmsCategory.php';
require __DIR__.'/../../wp-content/plugins/weact-core/src/SearchText.php';
require __DIR__.'/../../wp-content/plugins/weact-core/src/Nori.php';
require __DIR__.'/../../wp-content/plugins/weact-core/src/CmsSearch.php';
check(class_exists(\Weact\NativeSearchQueryPlan::class,false),'CmsSearch pure require loads the actual independent query planner');
if(($argv[1]??'')==='missing-index'){
 $calls=0;$search=new \Weact\CmsSearch(new \Weact\Nori('https://search.invalid',function()use(&$calls){$calls++;throw new RuntimeException('PRIVATE analyzer must not run');}));
 foreach([['',1,'results'],['구조',0,'results'],['구조',1,'wrong']]as[$query,$page,$mode]){try{$search->search($query,$page,$mode);throw new RuntimeException('Invalid input accepted');}catch(DomainException $error){}}
 try{$search->search('구조');throw new RuntimeException('Missing index accepted');}catch(RuntimeException $error){check($error->getMessage()==='Search index unavailable','Missing index failure precedes analyzer');}
 check($calls===0,'Absent index never runs Nori');echo "CMS missing index assertions passed: $checks\n";exit;
}
eval('namespace Weact; final class Cms {const TYPES=["weact_page","weact_story"]; public static function isPublicPost($p):bool{return $p instanceof \\WP_Post && in_array($p->post_type,self::TYPES,true) && $p->post_status==="publish" && $p->post_password==="" && $p->post_date_gmt<gmdate("Y-m-d H:i:s");} public static function link($p):string{return "https://site.invalid/?content=11111111-1111-4111-8111-111111111111";} }');
$plannerCalls=0;$search=new \Weact\CmsSearch(new \Weact\Nori('https://search.invalid',function($body)use(&$plannerCalls){
 $stack=debug_backtrace(DEBUG_BACKTRACE_IGNORE_ARGS);check((bool)array_filter($stack,static fn($frame)=>($frame['class']??'')===\Weact\NativeSearchQueryPlan::class&&($frame['function']??'')==='prepare'),'Registered search actually calls independent planner');$plannerCalls++;
 return['tokens'=>[['token'=>'구조'],['token'=>'강아지']]];
}));
foreach(range(1,8)as$id){$posts[$id]=new WP_Post($id);$meta[$id]['_weact_public_id']='11111111-1111-4111-8111-111111111111';$meta[$id]['_weact_search_digest']=\Weact\CmsSearch::digest($posts[$id]);}
$posts[2]->post_status='draft';$posts[3]->post_status='private';$posts[4]->post_password='secret';$posts[5]->post_date_gmt='2999-01-01 00:00:00';$meta[6]['_weact_search_digest']='stale';$posts[7]->post_type='revision';
$r=$search->search('구조된 강아지',1,'suggest');check(count($r['items'])===2 && !$r['has_more'],'Only currently public and current indexed posts');
check($plannerCalls===2&&array_keys($r)===['query','items','page','has_more','terms'],'Actual planner and exact native response contract');
check($r['items'][0]['title_html']==='<mark>구조</mark>된 <mark>강아지</mark>','Fresh plaintext morphological highlight');
check($search->postOk(false,1)===false,'Earlier denial preserved outside search');
foreach(['',str_repeat('가',121),[]]as$bad){try{$search->search($bad);throw new RuntimeException('Invalid query accepted');}catch(DomainException $e){}}
foreach([0,1001]as$page){try{$search->search('구조된 강아지',$page);throw new RuntimeException('Invalid page accepted');}catch(DomainException $e){}}
$endpoint=getenv('WEACT_SEARCH_ENDPOINT');putenv('WEACT_SEARCH_ENDPOINT');
try{
 foreach([['',1,'results','Invalid search query'],['구조',0,'results','Invalid search page'],['구조',1,'wrong','Invalid search page']]as[$query,$page,$mode,$message]){
  try{(new \Weact\CmsSearch())->search($query,$page,$mode);throw new RuntimeException('Invalid input accepted');}catch(DomainException $error){check($error->getMessage()===$message,'Validation error precedes missing analyzer configuration');}
 }
}finally{if($endpoint===false)putenv('WEACT_SEARCH_ENDPOINT');else putenv('WEACT_SEARCH_ENDPOINT='.$endpoint);}
$broken=new \Weact\CmsSearch(new \Weact\Nori('https://search.invalid',fn($body)=>[]));
try{$broken->search('구조');throw new RuntimeException('Analyzer outage accepted');}catch(RuntimeException $e){check($e->getMessage()!=='Analyzer outage accepted','Outage denied');}
$search->enqueue(2,$posts[2],true,null);check(in_array(2,$removed,true) && get_post_meta(2,'_weact_search_digest',true)==='','Private transition removes index marker');
// Native response has no planner-only fields. Requested suggest page survives,
// but its actual query is always the first six public results.
$r=$search->search('  구조된 강아지  ',1000,'suggest');check($r['page']===1000&&$r['query']==='구조된 강아지'&&$r['terms']===['구조','강아지'],'Native page and normalized query preserved');
check($lastQuery['paged']===1&&$lastQuery['posts_per_page']===6&&!isset($r['offset'])&&!isset($r['mode']),'Suggest first-page behavior and exact response');
$r=$search->search('구조된 강아지',2,'results');check($r['items']===[]&&$r['page']===2&&$lastQuery['paged']===2&&$lastQuery['posts_per_page']===24,'Results second-page limit and offset preserved');
$expectedTerms='구조 마지막';$fallback=new \Weact\CmsSearch(new \Weact\Nori('https://search.invalid',fn($body)=>['tokens'=>$body['text']==='마지막'?[]:[['token'=>'구조'],['token'=>'구조']]]));
$r=$fallback->search('구조 마지막');check($r['terms']===['구조','마지막']&&$lastQuery['s']==='구조 마지막','Actual fallback used once after duplicate elimination');
$expectedTerms='test';$fallback=new \Weact\CmsSearch(new \Weact\Nori('https://search.invalid',fn()=>['tokens'=>[]]));$r=$fallback->search('TEST');check($r['terms']===['test'],'Missing morphology keeps eligible lowercase last word');
$before=$queryCalls;$r=$fallback->search('구조!',3,'suggest');check($queryCalls===$before&&$r===['query'=>'구조!','items'=>[],'page'=>3,'has_more'=>false,'terms'=>[]],'Empty terms never execute an unbounded query');
$rows=[];for($i=0;$i<32;$i++)$rows[]=['token'=>'t'.$i];$expectedTerms=implode(' ',array_column($rows,'token'));
$limitSearch=new \Weact\CmsSearch(new \Weact\Nori('https://search.invalid',fn()=>['tokens'=>array_merge($rows,$rows)]));check(count($limitSearch->search('구조!')['terms'])===32,'Thirty-two unique terms allowed despite repeat TF');
$rows[]=['token'=>'overflow'];$limitSearch=new \Weact\CmsSearch(new \Weact\Nori('https://search.invalid',fn()=>['tokens'=>$rows]));$before=$queryCalls;
try{$limitSearch->search('구조!');throw new RuntimeException('Too many terms accepted');}catch(DomainException $error){check($error->getMessage()==='Search query limit'&&$queryCalls===$before,'Term limit rejected before Relevanssi');}
// REST retains its original safe status and Korean message contract.
class WP_Error{function __construct(public string $code,public string $message,public array $data){}}
class WP_REST_Response{public array $headers=[];function __construct(public array $data){}function header($key,$value){$this->headers[$key]=$value;}}
function nocache_headers(){}
class SearchRequest{function __construct(private array $params){}function get_param($key){return$this->params[$key]??null;}}
foreach([['q'=>'구조','page'=>'0'],['q'=>'구조','page'=>'1e0'],['q'=>'구조','mode'=>[]]]as$params){$error=$search->rest(new SearchRequest($params));check($error instanceof WP_Error&&$error->data['status']===400&&$error->message==='검색어와 페이지를 확인해 주세요.','REST malformed parameters unchanged');}
foreach([['q'=>''],['q'=>'구조','page'=>'1001'],['q'=>'구조','mode'=>'wrong']]as$params){$error=$search->rest(new SearchRequest($params));check($error instanceof WP_Error&&$error->data['status']===400&&$error->message==='120자 이내의 검색어를 입력해 주세요.','REST validation errors unchanged');}
$calls=0;$failure=new \Weact\CmsSearch(new \Weact\Nori('https://search.invalid',function()use(&$calls){$calls++;throw new RuntimeException('PRIVATE password https://private.invalid');}));$before=$queryCalls;
$error=$failure->rest(new SearchRequest(['q'=>'구조']));check($error instanceof WP_Error&&$error->data['status']===503&&$error->message==='검색을 잠시 사용할 수 없습니다. 잠시 후 다시 시도해 주세요.'&&$queryCalls===$before,'Analyzer failure preserves safe REST failure without query');
$calls=0;$failure=new \Weact\CmsSearch(new \Weact\Nori('https://search.invalid',function()use(&$calls){if(++$calls===2)throw new RuntimeException('PRIVATE second field');return['tokens'=>[['token'=>'구조']]];}));$before=$queryCalls;
$error=$failure->rest(new SearchRequest(['q'=>'구조 마지막']));check($error instanceof WP_Error&&$error->data['status']===503&&$queryCalls===$before&&$calls===2,'Late fallback analyzer failure cannot run partial query');
$expectedTerms='구조 강아지';$response=$search->rest(new SearchRequest(['q'=>'구조된 강아지']));check($response instanceof WP_REST_Response&&$response->headers===['Cache-Control'=>'private, no-store','X-Content-Type-Options'=>'nosniff']&&$response->data['page']===1,'REST response and private headers unchanged');
echo "CMS search assertions passed: $checks\n";
