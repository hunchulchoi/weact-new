<?php
declare(strict_types=1);
define('LOGGED_IN_COOKIE','logged');
class WP_Error {public function __construct(public string $code,public string $message='',public array $data=[]){}public function get_error_code(){return $this->code;}public function get_error_data(){return $this->data;}}
class WP_User {public function __construct(public int $ID,public string $display_name,public array $roles,public array $allcaps=['read'=>true],public string $user_pass='SYNTHETIC_HASH'){}}
$count=0;
function check(bool $yes):void{++$GLOBALS['count'];if(!$yes)throw new RuntimeException('Account reauthentication assertion failed');}
function status(mixed $v,int $s):void{check($v instanceof WP_Error && ($v->data['status']??null)===$s);check(!str_contains(json_encode($v),'SYNTHETIC'));}
function clean_user_cache($id){}function wp_cache_delete($id,$group){}
function get_userdata($id){return $GLOBALS['users'][$id]??false;}
function get_current_user_id(){return $GLOBALS['current'];}function wp_set_current_user($id){$GLOBALS['current']=$id;}
function wp_validate_auth_cookie($cookie,$kind){return $GLOBALS['valid'] && in_array($cookie,['signed','other-signed'],true)?$GLOBALS['actor']:false;}
function wp_parse_auth_cookie($cookie,$kind){return ['expiration'=>(string)$GLOBALS['expiry'],'token'=>'synthetic-token'];}
function wp_create_nonce($kind){return 'nonce12345';}
function user_can($user,$cap){return ($user->allcaps[$cap]??false)===true;}
function get_user_meta($id,$key,$single=false){if(is_callable($GLOBALS['metaHook']??null))($GLOBALS['metaHook'])($id,$key);$v=$GLOBALS['meta'][$id][$key]??[];return $single?($v[0]??''):$v;}
function get_users($args){++$GLOBALS['reads'];return array_values(array_filter($GLOBALS['users'],fn($u)=>in_array('weact_client',$u->roles,true)));}
function wp_check_password($p,$hash,$id){++$GLOBALS['checks'];check($id===1 && $p===$GLOBALS['expectedPassword'] && $hash==='SYNTHETIC_HASH');if($GLOBALS['passwordThrows'])throw new RuntimeException('SYNTHETIC_ERROR');if(is_callable($GLOBALS['after']))($GLOBALS['after'])();return $GLOBALS['passwordValid'];}
final class VisibilityPort {public static function workerActive():bool{return $GLOBALS['worker'];}}
class_alias(VisibilityPort::class,'Weact\\CmsVisibility');
foreach(['CmsCategory','CmsLogout','ClientManagementBridge','ClientAccountChangeInput']as$class)require __DIR__.'/../../wp-content/plugins/weact-core/src/'.$class.'.php';
$path=__DIR__.'/../../wp-content/plugins/weact-core/src/ClientAccountReauthentication.php';if(!is_file($path)){echo "FAIL missing account reauthentication\n";exit(1);}require $path;
use Weact\ClientManagementBridge as B;use Weact\ClientAccountReauthentication as R;
function seed(string $operation='create',?array $delegation=null):array{
 $GLOBALS['wpdb']=(object)['last_error'=>''];$GLOBALS['current']=0;$GLOBALS['actor']=1;$GLOBALS['valid']=true;$GLOBALS['worker']=false;$GLOBALS['expiry']=time()+3600;$GLOBALS['checks']=0;$GLOBALS['reads']=0;$GLOBALS['after']=null;$GLOBALS['metaHook']=null;$GLOBALS['passwordValid']=true;$GLOBALS['passwordThrows']=false;$_COOKIE[LOGGED_IN_COOKIE]='signed';
 $GLOBALS['users']=[1=>new WP_User(1,'개발자',['administrator'],['read'=>true,'manage_options'=>true,'weact_manage_client_policies'=>true]),2=>new WP_User(2,'담당자',['weact_client']),3=>new WP_User(3,'위임 담당자',['weact_client'])];$GLOBALS['meta']=[3=>['_weact_client_permissions'=>[['version'=>1,'accounts'=>['create'=>true,'delete'=>true]]]]];
 if($delegation!==null){$GLOBALS['users'][1]->roles=['weact_client'];$GLOBALS['users'][1]->allcaps=['read'=>true];$GLOBALS['meta'][1]['_weact_client_permissions']=[['version'=>1,'accounts'=>$delegation]];}
 $snapshot=B::snapshot('accounts');check(is_array($snapshot));$GLOBALS['expectedPassword']=" SYNTHETIC\t암호\0 ";
 $v=['operation'=>$operation,'version'=>$snapshot['version'],'mutationId'=>'12345678-1234-4234-8234-123456789abc','reauthPassword'=>$GLOBALS['expectedPassword']];
 return $v+($operation==='create'?['login'=>'new.client','password'=>'SYNTHETIC_NEW_PASSWORD','displayName'=>'새 담당자']:['targetId'=>2]);
}
foreach(['create','delete']as$op){$v=seed($op);$out=R::authorize($v);check($out===['actorId'=>1,'operation'=>$op,'version'=>$v['version']]+($op==='delete'?['targetId'=>2]:[]));check($checks===1);check(!str_contains(json_encode($out),'SYNTHETIC'));check(!isset($out['password'],$out['reauthPassword'],$out['cookie'],$out['restNonce']));}
foreach(['create','delete']as$op){$other=$op==='create'?'delete':'create';$v=seed($op,[$op=>true,$other=>false]);check(is_array(R::authorize($v)));check($checks===1);$v=seed($op,[$op=>false,$other=>true]);status(R::authorize($v),403);check($checks===0);}
foreach([' ',"\0",str_repeat('a',4096),str_repeat('😀',1024)]as$password){$v=seed();$v['reauthPassword']=$expectedPassword=$password;check(is_array(R::authorize($v)));check($checks===1);}
$v=seed();$passwordValid=false;status(R::authorize($v),403);check($checks===1);
foreach([1,'1',null]as$result){$v=seed();$passwordValid=$result;status(R::authorize($v),403);}
$v=seed();$passwordThrows=true;status(R::authorize($v),503);check($checks===1);
foreach(['token','expired','disabled','read','grant','stringgrant','missing','worker']as$case){$v=seed();if($case==='token')$valid=false;if($case==='expired')$expiry=time()-1;if($case==='disabled')$meta[1]['_weact_client_disabled']=['1'];if($case==='read')$users[1]->allcaps['read']=false;if($case==='grant')$users[1]->allcaps['weact_manage_client_policies']=false;if($case==='stringgrant')$users[1]->allcaps['weact_manage_client_policies']='1';if($case==='missing')unset($users[1]);if($case==='worker')$worker=true;status(R::authorize($v),in_array($case,['token','expired','disabled','missing','worker'],true)?401:403);check($checks===0);}
$v=seed('create',['create'=>true,'delete'=>false]);$users[1]->roles[]='administrator';status(R::authorize($v),403);check($checks===0);
$v=seed();$v['version']='sha256:'.str_repeat('b',64);status(R::authorize($v),409);check($checks===0);
$v=seed();$v['actorId']=1;status(R::authorize($v),400);check($checks===0 && $reads===2);
foreach(['self','missing','disabled','lastmanager','mixedrole']as$case){$v=seed('delete');if($case==='self')$v['targetId']=1;if($case==='missing')$v['targetId']=99;if($case==='disabled')$meta[2]['_weact_client_disabled']=['1'];if($case==='lastmanager'){$meta[2]['_weact_client_permissions']=[['version'=>1,'accounts'=>['delete'=>true]]];$meta[3]=[];}if($case==='mixedrole')$users[2]->roles[]='editor';$v['version']=B::snapshot('accounts')['version'];status(R::authorize($v),in_array($case,['missing','mixedrole'],true)?404:403);check($checks===0);}
foreach(['token','cookie','expiry','actor','grant','disabled','read','roles','caps','hash','label','target-disabled','target-policy','target-role','cohort','rawpolicy']as$case){$v=seed('delete');$after=static function()use($case){if($case==='token')$GLOBALS['valid']=false;if($case==='cookie')$_COOKIE[LOGGED_IN_COOKIE]='other-signed';if($case==='expiry')--$GLOBALS['expiry'];if($case==='actor')$GLOBALS['actor']=3;if($case==='grant')$GLOBALS['users'][1]->allcaps['weact_manage_client_policies']=false;if($case==='disabled')$GLOBALS['meta'][1]['_weact_client_disabled']=['1'];if($case==='read')$GLOBALS['users'][1]->allcaps['read']=false;if($case==='roles')$GLOBALS['users'][1]->roles[]='editor';if($case==='caps')$GLOBALS['users'][1]->allcaps['unrelated']=true;if($case==='hash')$GLOBALS['users'][1]->user_pass='CHANGED_HASH';if($case==='label')$GLOBALS['users'][1]->display_name='새 개발자';if($case==='target-disabled')$GLOBALS['meta'][2]['_weact_client_disabled']=['1'];if($case==='target-policy')$GLOBALS['meta'][2]['_weact_client_permissions']=[['version'=>1,'accounts'=>['create'=>true]]];if($case==='target-role')$GLOBALS['users'][2]->roles=['editor'];if($case==='cohort')unset($GLOBALS['users'][3]);if($case==='rawpolicy')$GLOBALS['meta'][1]['_weact_client_permissions']=[['version'=>1,'opaque'=>['changed'=>true]]];};$out=R::authorize($v);check($out instanceof WP_Error && in_array($out->data['status'],[401,403,409],true));check($checks===1);}
// No delegation fallback from administrator, CMS view, or arbitrary capability.
$v=seed('create',['create'=>true,'delete'=>false]);$meta[1]['_weact_client_permissions']=[['version'=>1,'accounts'=>['create'=>false,'delete'=>false],'resources'=>['stories.rescue'=>['view'=>true]]]];$users[1]->allcaps['manage_options']=true;status(R::authorize($v),403);check($checks===0);
// Raw actor metadata presence/value drift is rejected even if the public page is unchanged.
$v=seed();$after=static function(){$GLOBALS['meta'][1]['_weact_client_disabled']=['0'];};status(R::authorize($v),409);check($checks===1);
$v=seed('create',['create'=>true,'delete'=>false]);$after=static function(){$GLOBALS['meta'][1]['_weact_client_permissions']=[['version'=>1,'accounts'=>['create'=>false,'delete'=>true]]];};status(R::authorize($v),403);check($checks===1);
foreach(['duplicate','malformed']as$case){$v=seed();$after=static function()use($case){$GLOBALS['meta'][1]['_weact_client_disabled']=$case==='duplicate'?['0','0']:[true];};status(R::authorize($v),503);check($checks===1);}
foreach(['policy','disabled','duplicate-policy','duplicate-disabled','hash']as$case){$v=seed();if($case==='policy')$meta[1]['_weact_client_permissions']=[['version'=>2]];if($case==='disabled')$meta[1]['_weact_client_disabled']=[true];if($case==='duplicate-policy')$meta[1]['_weact_client_permissions']=[['version'=>1],['version'=>1]];if($case==='duplicate-disabled')$meta[1]['_weact_client_disabled']=['0','0'];if($case==='hash')$users[1]->user_pass='';status(R::authorize($v),503);check($checks===0);}
$v=seed();$after=static function(){$GLOBALS['metaHook']=static function($id,$key){if($id===1 && $key==='_weact_client_disabled')$GLOBALS['wpdb']->last_error='SYNTHETIC_SQL';};};status(R::authorize($v),503);
// The final direct actor read still guards after the bridge's three session checks.
foreach(['disable','duplicate','sql']as$case){$v=seed();$after=static function()use($case){$GLOBALS['actorReads']=0;$GLOBALS['metaHook']=static function($id,$key)use($case){if($id===1 && $key==='_weact_client_disabled' && ++$GLOBALS['actorReads']===4){if($case==='disable')$GLOBALS['meta'][1][$key]=['1'];if($case==='duplicate')$GLOBALS['meta'][1][$key]=['0','0'];if($case==='sql')$GLOBALS['wpdb']->last_error='SYNTHETIC_SQL';}};};status(R::authorize($v),$case==='disable'?401:503);check($checks===1);}
// Mutable non-native cap values cannot become a reference-equal authority stamp.
$v=seed();$users[1]->allcaps['opaque']=(object)['value'=>true];status(R::authorize($v),503);check($checks===0);
check(!defined('ABSPATH'));check(!function_exists('wp_insert_user'));check(!function_exists('wp_delete_user'));check(!function_exists('wp_update_user'));
echo "Client account reauthentication $count assertions passed\n";
