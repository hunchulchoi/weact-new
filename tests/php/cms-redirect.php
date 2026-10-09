<?php
declare(strict_types=1);
// Pure WordPress API stubs: no bootstrap, network, database, or credentials.
class WP_Post {
    public int $ID;public string $post_type='weact_story';public string $post_status='publish';
    public string $post_password='';public string $post_date_gmt='2020-01-01 00:00:00';
    public function __construct(int $id){$this->ID=$id;}
}
$posts=[];$meta=[];$hooks=[];$removed=[];$status=200;$nocache=0;$redirects=[];$cacheEvents=[];$onRead=null;$targetOverride=null;$assertions=0;
function check(bool $ok,string $message):void{global$assertions;++$assertions;if(!$ok)throw new RuntimeException($message);}
function add_action($name,$callback,$priority=10,$accepted=1){global$hooks;$hooks[$name]=[$callback,$priority];}
function remove_action($hook,$callback,$priority=10){global$removed;$removed[]=[$hook,$callback,$priority];}
function get_post($id){global$posts,$onRead;if($onRead){$callback=$onRead;$onRead=null;$callback();}return isset($posts[$id])?clone$posts[$id]:null;}
function get_post_meta($id,$key,$single=false){global$meta;$values=$meta[$id][$key]??[];return$single?($values[0]??''):$values;}
function clean_post_cache($id){global$cacheEvents;$cacheEvents[]=['post',$id];}
function wp_cache_delete($id,$group){global$cacheEvents;$cacheEvents[]=[$group,$id];}
function home_url($path=''){return'https://offline.invalid'.$path;}
function add_query_arg($key,$value,$url){global$targetOverride;return$targetOverride??($url.'?'.http_build_query([$key=>$value]));}
function status_header($value){global$status;$status=$value;}
function nocache_headers(){global$nocache;++$nocache;}
function wp_safe_redirect($location,$status=302){global$redirects;$redirects[]=[$location,$status];if(($GLOBALS['argv'][1]??'')==='--handle-good')echo"REDIRECT $status $location\n";return true;}
require __DIR__.'/../../wp-content/plugins/weact-core/src/Cms.php';
require __DIR__.'/../../wp-content/plugins/weact-core/src/CmsCategory.php';
$source=__DIR__.'/../../wp-content/plugins/weact-core/src/CmsRedirect.php';
check(is_file($source),'CMS legacy redirect implementation missing');require$source;
use Weact\CmsRedirect as R;
final class RedirectDb {
    public string $prefix='synthetic_';public string $last_error='';public array $queries=[];public bool $broken=false;
    public function prepare($sql,...$args){$this->queries[]=[$sql,$args];return$sql;}
    public function get_col($sql){
        global$posts,$meta;
        if($this->broken){$this->last_error='Synthetic private driver detail';return null;}
        $urls=array_values(array_filter(end($this->queries)[1],static fn($v)=>is_string($v)&&str_starts_with($v,'https://weactkorea.org/')));
        $ids=[];foreach($posts as$id=>$post){
            if($post->post_type!=='weact_story')continue;
            $immutable=array_values(array_filter($meta[$id]['_weact_cms_import_source_url']??[],static fn($v)=>$v!==''));
            $values=$immutable?:($meta[$id]['_weact_source_url']??[]);
            if(array_intersect($urls,$values))$ids[]=(string)$id;
        }
        return array_slice(array_unique($ids),0,2);
    }
}
$wpdb=new RedirectDb();
function sourceUrl($path,$board,$idx=42){return'https://weactkorea.org'.$path.'?com_board_basic=read_form&com_board_idx='.$idx.'&com_board_id='.$board;}
function fixture($path='/base/board/act_read.php',$board=16):void{
    global$posts,$meta,$wpdb,$status,$redirects,$cacheEvents,$onRead,$targetOverride;
    $posts=[1=>new WP_Post(1)];$meta=[1=>['_weact_public_id'=>['11111111-1111-4111-8111-111111111111'],
      '_weact_cms_import_source_url'=>[sourceUrl($path,$board)],'_weact_source_url'=>[sourceUrl($path,$board)]]];
    $wpdb=new RedirectDb();$status=200;$redirects=[];$cacheEvents=[];$onRead=null;$targetOverride=null;$_GET=[];
}
$expected='https://offline.invalid/?content=11111111-1111-4111-8111-111111111111';
if(($argv[1]??'')==='--handle-good'){
    fixture();$_SERVER=['REQUEST_METHOD'=>'GET','REQUEST_URI'=>'/base/board/act_read.php?com_board_idx=42&com_board_id=16','QUERY_STRING'=>'com_board_idx=42&com_board_id=16'];
    R::handle();echo'HANDLER DID NOT EXIT';exit(2);
}
R::register();check(isset($hooks['template_redirect'])&&is_callable($hooks['template_redirect'][0]),'Native redirect hook missing');
$paths=['/base/board/act_read.php'=>16,'/base/board/thehome_read.php'=>18,'/base/board/press_read.php'=>19,'/base/board/news_read.php'=>7,'/default/board/donateHistory_read.php'=>8];
foreach($paths as$path=>$board){
 fixture($path,$board);$parts=['com_board_basic=read_form','com_board_idx=42','com_board_id='.$board];
 foreach([[0,1,2],[0,2,1],[1,0,2],[1,2,0],[2,0,1],[2,1,0]]as$order){
  $query=implode('&',array_map(static fn($n)=>$parts[$n],$order));check(R::target($path,$query)===$expected,'Full query permutation changed native UUID');
 }
 foreach(['com_board_id='.$board.'&com_board_idx=42','com_board_idx=42&com_board_id='.$board]as$query)check(R::target($path,$query)===$expected,'Two-argument legacy query unsupported');
 check(in_array(['post',1],$cacheEvents,true)&&in_array(['post_meta',1],$cacheEvents,true),'Fresh post and metadata fence missing');
 foreach($wpdb->queries as[$sql,$args]){
  check(str_contains($sql,"p.post_type='weact_story'")&&str_contains($sql,'LIMIT 2'),'Lookup must bound IDs within story type');
  check(!str_contains($sql,'post_status'),'Lookup must detect duplicate identities across every post status');
  check(str_contains($sql,'BINARY')&&str_contains($sql,'OCTET_LENGTH')&&str_contains($sql,'NOT EXISTS'),'Immutable exact source and absent-only fallback fences missing');
 }
}
fixture();$path='/base/board/act_read.php';$query='com_board_idx=42&com_board_id=16';
foreach(['com_board_idx=0&com_board_id=16','com_board_idx=042&com_board_id=16','com_board_idx=-1&com_board_id=16',
 'com_board_idx=+42&com_board_id=16','com_board_idx=4.2&com_board_id=16','com_board_idx=999999999999999999999&com_board_id=16',
 'com_board_idx=42&com_board_idx=43&com_board_id=16','com_board_idx[]=42&com_board_id=16','com_board_idx=42&com_board_id=18',
 'com_board_idx=42&com_board_id=16&tracking=x','com_board_idx=42&com_board_id=16&com_board_basic=list',
 'com_board_idx=42&com_board_id=16&com_board_basic=read_form&com_board_basic=read_form',
 'com_board_idx=%34%32&com_board_id=16','com_board_idx=42&com_board_id=16&','com_board_idx=42;com_board_id=16',
 'com_board_idx=42&com_board_id=16%00','com_board_idx=42&com_board_id=16#x','']as$bad){
 $before=count($wpdb->queries);check(R::target($path,$bad)===null,'Ambiguous or invalid request accepted');check(count($wpdb->queries)===$before,'Invalid request queried native records');
}
foreach(['/base/board/unknown_read.php','/base/board/ACT_read.php','/base/board/act_read.php/','/base/board/%61ct_read.php']as$bad)check(R::target($bad,$query)===null,'Unknown legacy path accepted');
foreach(['draft','pending','private','future','trash','auto-draft']as$state){fixture();$posts[1]->post_status=$state;check(R::target($path,$query)===null,'Nonpublic native post redirected');}
fixture();$posts[1]->post_password='synthetic';check(R::target($path,$query)===null,'Password-protected post redirected');
fixture();$posts[1]->post_date_gmt='2999-01-01 00:00:00';check(R::target($path,$query)===null,'Future-dated publish redirected');
fixture();$posts[1]->post_type='weact_page';check(R::target($path,$query)===null,'Other native type leaked into legacy story lookup');
fixture();$meta[1]['_weact_public_id']=['https://outside.invalid/'];check(R::target($path,$query)===null,'Invalid immutable UUID redirected');
fixture();$meta[1]['_weact_source_url']=[sourceUrl($path,16,43)];check(R::target($path,$query)===$expected,'Editable source override broke immutable identity');
fixture();$meta[1]['_weact_cms_import_source_url']=['https://weactkorea.org'.$path.'?com_board_id=16&com_board_idx=42&com_board_basic=read_form'];check(R::target($path,$query)===$expected,'Stored historic query order lost composite identity');
fixture();$meta[1]['_weact_cms_import_source_url'][]=sourceUrl($path,16,43);check(R::target($path,$query)===null,'Ambiguous immutable metadata values redirected');
fixture();unset($meta[1]['_weact_cms_import_source_url']);check(R::target($path,$query)===$expected,'Initial legacy record without immutable meta unsupported');
fixture();$meta[1]['_weact_cms_import_source_url']=[''];check(R::target($path,$query)===$expected,'Empty immutable legacy fallback unsupported');
foreach([' ',sourceUrl($path,16,43),'invalid','0']as$authority){fixture();$meta[1]['_weact_cms_import_source_url']=[$authority];check(R::target($path,$query)===null,'Nonempty immutable identity allowed editable fallback');}
foreach(['publish','draft','trash','auto-draft']as$state){fixture();$posts[2]=new WP_Post(2);$posts[2]->post_status=$state;$meta[2]=$meta[1];check(R::target($path,$query)===null,'Duplicate identity across native statuses redirected');}
fixture();$posts[2]=new WP_Post(2);$meta[2]=$meta[1];$meta[2]['_weact_cms_import_source_url']=[sourceUrl('/base/board/thehome_read.php',18)];check(R::target($path,$query)===$expected,'Same idx on different board treated as duplicate');
fixture();$onRead=static function()use(&$meta,$path){$meta[1]['_weact_cms_import_source_url']=[sourceUrl($path,16,43)];};check(R::target($path,$query)===null,'Source drift after candidate read redirected');
fixture();$onRead=static function()use(&$posts){$posts[1]->post_status='draft';};check(R::target($path,$query)===null,'Hidden change after candidate read redirected');
fixture();$onRead=static function()use(&$posts,&$meta){$posts[2]=new WP_Post(2);$posts[2]->post_status='trash';$meta[2]=$meta[1];};check(R::target($path,$query)===null,'Duplicate inserted after candidate read redirected');
foreach(['https://outside.invalid/?content=x','//outside.invalid/?content=x','http://offline.invalid/?content=x',
 'https://offline.invalid:8443/?content=x','https://user@offline.invalid/?content=x','https://offline.invalid/?content=x#fragment',
 "https://offline.invalid/?content=x\r\nLocation: https://outside.invalid/"]as$badTarget){fixture();$targetOverride=$badTarget;check(R::target($path,$query)===null,'Unsafe target escaped the home origin');}
