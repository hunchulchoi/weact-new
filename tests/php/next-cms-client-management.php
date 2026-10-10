<?php
declare(strict_types=1);
namespace {
define('ABSPATH','/wp/');define('LOGGED_IN_COOKIE','logged');
class WP_Error {public function __construct(public string $code,public string $message='',public array $data=[]){}public function get_error_code(){return $this->code;}public function get_error_data(){return $this->data;}}
class WP_User {public function __construct(public int $ID,public string $display_name,public array $roles,public array $allcaps=['read'=>true]){}}
class WP_REST_Response {public array $headers=[];public function header($k,$v){$this->headers[$k]=$v;}}
$actor=1;$current=0;$valid=true;$nonce=true;$users=[];$meta=[];$actions=[];$routes=[];$filters=[];$after=null;$queries=0;
function user_can($u,$cap){return ($u->allcaps[$cap]??false)===true;}
function get_userdata($id){return $GLOBALS['users'][$id]??false;}
function get_current_user_id(){return $GLOBALS['current'];}
function wp_set_current_user($id){$GLOBALS['current']=$id;}
function wp_validate_auth_cookie($c,$s){return $GLOBALS['valid'] && $c==='signed'?$GLOBALS['actor']:false;}
function wp_parse_auth_cookie($c,$s){return ['expiration'=>(string)(time()+3600),'token'=>'token'];}
function wp_create_nonce($s){return 'nonce12345';}
function wp_verify_nonce($n,$s){return $GLOBALS['nonce'] && $n==='nonce12345';}
function clean_user_cache($id){}
function wp_cache_delete($id,$g){}
function get_user_meta($id,$key,$single=false){$v=$GLOBALS['meta'][$id][$key]??[];return $single?($v[0]??''):$v;}
function get_users($args){$GLOBALS['queries']++;if(is_callable($GLOBALS['after']))($GLOBALS['after'])();return array_values(array_filter($GLOBALS['users'],fn($u)=>in_array('weact_client',$u->roles,true)));}
function add_action($k,$fn){$GLOBALS['actions'][$k][]=$fn;}
function add_filter($k,$fn,$p=10,$a=1){$GLOBALS['filters'][$k][]=$fn;}
function register_rest_route($ns,$route,$args){$GLOBALS['routes'][$route]=$args;}
function nocache_headers(){}
function wp_send_json($v,$s=200){throw new RuntimeException('send-json');}
function check($v){if(!$v)throw new RuntimeException('assertion '.(++$GLOBALS['count']));$GLOBALS['count']++;}
function status($v,$s){check($v instanceof WP_Error && ($v->data['status']??null)===$s);}
require __DIR__.'/../../wp-content/plugins/weact-core/src/CmsCategory.php';
require __DIR__.'/../../wp-content/plugins/weact-core/src/CmsLogout.php';
require __DIR__.'/../../wp-content/plugins/weact-core/src/ClientManagementBridge.php';
use Weact\ClientManagementBridge as B;
$count=0;
function seed(){
 $GLOBALS['wpdb']=(object)['last_error'=>''];$GLOBALS['actor']=1;$GLOBALS['current']=0;$GLOBALS['valid']=true;$GLOBALS['nonce']=true;$GLOBALS['after']=null;$GLOBALS['queries']=0;
 $GLOBALS['users']=[1=>new WP_User(1,'개발자',['administrator'],['read'=>true,'manage_options'=>true,'weact_manage_client_policies'=>true]),2=>new WP_User(2,'담당자',['weact_client']),3=>new WP_User(3,'다른 담당자',['weact_client'])];
 $GLOBALS['meta']=[2=>['_weact_client_permissions'=>[['version'=>1,'resources'=>['stories.rescue'=>['view'=>false,'edit'=>true,'create'=>false]],'accounts'=>['create'=>true,'delete'=>true]]]]];
 $_COOKIE[LOGGED_IN_COOKIE]='signed';putenv('WEACT_NEXT_CMS_BRIDGE_ENABLED=1');
}
seed();$p=B::snapshot('permissions');check(is_array($p));check(count($p['resources'])===12 && count($p['clients'])===2);check($p['canEdit']===false && preg_match('/^sha256:[a-f0-9]{64}$/D',$p['version'])===1);
$res=array_column($p['clients'][0]['resources'],null,'id');check($res['about']['operations']['create']==='na');check($res['stories.rescue']['operations']===['view'=>'deny','create'=>'deny','edit'=>'allow','delete'=>'unset']);check($p['clients'][0]['accounts']===['create'=>true,'delete'=>true]);check(!str_contains(json_encode($p),'administrator'));
seed();check(B::snapshot('accounts')['delegation']===['create'=>true,'delete'=>true]);$actor=2;$p=B::snapshot('accounts');check(is_array($p) && $p['delegation']===['create'=>true,'delete'=>true]);check($p['clients'][0]['protectedReasons']===['self','last_account_manager']);check($p['clients'][1]['protectedReasons']===[]);check(!isset($p['clients'][0]['resources'],$p['clients'][0]['login'],$p['clients'][0]['email']));
seed();$users[1]->allcaps['weact_manage_client_policies']=false;status(B::snapshot('permissions'),403);$users[1]->allcaps['weact_manage_client_policies']='1';status(B::snapshot('permissions'),403);
seed();$users[1]->roles=['administrator','weact_client'];status(B::snapshot('permissions'),403);
foreach(['cookie','expired','disabled','read','nonce']as$case){seed();if($case==='cookie')$valid=false;elseif($case==='expired')$_COOKIE[LOGGED_IN_COOKIE]='invalid';elseif($case==='disabled')$meta[1]['_weact_client_disabled']=['1'];elseif($case==='read')$users[1]->allcaps['read']=false;else$nonce=false;$request=new class {public function get_header($k){return 'nonce12345';}public function get_query_params(){return ['mode'=>'permissions'];}};status(B::permission($request),$case==='read'?403:401);}
foreach(['create','delete']as$op){seed();$actor=2;$meta[2]['_weact_client_permissions'][0]['accounts']=['create'=>$op==='create','delete'=>$op==='delete'];$p=B::snapshot('accounts');check($p['delegation'][$op]===true);}
seed();$actor=3;status(B::snapshot('accounts'),403);seed();status(B::snapshot('permissions',['userId'=>2]),400);status(B::snapshot('other'),400);
foreach(['policy-duplicate','disabled-duplicate','bad-flag','bad-version','bad-label','overflow','query-error','sql-error']as$case){seed();if($case==='policy-duplicate')$meta[2]['_weact_client_permissions'][]=$meta[2]['_weact_client_permissions'][0];elseif($case==='disabled-duplicate')$meta[2]['_weact_client_disabled']=['','1'];elseif($case==='bad-flag')$meta[2]['_weact_client_permissions'][0]['resources']['about']=['view'=>'true'];elseif($case==='bad-version')$meta[2]['_weact_client_permissions'][0]['version']=2;elseif($case==='bad-label')$users[2]->display_name="bad\0label";elseif($case==='overflow'){for($i=4;$i<=1003;$i++)$users[$i]=new WP_User($i,'client',['weact_client']);}elseif($case==='sql-error')$after=function(){$GLOBALS['wpdb']->last_error='PRIVATE SQL';};else$after=fn()=>throw new RuntimeException('PRIVATE SQL');status(B::snapshot('permissions'),503);}
foreach(['actor-grant','actor-disabled','token','target-policy','target-role','target-disabled','cohort']as$case){seed();$fired=false;$after=function()use($case,&$fired){if($GLOBALS['queries']===2 && !$fired){$fired=true;if($case==='actor-grant')$GLOBALS['users'][1]->allcaps['weact_manage_client_policies']=false;elseif($case==='actor-disabled')$GLOBALS['meta'][1]['_weact_client_disabled']=['1'];elseif($case==='token')$GLOBALS['valid']=false;elseif($case==='target-policy')$GLOBALS['meta'][2]['_weact_client_permissions'][0]['accounts']['delete']=false;elseif($case==='target-role')$GLOBALS['users'][2]->roles=['administrator','weact_client'];elseif($case==='target-disabled')$GLOBALS['meta'][2]['_weact_client_disabled']=['1'];else unset($GLOBALS['users'][3]);}};$p=B::snapshot('permissions');check($p instanceof WP_Error);check(in_array($p->data['status'],[401,403,503],true));}
seed();$users[3]->roles=['weact_client','administrator'];$p=B::snapshot('permissions');check(count($p['clients'])===1);
seed();putenv('WEACT_NEXT_CMS_BRIDGE_ENABLED=0');B::register();check($actions===[]);putenv('WEACT_NEXT_CMS_BRIDGE_ENABLED=1');B::register();foreach($actions['rest_api_init']as$fn)$fn();check(isset($actions['admin_post_weact_cms_client_management_session'],$routes['/next-cms/client-management']));check($routes['/next-cms/client-management']['methods']==='GET');
$request=new class {public string $method='GET';public array $query=['mode'=>'permissions'];public function get_method(){return $this->method;}public function get_query_params(){return $this->query;}public function get_header($k){return 'nonce12345';}public function get_route(){return '/weact/v1/next-cms/client-management';}};
check(is_array(($routes['/next-cms/client-management']['callback'])($request)));$request->method='HEAD';status(($routes['/next-cms/client-management']['callback'])($request),405);$request->method='GET';$request->query['userId']='2';status(($routes['/next-cms/client-management']['callback'])($request),400);
$response=new WP_REST_Response();foreach($filters['rest_post_dispatch']as$fn)$response=$fn($response,null,$request);check($response->headers===['Cache-Control'=>'private, no-store','Vary'=>'Cookie','X-Content-Type-Options'=>'nosniff']);
echo "Client management bridge $count assertions passed\n";
}
