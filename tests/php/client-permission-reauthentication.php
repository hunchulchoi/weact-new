<?php
declare(strict_types=1);
define('LOGGED_IN_COOKIE','logged');
class WP_Error {public function __construct(public string $code,public string $message='',public array $data=[]){}public function get_error_code(){return $this->code;}public function get_error_data(){return $this->data;}}
class WP_User {public function __construct(public int $ID,public string $display_name,public array $roles,public array $allcaps=['read'=>true],public string $user_pass='SYNTHETIC_HASH'){}}
$count=0;$checks=0;$queries=0;$current=0;$actor=1;$valid=true;$after=null;$passwordThrows=false;$metadataAfter=null;$lastSourceRead=null;
function check(bool $value):void{++$GLOBALS['count'];if(!$value)throw new RuntimeException('Reauthentication contract failed');}
function status(mixed $value,int $status):void{check($value instanceof WP_Error && ($value->data['status']??null)===$status);}
function clean_user_cache($id){}
function wp_cache_delete($id,$group){}
function get_userdata($id){return $GLOBALS['users'][$id]??false;}
function get_current_user_id(){return $GLOBALS['current'];}
function wp_set_current_user($id){$GLOBALS['current']=$id;}
function wp_validate_auth_cookie($c,$s){return $GLOBALS['valid'] && in_array($c,['signed','other-signed'],true)?$GLOBALS['actor']:false;}
function wp_parse_auth_cookie($c,$s){return ['expiration'=>(string)($GLOBALS['expiry']??time()+3600),'token'=>'synthetic-token'];}
function wp_create_nonce($action){return 'nonce12345';}
function user_can($user,$cap){return ($user->allcaps[$cap]??false)===true;}
function get_user_meta($id,$key,$single=false){if(is_callable($GLOBALS['metadataAfter']))($GLOBALS['metadataAfter'])($id,$key);$rows=$GLOBALS['meta'][$id][$key]??[];return $single?($rows[0]??''):$rows;}
function get_users($args){++$GLOBALS['queries'];return array_values(array_filter($GLOBALS['users'],fn($u)=>in_array('weact_client',$u->roles,true)));}
function wp_check_password($password,$hash,$userId){++$GLOBALS['checks'];check($userId===1 && $hash==='SYNTHETIC_HASH' && $password===$GLOBALS['expectedPassword']);if($GLOBALS['passwordThrows'])throw new RuntimeException('SYNTHETIC_PRIVATE_FAILURE');if(is_callable($GLOBALS['after']))($GLOBALS['after'])();return $GLOBALS['passwordValid'];}
require __DIR__.'/../../wp-content/plugins/weact-core/src/CmsCategory.php';
require __DIR__.'/../../wp-content/plugins/weact-core/src/CmsLogout.php';
require __DIR__.'/../../wp-content/plugins/weact-core/src/ClientManagementBridge.php';
require __DIR__.'/../../wp-content/plugins/weact-core/src/ClientPermissionChangeInput.php';
$path=__DIR__.'/../../wp-content/plugins/weact-core/src/ClientPermissionReauthentication.php';if(!is_file($path)){echo "FAIL missing permission reauthentication\n";exit(1);}require $path;
use Weact\ClientManagementBridge as Bridge;use Weact\ClientPermissionReauthentication as R;
function seed():array{
 $GLOBALS['wpdb']=(object)['last_error'=>''];$GLOBALS['checks']=0;$GLOBALS['queries']=0;$GLOBALS['current']=0;$GLOBALS['actor']=1;$GLOBALS['valid']=true;$GLOBALS['expiry']=time()+3600;$GLOBALS['after']=null;$GLOBALS['passwordValid']=true;$GLOBALS['passwordThrows']=false;$GLOBALS['metadataAfter']=null;
 $GLOBALS['users']=[1=>new WP_User(1,'개발자',['administrator'],['read'=>true,'manage_options'=>true,'weact_manage_client_policies'=>true]),2=>new WP_User(2,'담당자',['weact_client']),3=>new WP_User(3,'다른 담당자',['weact_client'])];$GLOBALS['meta']=[];$_COOKIE[LOGGED_IN_COOKIE]='signed';
 $p=Bridge::snapshot('permissions');check(is_array($p));$resources=[];foreach($p['resources']as$r)$resources[$r['id']]=['view'=>false,'create'=>false,'edit'=>false,'delete'=>false];$resources['stories.rescue']['view']=true;
 $GLOBALS['expectedPassword']=" SYNTHETIC\t암호\0 ";return ['version'=>$p['version'],'targetId'=>2,'policyVersion'=>1,'resources'=>$resources,'accounts'=>['create'=>false,'delete'=>false],'mutationId'=>'12345678-1234-4234-8234-123456789abc','reauthPassword'=>$GLOBALS['expectedPassword']];
}
$input=seed();$receipt=R::authorize($input);check($receipt===['actorId'=>1,'targetId'=>2,'version'=>$input['version']]);check($checks===1);check(array_keys($receipt)===['actorId','targetId','version']);check(!str_contains(json_encode($receipt),'SYNTHETIC') && !isset($receipt['password'],$receipt['user_pass'],$receipt['reauthPassword']));
foreach([' ',"\0",str_repeat('a',4096),str_repeat('😀',1024)]as$pw){$input=seed();$expectedPassword=$pw;$input['reauthPassword']=$pw;check(is_array(R::authorize($input)));check($checks===1);}
$input=seed();$passwordValid=false;status(R::authorize($input),403);check($checks===1);
$input=seed();$passwordThrows=true;$error=R::authorize($input);status($error,503);check(!str_contains(json_encode($error),'SYNTHETIC_PRIVATE_FAILURE'));
foreach(['cookie','expired','disabled','read','grant','string-grant','client-role','no-user']as$case){$input=seed();if($case==='cookie')$valid=false;elseif($case==='expired')$expiry=time()-1;elseif($case==='disabled')$meta[1]['_weact_client_disabled']=['1'];elseif($case==='read')$users[1]->allcaps['read']=false;elseif($case==='grant')$users[1]->allcaps['weact_manage_client_policies']=false;elseif($case==='string-grant')$users[1]->allcaps['weact_manage_client_policies']='1';elseif($case==='client-role')$users[1]->roles[]='weact_client';else unset($users[1]);status(R::authorize($input),in_array($case,['cookie','expired','disabled','no-user'],true)?401:403);check($checks===0);}
$input=seed();$input['actorId']=1;status(R::authorize($input),400);check($checks===0);
$input=seed();$input['version']='sha256:'.str_repeat('b',64);status(R::authorize($input),409);check($checks===0);
$input=seed();$input['targetId']=1;status(R::authorize($input),403);check($checks===0);
$input=seed();$input['targetId']=99;status(R::authorize($input),404);check($checks===0);
$input=seed();$meta[2]['_weact_client_disabled']=['1'];$input['version']=Bridge::snapshot('permissions')['version'];status(R::authorize($input),403);check($checks===0);
$input=seed();$users[2]->roles=['administrator','weact_client'];$input['version']=Bridge::snapshot('permissions')['version'];status(R::authorize($input),404);check($checks===0);
$input=seed();$input['resources']['stories.rescue']['view']=false;status(R::authorize($input),422);check($checks===0);
// Raw stored unset and deny are both false, so no implicit normalization write.
$input=seed();$meta[2]['_weact_client_permissions']=[['version'=>1,'resources'=>['stories.rescue'=>['view'=>false]]]];$input['version']=Bridge::snapshot('permissions')['version'];$input['resources']['stories.rescue']['view']=false;status(R::authorize($input),422);
foreach(['token','cookie-swap','actor-switch','grant','disabled','read','client-role','other-role','caps','password-hash','target-policy','target-disabled','target-role','cohort','actor-label']as$case){$input=seed();$after=function()use($case){if($case==='token')$GLOBALS['valid']=false;elseif($case==='cookie-swap')$_COOKIE[LOGGED_IN_COOKIE]='other-signed';elseif($case==='actor-switch')$GLOBALS['actor']=3;elseif($case==='grant')$GLOBALS['users'][1]->allcaps['weact_manage_client_policies']=false;elseif($case==='disabled')$GLOBALS['meta'][1]['_weact_client_disabled']=['1'];elseif($case==='read')$GLOBALS['users'][1]->allcaps['read']=false;elseif($case==='client-role')$GLOBALS['users'][1]->roles[]='weact_client';elseif($case==='other-role')$GLOBALS['users'][1]->roles[]='editor';elseif($case==='caps')$GLOBALS['users'][1]->allcaps['unrelated']=true;elseif($case==='password-hash')$GLOBALS['users'][1]->user_pass='CHANGED_HASH';elseif($case==='target-policy')$GLOBALS['meta'][2]['_weact_client_permissions']=[['version'=>1,'accounts'=>['create'=>true]]];elseif($case==='target-disabled')$GLOBALS['meta'][2]['_weact_client_disabled']=['1'];elseif($case==='target-role')$GLOBALS['users'][2]->roles=['editor'];elseif($case==='cohort')unset($GLOBALS['users'][3]);else $GLOBALS['users'][1]->display_name='새 개발자';};$out=R::authorize($input);check($out instanceof WP_Error);check(in_array($out->data['status'],[401,403,409],true));check($checks===1);}
$input=seed();$meta[2]['_weact_client_permissions']=[['version'=>2]];status(R::authorize($input),503);check($checks===0);
$input=seed();$users[1]->user_pass='';status(R::authorize($input),503);check($checks===0);
// Revoke disabled status during the helper's final current actor read.
$input=seed();$after=function(){$GLOBALS['metadataAfter']=function($id,$key){if($id===1 && $key==='_weact_client_disabled'){$GLOBALS['actorMetaReads']=($GLOBALS['actorMetaReads']??0)+1;if($GLOBALS['actorMetaReads']===4)$GLOBALS['meta'][1][$key]=['1'];}};$GLOBALS['actorMetaReads']=0;};status(R::authorize($input),401);
// Final direct status metadata source failure/ambiguity never yields a receipt.
foreach(['duplicate','sql-error','malformed']as$case){$input=seed();$after=function()use($case){$GLOBALS['actorMetaReads']=0;$GLOBALS['metadataAfter']=function($id,$key)use($case){if($id===1 && $key==='_weact_client_disabled' && ++$GLOBALS['actorMetaReads']===4){if($case==='duplicate')$GLOBALS['meta'][1][$key]=['0','0'];elseif($case==='sql-error')$GLOBALS['wpdb']->last_error='SYNTHETIC_PRIVATE_SQL';else $GLOBALS['meta'][1][$key]=[true];}};};$error=R::authorize($input);status($error,503);check(!str_contains(json_encode($error),'SYNTHETIC_PRIVATE_SQL'));}
// Before/after role facts and password hash are a temporary read proof only.
check(!defined('ABSPATH'));echo "Client permission reauthentication $count assertions passed\n";
