<?php
declare(strict_types=1);
// Actual pinned hook dispatcher, password flow and current-user flow; synthetic data ports.
define('ABSPATH','/usr/src/wordpress/');define('WPINC','wp-includes');
require ABSPATH.WPINC.'/plugin.php';require ABSPATH.WPINC.'/class-wp-error.php';
class WP_User {
 public mixed $ID;public int $user_level=0;public string $user_url='';public string $display_name='Synthetic';public string $user_login='synthetic';public string $user_nicename='synthetic';public string $user_email='';public string $user_pass='synthetic-hash';public array $roles=['weact_client'];
 public function __construct(mixed $id=0){$this->ID=$id;}public function exists(){return is_int($this->ID)&&$this->ID>0;}
}
function is_wp_error($v){return $v instanceof WP_Error;}
function get_userdata($id){if($id===0)return false;++$GLOBALS['userReads'];if($GLOBALS['userThrow'])throw new RuntimeException('PRIVATE');if($GLOBALS['userSql'])$GLOBALS['wpdb']->last_error='PRIVATE';return $GLOBALS['users'][$id]??false;}
function get_user_by($field,$value){return $GLOBALS['users'][1]??false;}
function get_metadata($type,$id,$key,$single=false){++$GLOBALS['metaReads'];check($type==='user'&&$key==='_weact_client_disabled'&&$single===false);if($GLOBALS['metaThrow'])throw new RuntimeException('PRIVATE');if($GLOBALS['metaSql'])$GLOBALS['wpdb']->last_error='PRIVATE';return array_key_exists($id,$GLOBALS['meta'])?$GLOBALS['meta'][$id]:[];}
function wp_cache_delete($id,$group){$GLOBALS['invalidations'][]=[$id,$group];if($GLOBALS['cacheThrow'])throw new RuntimeException('PRIVATE');return true;}
function wp_cache_set_last_changed($group){}
function sanitize_user($v){return $v;}function sanitize_text_field($v){return $v;}
function wp_check_password($password,$hash,$id){++$GLOBALS['passwordChecks'];return true;}
function wp_password_needs_rehash($hash,$id){return false;}
require ABSPATH.WPINC.'/user.php';require ABSPATH.WPINC.'/pluggable.php';
$count=0;function check(bool $yes):void{++$GLOBALS['count'];if(!$yes)throw new RuntimeException('Account access assertion failed');}
function status($v,int $s):void{check($v instanceof WP_Error&&($v->get_error_data()['status']??null)===$s);check(!str_contains(json_encode($v),'PRIVATE'));}
$path=__DIR__.'/../../wp-content/plugins/weact-core/src/ClientAccountAccess.php';
if(!is_file($path)){echo "FAIL missing native account access\n";exit(1);}require $path;
use Weact\ClientAccountAccess as A;
function seed(array $rows=[]):void{
 $GLOBALS['wpdb']=(object)['last_error'=>''];$GLOBALS['users']=[1=>new WP_User(1),2=>new WP_User(2)];$GLOBALS['meta']=[1=>$rows,2=>[]];$GLOBALS['userReads']=$GLOBALS['metaReads']=$GLOBALS['passwordChecks']=0;$GLOBALS['invalidations']=[];
 foreach(['userThrow','userSql','metaThrow','metaSql','cacheThrow']as$key)$GLOBALS[$key]=false;
 $GLOBALS['current_user']=null;$GLOBALS['wp_filter']=[];A::register();
 // Static state models one PHP request, explicitly reset only in synthetic request harness.
 $property=new ReflectionProperty(A::class,'principalError');$property->setValue(null,null);
}
seed();
foreach(['wp_authenticate_user'=>1,'authenticate'=>3,'determine_current_user'=>1,'rest_authentication_errors'=>1]as$hook=>$argc){$callbacks=$wp_filter[$hook]->callbacks[PHP_INT_MAX];check(count($callbacks)===1);check(array_values($callbacks)[0]['accepted_args']===$argc);}
foreach(['WEACT_NEXT_CMS_WRITE_SCOPE'=>'disabled','WEACT_NEXT_CMS_BRIDGE_ENABLED'=>'0']as$key=>$value)putenv($key.'='.$value);
seed();check(isset($wp_filter['authenticate']->callbacks[PHP_INT_MAX]));
foreach([[],[null],[''],['0']]as$rows){
 seed($rows);$u=$users[1];check(apply_filters('wp_authenticate_user',$u,'PRIVATE-password')===$u);check(apply_filters('authenticate',$u,'PRIVATE-login','PRIVATE-password')===$u);check(apply_filters('determine_current_user',1)===1);
 wp_set_current_user(1);check(apply_filters('rest_authentication_errors',null)===null);check(apply_filters('rest_authentication_errors',true)===true);check($metaReads===5);check(in_array([1,'user_meta'],$invalidations,true));
}
foreach([null,false,0]as$anon){seed();check(apply_filters('authenticate',$anon,'','')===$anon);check(apply_filters('wp_authenticate_user',$anon,'')===$anon);check(apply_filters('determine_current_user',$anon)===$anon);check($userReads===0&&$metaReads===0);}
foreach([null,true,false]as$result){seed();wp_set_current_user(0);check(apply_filters('rest_authentication_errors',$result)===$result);check($metaReads===0&&$userReads===0);}
$existing=new WP_Error('original','original',['status'=>403]);seed();check(apply_filters('authenticate',$existing,'','')===$existing);check(apply_filters('wp_authenticate_user',$existing,'')===$existing);check(apply_filters('rest_authentication_errors',$existing)===$existing);check($metaReads===0&&$userReads===0);
foreach([['1'],['0','1'],['1','0'],['0','0'],[true],[false],[0],[1],['01'],[' 1'],['1 '],['2'],[[]],[(object)[]],[''],]as$rows){
 if($rows===[''])continue;
 seed($rows);$s=$rows===['1']?401:503;status(apply_filters('wp_authenticate_user',$users[1],'PRIVATE'),$s);status(apply_filters('authenticate',$users[1],'','PRIVATE'),$s);
 check(apply_filters('determine_current_user',1)===0);status(apply_filters('rest_authentication_errors',null),$s);check($metaReads===3);
}
foreach(['notlist','false','null','throw','sql','userthrow','usersql','cachethrow','missing','id-mismatch']as$case){
 seed();if($case==='notlist')$meta[1]=[1=>'0'];if($case==='false')$meta[1]=false;if($case==='null')$meta[1]=null;
 if($case==='throw')$metaThrow=true;if($case==='sql')$metaSql=true;if($case==='userthrow')$userThrow=true;if($case==='usersql')$userSql=true;if($case==='cachethrow')$cacheThrow=true;if($case==='missing')unset($users[1]);if($case==='id-mismatch')$users[1]=new WP_User(2);
 $u=new WP_User(1);status(A::authenticateUser($u),$case==='missing'?401:503);check(A::determineCurrentUser(1)===0);
}
foreach(['1',1.0,true,-1,9007199254740992,[],new stdClass()]as$id){seed();check(A::determineCurrentUser($id)===0);check($metaReads===0&&$userReads===0);}
foreach(['1',1.0,true,9007199254740992]as$id){seed();status(A::authenticateUser(new WP_User($id)),503);check($metaReads===0);}
// A previous unrelated SQL error is cleared before current reads; malformed current IDs are not cast.
seed();$wpdb->last_error='PRIVATE-stale';check(A::authenticateUser($users[1])===$users[1]);check($wpdb->last_error==='');
seed();$current_user=new WP_User('1');status(A::restAuthenticationError(true),503);check($metaReads===0&&$userReads===0);
seed();check(A::determineCurrentUser('0')===0);check($metaReads===0&&$userReads===0);
// Already stale principal object and role changes cannot bypass the disabled marker.
seed(['1']);$users[1]->roles=['administrator'];status(A::authenticateUser(new WP_User(1)),401);wp_set_current_user(1);status(A::restAuthenticationError(true),401);
// Actual core username/password flow stops before password validation when disabled.
seed(['1']);add_filter('authenticate','wp_authenticate_username_password',20,3);status(wp_authenticate('synthetic','PRIVATE-password'),401);check($passwordChecks===0);
seed();add_filter('authenticate','wp_authenticate_username_password',20,3);check(wp_authenticate('synthetic','PRIVATE-password') instanceof WP_User);check($passwordChecks===1&&$metaReads===2);
// Actual custom auth provider bypassing password filter is fenced at final authenticate.
seed(['1']);add_filter('authenticate',fn($v)=>new WP_User(1),99,3);status(wp_authenticate('passkey','PRIVATE-password'),401);check($passwordChecks===0);
// Actual _wp_get_current_user cookie/provider ID path: no recursion and disabled becomes0.
seed(['1']);add_filter('determine_current_user',fn($id)=>1,20);check(wp_get_current_user()->ID===0);status(apply_filters('rest_authentication_errors',null),401);check($metaReads===1);
seed();add_filter('determine_current_user',fn($id)=>1,20);check(wp_get_current_user()->ID===1);check(apply_filters('rest_authentication_errors',true)===true);check($metaReads===2);
// Native cache actions can resolve the current user while determine_current_user is unresolved.
// Reentrancy must be bounded and fail closed instead of recursive cache invalidation.
seed();add_filter('determine_current_user',fn($id)=>1,20);$nested=0;add_action('clean_user_cache',static function()use(&$nested){if(++$nested>4)throw new RuntimeException('Synthetic recursion bound');wp_get_current_user();},10,0);
check(A::determineCurrentUser(1)===0);check($nested===1);status(A::restAuthenticationError(null),503);
// A nonce/authentication error retains its identity and is never replaced by our error.
seed(['1']);A::determineCurrentUser(1);check(A::restAuthenticationError($existing)===$existing);
// Real REST principal re-read observes same-request disabling despite earlier cached success.
seed();wp_set_current_user(1);check(A::restAuthenticationError(true)===true);$meta[1]=['1'];status(A::restAuthenticationError(true),401);
// No write API or credential-bearing call belongs to the access module.
$source=file_get_contents($path);foreach(['wp_insert_user(','wp_update_user(','wp_delete_user(','update_user_meta(','delete_user_meta(','wp_check_password(','get_current_user_id(']as$forbidden)check(!str_contains($source,$forbidden));
echo "Client account access $count assertions passed\n";