fixture();$wpdb->broken=true;check(R::target($path,$query)===null,'Query failure did not fail closed');
fixture();$wpdb->prefix='unsafe;';check(R::target($path,$query)===null,'Unsafe query table prefix accepted');
fixture();$_SERVER=['REQUEST_METHOD'=>'GET','REQUEST_URI'=>$path.'?'.$query,'QUERY_STRING'=>$query];unset($meta[1]['_weact_public_id']);R::handle();
check($status===404&&($_GET['view']??null)==='missing'&&$nocache>0&&$redirects===[],'Legacy missing target must set uncached404 without Location');
fixture();$_SERVER=['REQUEST_METHOD'=>'POST','REQUEST_URI'=>$path.'?'.$query,'QUERY_STRING'=>$query];R::handle();check($status===404&&$redirects===[],'Unsafe method redirected');
fixture();$_GET=['content'=>'11111111-1111-4111-8111-111111111111','animal'=>'synthetic','cms_page'=>'1','weact_preview'=>'1'];
$_SERVER=['REQUEST_METHOD'=>'GET','REQUEST_URI'=>$path.'?com_board_idx=0&com_board_id=16','QUERY_STRING'=>'com_board_idx=0&com_board_id=16'];R::handle();
check($_GET===['view'=>'missing'],'Failed legacy request retained theme routing overrides');
check(in_array(['template_redirect','redirect_canonical',10],$removed,true),'404 canonical guess may redirect failed legacy identity');
check(in_array(['template_redirect','wp_old_slug_redirect',10],$removed,true),'404 old slug guess may redirect failed legacy identity');
check(isset($hooks['parse_request'])&&$hooks['parse_request'][1]<10,'Legacy query fence must precede WordPress REST dispatch');
fixture();$_GET=['rest_route'=>'/wp/v2/weact-stories'];$_SERVER=['REQUEST_METHOD'=>'GET','REQUEST_URI'=>$path.'?rest_route=/wp/v2/weact-stories','QUERY_STRING'=>'rest_route=/wp/v2/weact-stories'];
$wp=(object)['query_vars'=>['rest_route'=>'/wp/v2/weact-stories']];call_user_func($hooks['parse_request'][0],$wp);
check(!isset($wp->query_vars['rest_route'])&&$status===404&&$_GET===['view'=>'missing'],'Early REST dispatch bypassed invalid legacy query fence');
fixture();$_GET=['com_board_idx'=>'42','com_board_id'=>'16'];$_SERVER=['REQUEST_METHOD'=>'GET','REQUEST_URI'=>$path.'?'.$query,'QUERY_STRING'=>$query];
$wp=(object)['query_vars'=>['synthetic'=>'unchanged']];call_user_func($hooks['parse_request'][0],$wp);check($status===200&&$wp->query_vars===['synthetic'=>'unchanged']&&$wpdb->queries===[],'Early guard altered valid request or performed duplicate lookup');
fixture();$_SERVER=['REQUEST_METHOD'=>'GET','REQUEST_URI'=>'/not-a-legacy-path','QUERY_STRING'=>''];R::handle();check($status===200&&$redirects===[]&&$_GET===[],'Unrelated request was intercepted');
echo'CMS redirect assertions passed: '.$assertions."\n";
