<?php
declare(strict_types=1);
namespace {
class WP_Error {
    public function __construct(public string $code,public string $message='',public array $data=[]){}
    public function get_error_code(){return $this->code;}
    public function get_error_data(){return $this->data;}
}
class WP_User {public function __construct(public int $ID,public string $display_name='Owned logout actor'){} }
class WP_REST_Request {
    public function __construct(public string $body='{}',public array $query=[],public string $nonce='abc1234567',public string $method='POST'){}
    public function get_header($key){return strtolower($key)==='x_wp_nonce'||strtolower($key)==='x-wp-nonce'?$this->nonce:'';}
    public function get_query_params(){return $this->query;}
    public function get_json_params(){return json_decode($this->body,true);}
    public function get_body(){return $this->body;}
    public function get_method(){return $this->method;}
}
class FixtureJson extends \RuntimeException {public function __construct(public $data,public int $status=200){parent::__construct('Fixture JSON response');}}
class WP_Session_Tokens {
    public function __construct(private int $actor){}
    public static function get_instance($actor){return new self((int)$actor);}
    public function verify($token){return isset($GLOBALS['tokens'][$this->actor][$token]);}
    public function destroy($token){$GLOBALS['destroyed'][]=[$this->actor,$token];unset($GLOBALS['tokens'][$this->actor][$token]);}
    public function destroy_all(){throw new \RuntimeException('Logout must not destroy other sessions');}
}
define('LOGGED_IN_COOKIE','wordpress_logged_in_'.str_repeat('a',32));
$checks=0;$actions=[];$routes=[];$actor=0;$cookieParts=[];$tokens=[];$users=[];$events=[];$destroyed=[];$logoutMode='ok';$worker=false;$readCap=true;$disabled=false;$view=true;
function check($ok,$label){$GLOBALS['checks']++;if(!$ok)throw new \RuntimeException($label);}
function status($value,$expected,$label){check($value instanceof WP_Error && ($value->data['status']??null)===$expected,$label);}
function get_current_user_id(){return $GLOBALS['actor'];}
function wp_set_current_user($id){$GLOBALS['actor']=(int)$id;return get_userdata($id);}
function get_userdata($id){return $GLOBALS['users'][(int)$id]??false;}
function clean_user_cache($id){$GLOBALS['events'][]=['user',$id];}
function wp_cache_delete($id,$group){$GLOBALS['events'][]=[$group,$id];}
function wp_parse_auth_cookie($cookie='',$scheme=''){
    $value=$cookie?:($_COOKIE[LOGGED_IN_COOKIE]??'');
    return $scheme==='logged_in'?($GLOBALS['cookieParts'][$value]??false):false;
}
function wp_validate_auth_cookie($cookie='',$scheme=''){
    $parts=wp_parse_auth_cookie($cookie,$scheme);
    // Deliberately emulate WP verifier's expired grace. CmsLogout must enforce its own expiry.
    return is_array($parts) && isset($GLOBALS['users'][$parts['actor']]) && WP_Session_Tokens::get_instance($parts['actor'])->verify($parts['token'])?$parts['actor']:false;
}
function wp_get_session_token(){return wp_parse_auth_cookie('', 'logged_in')['token']??'';}
function wp_destroy_current_session(){WP_Session_Tokens::get_instance(get_current_user_id())->destroy(wp_get_session_token());}
function wp_clear_auth_cookie(){$GLOBALS['events'][]=['clearCookie',get_current_user_id()];}
function wp_logout(){
    $GLOBALS['events'][]=['logout',get_current_user_id()];
    if($GLOBALS['logoutMode']==='throw')throw new \RuntimeException('private-native-failure');
    if($GLOBALS['logoutMode']==='noop')return;
    wp_destroy_current_session();wp_clear_auth_cookie();wp_set_current_user(0);
}
function wp_create_nonce($action){check($action==='wp_rest','nonce action remains native REST');return 'abc1234567';}
function wp_verify_nonce($nonce,$action){return $nonce==='abc1234567' && $action==='wp_rest' && get_current_user_id()>0;}
function user_can($user,$cap){$GLOBALS['events'][]=['cap',$cap];return $GLOBALS['readCap'];}
function current_user_can($cap){$GLOBALS['events'][]=['cap',$cap];return $GLOBALS['readCap'];}
function get_user_meta($id,$key,$single=true){return $key==='_weact_client_disabled'?($GLOBALS['disabled']?'1':''):(['version'=>1,'resources'=>['stories.rescue'=>['view'=>$GLOBALS['view']]]]);}
function add_action($name,$callback,$priority=10,$args=1){$GLOBALS['actions'][$name][]=$callback;}
function add_filter($name,$callback,$priority=10,$args=1){}
function register_rest_route($namespace,$route,$args){$GLOBALS['routes'][$namespace.$route]=$args;}
function nocache_headers(){}
function wp_send_json($data,$status=200){throw new FixtureJson($data,$status);}
function resetFixture(){
    $GLOBALS['actor']=0;$GLOBALS['events']=[];$GLOBALS['destroyed']=[];$GLOBALS['logoutMode']='ok';$GLOBALS['worker']=false;$GLOBALS['readCap']=true;$GLOBALS['disabled']=false;$GLOBALS['view']=true;
    $GLOBALS['users']=[7=>new WP_User(7),8=>new WP_User(8,'Other actor')];
    $GLOBALS['tokens']=[7=>['current'=>true,'second'=>true],8=>['other'=>true]];
    $GLOBALS['cookieParts']=[];
    foreach(['signed-current'=>[7,'current'],'signed-second'=>[7,'second'],'signed-other'=>[8,'other']]as$cookie=>[$actor,$token])$GLOBALS['cookieParts'][$cookie]=['username'=>'owned-'.$actor,'expiration'=>(string)(time()+600),'token'=>$token,'hmac'=>'signed-hmac','actor'=>$actor];
    $_COOKIE=[LOGGED_IN_COOKIE=>'signed-current'];$_SERVER['REQUEST_METHOD']='GET';$_GET=['action'=>'weact_cms_logout_session'];$GLOBALS['pagenow']='admin-post.php';
    putenv('WEACT_NEXT_CMS_BRIDGE_ENABLED=1');
}
}
namespace Weact {class CmsVisibility {public static function workerActive(){return $GLOBALS['worker'];}}}
namespace {
require __DIR__.'/../../wp-content/plugins/weact-core/src/CmsLogout.php';
use Weact\CmsLogout as L;
resetFixture();$session=L::session();
check(is_array($session) && $session['actor']===['id'=>7,'label'=>'Owned logout actor'],'online native actor from signed cookie');
check($session['restNonce']==='abc1234567' && $session['expiresAt']>time()*1000,'minimal trusted nonce and expiry bootstrap');
check(array_keys($session)===['actor','restNonce','expiresAt'],'bootstrap contains no cookie or token');
check(get_current_user_id()===7,'signed actor set for native nonce/session');
foreach(['missing','bad','oversize','expired','bad-expiry','unknown-user','revoked','worker']as$mode){
    resetFixture();
    if($mode==='missing')unset($_COOKIE[LOGGED_IN_COOKIE]);
    elseif($mode==='bad')$_COOKIE[LOGGED_IN_COOKIE]='unsigned';
    elseif($mode==='oversize')$_COOKIE[LOGGED_IN_COOKIE]=str_repeat('x',4097);
    elseif($mode==='expired')$cookieParts['signed-current']['expiration']=(string)(time()-1);
    elseif($mode==='bad-expiry')$cookieParts['signed-current']['expiration']='not-a-time';
    elseif($mode==='unknown-user')unset($users[7]);
    elseif($mode==='revoked')unset($tokens[7]['current']);
    else $worker=true;
    status(L::session(),401,'session refuses '.$mode);
    status(L::logout(),401,'logout refuses '.$mode);
    check($destroyed===[],'invalid session never destroys a token');
}
foreach(['disabled','no-view','no-read']as$mode){
    resetFixture();if($mode==='disabled')$disabled=true;elseif($mode==='no-view')$view=false;else$readCap=false;
    check(is_array(L::session()),'logout authentication survives '.$mode);
    check(L::permission(new WP_REST_Request())===true,'native nonce authorization survives '.$mode);
    check(L::logout()===['loggedOut'=>true],'current token logout survives '.$mode);
    check(!isset($tokens[7]['current']) && isset($tokens[7]['second'],$tokens[8]['other']),'other sessions retained under '.$mode);
}
resetFixture();check(L::permission(new WP_REST_Request())===true,'valid native REST nonce allowed');
status(L::permission(new WP_REST_Request(nonce:'wrong')),401,'invalid native REST nonce denied');
resetFixture();$actor=8;check(L::logout()===['loggedOut'=>true],'claimed current actor ignored in favor of signed session');
check($destroyed===[[7,'current']],'only signed cookie current session destroyed');
check(isset($tokens[7]['second'],$tokens[8]['other']),'same actor second and other actor sessions survive');
check(in_array(['user',7],$events,true) && in_array(['user_meta',7],$events,true),'logout refreshes signed actor caches');
status(L::session(),401,'logged out signed cookie cannot be reused');
$_COOKIE[LOGGED_IN_COOKIE]='signed-second';check(is_array(L::session()),'same actor second session remains usable');
$_COOKIE[LOGGED_IN_COOKIE]='signed-other';check(is_array(L::session()),'other actor session remains usable');
foreach(['throw','noop']as$mode){resetFixture();$logoutMode=$mode;status(L::logout(),503,'native '.$mode.' is never reported as successful logout');check(isset($tokens[7]['second'],$tokens[8]['other']),'native failure leaves foreign sessions intact');}
resetFixture();check(L::isBootstrapRequest(),'exact GET logout bootstrap allowed');
foreach([['POST','admin-post.php','weact_cms_logout_session'],['GET','other.php','weact_cms_logout_session'],['GET','admin-post.php','weact_cms_session'],['GET','admin-post.php','weact_cms_logout_session-evil']]as[$method,$page,$action]){$_SERVER['REQUEST_METHOD']=$method;$pagenow=$page;$_GET['action']=$action;check(!L::isBootstrapRequest(),'bootstrap route/method/action strict');}
resetFixture();putenv('WEACT_NEXT_CMS_BRIDGE_ENABLED=0');check(!L::isBootstrapRequest(),'disabled bridge does not allow bootstrap');$actions=[];L::register();check($actions===[],'disabled bridge registers nothing');
resetFixture();$actions=[];$routes=[];L::register();
check(isset($actions['admin_post_weact_cms_logout_session'],$actions['admin_post_nopriv_weact_cms_logout_session']),'native bootstrap registered for authenticated and anonymous callers');
try{($actions['admin_post_weact_cms_logout_session'][0])();throw new \RuntimeException('Bootstrap did not emit native JSON');}
catch(FixtureJson $response){check($response->status===200 && array_keys($response->data)===['actor','restNonce','expiresAt'],'registered bootstrap emits minimal native session JSON');check(!str_contains(json_encode($response->data),'signed-current'),'registered bootstrap never echoes logged-in cookie');}
resetFixture();unset($_COOKIE[LOGGED_IN_COOKIE]);
try{($actions['admin_post_nopriv_weact_cms_logout_session'][0])();throw new \RuntimeException('Anonymous bootstrap did not emit native JSON');}
catch(FixtureJson $response){check($response->status===401,'anonymous native bootstrap refuses without signed cookie');check(!str_contains(json_encode($response->data),'signed-current'),'anonymous bootstrap safe error body');}
resetFixture();
check(isset($actions['rest_api_init']),'native REST logout registration attached');
foreach($actions['rest_api_init']as$callback)$callback();
check(isset($routes['weact/v1/next-cms/logout']),'exact native REST logout route registered');
$route=$routes['weact/v1/next-cms/logout'];check($route['methods']==='POST','native logout has no mutating GET');
check(is_callable($route['permission_callback']) && is_callable($route['callback']),'native logout permission and action callable');
foreach([new WP_REST_Request(body:'{"actor":8}'),new WP_REST_Request(body:'{"token":"other"}'),new WP_REST_Request(body:'[]'),new WP_REST_Request(body:'null'),new WP_REST_Request(body:''),new WP_REST_Request(body:'{bad'),new WP_REST_Request(query:['actor'=>'8'])]as$request){
    resetFixture();status(($route['callback'])($request),400,'logout input strict empty JSON object and no query');check($destroyed===[],'invalid route input cannot destroy any session');
}
resetFixture();check(($route['permission_callback'])(new WP_REST_Request())===true,'registered route checks native nonce');check(($route['callback'])(new WP_REST_Request())===['loggedOut'=>true],'registered route current token logout success');
resetFixture();$logoutMode='throw';status(($route['callback'])(new WP_REST_Request()),503,'registered callback contains native exception');
echo 'Next CMS logout '.$checks." assertions passed\n";
}
