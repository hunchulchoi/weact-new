<?php
declare(strict_types=1);
define('LOGGED_IN_COOKIE','logged');define('ARRAY_A','ARRAY_A');
class WP_Error {public function __construct(public string $code,public string $message='',public array $data=[]){}public function get_error_code(){return $this->code;}public function get_error_data(){return $this->data;}}
class WP_User {public function __construct(public int $ID,public string $user_login,public string $display_name,public array $roles,public array $allcaps,public string $user_pass='SYNTHETIC_HASH'){}}
function wp_get_environment_type(){return 'staging';}
function clean_user_cache($id){}function wp_cache_delete($id,$group){}
function get_current_user_id(){return $GLOBALS['current'];}function wp_set_current_user($id){$GLOBALS['current']=$id;}
function get_userdata($id){return $GLOBALS['users'][$id]??false;}
function user_can($u,$cap){return ($u->allcaps[$cap]??false)===true;}
function wp_validate_auth_cookie($cookie,$kind){return $GLOBALS['valid'] && $cookie==='signed'?1:false;}
function wp_parse_auth_cookie($cookie,$kind){return ['expiration'=>(string)($GLOBALS['sessionExpiry']),'token'=>'token'];}
function wp_create_nonce($kind){return 'nonce12345';}
function wp_check_password($p,$h,$id){++$GLOBALS['passwordChecks'];if(is_callable($GLOBALS['passwordHook']??null))($GLOBALS['passwordHook'])();return $GLOBALS['passwordValid'] && $p==='SYNTHETIC_PASSWORD' && $h==='SYNTHETIC_HASH' && $id===1;}
function get_user_meta($id,$key,$single=false){$rows=[];foreach($GLOBALS['wpdb']->meta as$r)if($r['user_id']===$id && $r['meta_key']===$key){$raw=$r['meta_value'];$rows[]=str_starts_with($raw,'a:')?unserialize($raw,['allowed_classes'=>false]):$raw;}return $single?($rows[0]??''):$rows;}
function get_users($args){return array_values(array_filter($GLOBALS['users'],fn($u)=>in_array('weact_client',$u->roles,true)));}
$count=0;function check(bool $v):void{++$GLOBALS['count'];if(!$v)throw new RuntimeException('Permission mutation assertion failed');}
function status(mixed $v,int $s):void{check($v instanceof WP_Error && ($v->data['status']??null)===$s);}
final class Db {
 public mixed $dbh=null;public string $prefix='weactnew_',$users='weactnew_users',$usermeta='weactnew_usermeta',$options='weactnew_options',$last_error='';public array $meta=[],$ledger=[],$calls=[];public int $active=0,$writes=0,$rollbacks=0,$commits=0;public array $params=[],$backup=[];public ?string $failure=null;public $hook=null;
 public function prepare($sql,...$args){$key='prepared'.count($this->params);$this->params[$key]=[$sql,$args];return $key;}
 private function unpack($key){return $this->params[$key]??[$key,[]];}
 private function event($sql){$this->calls[]=$sql;if(is_callable($this->hook))($this->hook)($sql,$this);$this->last_error='';}
 public function get_var($key){[$sql,$a]=$this->unpack($key);$this->event($sql);if($sql==='SELECT @@session.in_transaction')return (string)$this->active;if($sql==='SELECT @@session.autocommit')return $this->failure==='autocommit'?'0':'1';if(str_contains($sql,'information_schema.TABLES'))return $this->failure==='engine'?'MyISAM':'InnoDB';if(str_contains($sql,'information_schema.STATISTICS'))return $this->failure==='index'?'0':'1';if(str_contains($sql,'@@session.tx_isolation'))return 'REPEATABLE-READ';throw new RuntimeException('Unexpected scalar SQL');}
 public function get_results($key,$mode){[$sql,$a]=$this->unpack($key);$this->event($sql);if(str_contains($sql,'FROM '.$this->users))return array_map(fn($u)=>['ID'=>(string)$u->ID,'user_login'=>$u->user_login,'display_name'=>$u->display_name],array_values($GLOBALS['users']));if(str_contains($sql,'FROM '.$this->usermeta)){if($this->failure==='read')return false;return array_values(array_filter($this->meta,fn($r)=>$r['user_id']===$a[0] && (count($a)<2 || $r['meta_key']===$a[1])));}if(str_contains($sql,'FROM '.$this->options))return $this->ledger===[]?[]:[$this->ledger];throw new RuntimeException('Unexpected rows SQL');}
 public function query($key){[$sql,$a]=$this->unpack($key);$this->event($sql);
  if(str_starts_with($sql,'SET TRANSACTION'))return 0;
  if($sql==='START TRANSACTION'){$this->backup=[$this->meta,$this->ledger];$this->active=1;if($this->failure==='begin')return false;if($this->failure==='begin-throw')throw new RuntimeException('PRIVATE BEGIN');return 0;}
  if($sql==='ROLLBACK'){++$this->rollbacks;if($this->failure==='rollback')return false;[$this->meta,$this->ledger]=$this->backup;$this->active=0;return 0;}
  if($sql==='COMMIT'){++$this->commits;$this->active=0;if($this->failure==='commit')return false;if($this->failure==='postcommit-session')$GLOBALS['valid']=false;if($this->failure==='postcommit-unknown')foreach($this->meta as&$r)if($r['user_id']===2 && $r['meta_key']==='_weact_client_permissions'){$v=unserialize($r['meta_value']);$v['opaque']['keep']=false;$r['meta_value']=serialize($v);}return 0;}
  if(str_starts_with($sql,'UPDATE '.$this->usermeta)){if($this->failure==='meta-cas')return 0;foreach($this->meta as&$r)if((int)$r['umeta_id']===$a[1] && $r['meta_value']===$a[2]){$r['meta_value']=$a[0];++$this->writes;return 1;}return 0;}
  if(str_starts_with($sql,'INSERT INTO '.$this->usermeta)){if($this->failure==='absence')return 0;$this->meta[]=['umeta_id'=>count($this->meta)+1,'user_id'=>$a[0],'meta_key'=>$a[1],'meta_value'=>$a[2]];++$this->writes;return 1;}
  if(str_starts_with($sql,'UPDATE '.$this->options)){if($this->failure==='ledger-cas')return 0;if($this->ledger['option_value']!==$a[2])return 0;$this->ledger['option_value']=$a[0];++$this->writes;return 1;}
  throw new RuntimeException('Unexpected mutation SQL');
 }
}
$path=__DIR__.'/../../wp-content/plugins/weact-core/src/ClientPermissionMutation.php';if(!is_file($path)){echo "FAIL missing permission mutation\n";exit(1);}
foreach(['CmsCategory','CmsLogout','ClientManagementBridge','ClientPermissionChangeInput','ClientPermissionReauthentication']as$class)require __DIR__.'/../../wp-content/plugins/weact-core/src/'.$class.'.php';require $path;
use Weact\ClientPermissionMutation as M;use Weact\ClientManagementBridge as B;
function meta(int $id,string $key,mixed $value):void{$GLOBALS['wpdb']->meta[]=['umeta_id'=>count($GLOBALS['wpdb']->meta)+1,'user_id'=>$id,'meta_key'=>$key,'meta_value'=>is_array($value)?serialize($value):$value];}
function seed(bool $existing=true):array{
 $run='12345678-1234-4234-8234-123456789abc';$compact=str_replace('-','',$run);$expiry=time()+1800;$GLOBALS['wpdb']=new Db;$GLOBALS['current']=0;$GLOBALS['valid']=true;$GLOBALS['passwordValid']=true;$GLOBALS['passwordChecks']=0;$GLOBALS['passwordHook']=null;$GLOBALS['sessionExpiry']=time()+3600;$_COOKIE[LOGGED_IN_COOKIE]='signed';
 $GLOBALS['users']=[1=>new WP_User(1,'nextcms_permission_dev_'.$compact,'개발자',['administrator'],['read'=>true,'weact_manage_client_policies'=>true]),2=>new WP_User(2,'nextcms_permission_client_'.$compact,'담당자',['weact_client'],['read'=>true]),3=>new WP_User(3,'other','다른 담당자',['weact_client'],['read'=>true])];
 foreach([1,2]as$id){meta($id,'_weact_next_permission_fixture_run',$run);meta($id,'_weact_next_permission_fixture_grant',['version'=>1,'run'=>$run,'actor'=>1,'target'=>2,'expiresAt'=>$expiry]);}
 foreach($GLOBALS['users']as$id=>$u)meta($id,'weactnew_capabilities',array_fill_keys($u->roles,true));
 if($existing)meta(2,'_weact_client_permissions',['version'=>1,'resources'=>['stories.rescue'=>['view'=>false,'publish'=>true],'home'=>['edit'=>true]],'accounts'=>['create'=>false,'delete'=>false],'opaque'=>['keep'=>true]]);
 $ledger=['version'=>1,'run'=>$run,'actor'=>1,'target'=>2,'expiresAt'=>$expiry,'receipts'=>[]];$GLOBALS['wpdb']->ledger=['option_id'=>1,'option_value'=>json_encode($ledger,JSON_THROW_ON_ERROR)];
 foreach(['WEACT_NEXT_CMS_BRIDGE_ENABLED'=>'1','WEACT_NEXT_CMS_WRITE_SCOPE'=>'fixture','WEACT_DATA_SCOPE'=>'weact-new']as$k=>$v)putenv($k.'='.$v);
 $snapshot=B::snapshot('permissions');$rs=[];foreach($snapshot['resources']as$r)$rs[$r['id']]=['view'=>false,'create'=>false,'edit'=>false,'delete'=>false];$rs['stories.rescue']['view']=true;
 return ['version'=>$snapshot['version'],'targetId'=>2,'policyVersion'=>1,'resources'=>$rs,'accounts'=>['create'=>false,'delete'=>false],'mutationId'=>'22345678-1234-4234-8234-123456789abc','reauthPassword'=>'SYNTHETIC_PASSWORD'];
}
$input=seed();$before=$wpdb->meta;$out=M::apply($input);check(is_array($out));check($out['actorId']===1 && $out['targetId']===2 && $out['mutationId']===$input['mutationId'] && $out['replayed']===false);check($wpdb->active===0 && $wpdb->commits===1 && $wpdb->writes===2);
$policy=get_user_meta(2,'_weact_client_permissions',true);check($policy['resources']['stories.rescue']===['view'=>true,'publish'=>true] && $policy['opaque']===['keep'=>true] && $policy['resources']['home']===['edit'=>true] && count($policy['resources'])===2);check($out['version']===B::snapshot('permissions')['version']);check(!str_contains(json_encode($out),'SYNTHETIC'));check(!str_contains($wpdb->ledger['option_value'],'SYNTHETIC'));check(!str_contains($wpdb->ledger['option_value'],'reauthPassword'));
$beforeWrites=$wpdb->writes;$retry=M::apply($input);check(is_array($retry) && $retry['replayed']===true && $retry['version']===$out['version']);check($wpdb->writes===$beforeWrites);
$changed=$input;$changed['resources']['stories.press']['edit']=true;status(M::apply($changed),409);check($wpdb->writes===$beforeWrites);
$input=seed(false);check(is_array(M::apply($input)));check(get_user_meta(2,'_weact_client_permissions',true)['resources']===['stories.rescue'=>['view'=>true]]);
foreach(['meta-cas','absence','ledger-cas','read','begin','begin-throw','engine','index','autocommit']as$case){$input=seed($case!=='absence');$before=$wpdb->meta;$oldLedger=$wpdb->ledger;$wpdb->failure=$case;status(M::apply($input),in_array($case,['meta-cas','absence','ledger-cas'],true)?409:503);check($wpdb->meta===$before && $wpdb->ledger===$oldLedger);check($wpdb->active===0);}
$input=seed();$wpdb->active=1;status(M::apply($input),503);check($wpdb->rollbacks===0 && $wpdb->active===1);
$input=seed();$wpdb->failure='commit';status(M::apply($input),503);check($wpdb->commits===1 && $wpdb->writes===2 && $wpdb->active===0 && $wpdb->rollbacks===0);
$input=seed();putenv('WEACT_NEXT_CMS_WRITE_SCOPE=disabled');status(M::apply($input),503);check($wpdb->writes===0);
$input=seed();$passwordValid=false;status(M::apply($input),403);check($wpdb->writes===0);
$input=seed();$input['version']='sha256:'.str_repeat('f',64);status(M::apply($input),409);check($wpdb->writes===0);
$input=seed();$users[1]->allcaps['weact_manage_client_policies']=false;status(M::apply($input),403);check($wpdb->writes===0);
$input=seed();$input['resources']['stories.rescue']['view']=false;status(M::apply($input),422);check($wpdb->writes===0);
$input=seed();meta(2,'_weact_client_disabled','1');status(M::apply($input),403);check($wpdb->writes===0);
$input=seed();meta(1,'_weact_next_permission_fixture_run','foreign');status(M::apply($input),403);check($wpdb->writes===0);
$input=seed();$users[2]->user_login='customer';status(M::apply($input),403);check($wpdb->writes===0);
// Last active delegated account manager cannot lose both delegation flags.
$input=seed();foreach($wpdb->meta as&$row)if($row['user_id']===2 && $row['meta_key']==='_weact_client_permissions'){$p=unserialize($row['meta_value']);$p['accounts']['create']=true;$row['meta_value']=serialize($p);}unset($row);$input['version']=B::snapshot('permissions')['version'];status(M::apply($input),403);check($wpdb->writes===0);
// Same visible matrix can conceal a changed unknown raw policy after COMMIT.
$input=seed();$wpdb->failure='postcommit-unknown';status(M::apply($input),409);check($wpdb->commits===1 && $wpdb->writes===2 && $wpdb->rollbacks===0);
// Replay still requires current password, live token, raw cohort and fresh grant.
$input=seed();check(is_array(M::apply($input)));$written=$wpdb->writes;$passwordValid=false;status(M::apply($input),403);check($wpdb->writes===$written);
$input=seed();check(is_array(M::apply($input)));$written=$wpdb->writes;$valid=false;status(M::apply($input),401);check($wpdb->writes===$written);
$input=seed();check(is_array(M::apply($input)));$written=$wpdb->writes;meta(3,'_weact_client_permissions',['version'=>1,'opaque'=>['changed'=>true]]);status(M::apply($input),409);check($wpdb->writes===$written);
$input=seed();check(is_array(M::apply($input)));$written=$wpdb->writes;$users[1]->user_pass='ROTATED_SYNTHETIC_HASH';status(M::apply($input),403);check($wpdb->writes===$written);
// Exact fixture owner identity/grants only; no automatic role/capability grants.
foreach(['expired','foreign-run','foreign-actor','foreign-target','extra','noncanonical-ledger']as$case){$input=seed();$ledger=json_decode($wpdb->ledger['option_value'],true);if($case==='expired')$ledger['expiresAt']=time()-1;if($case==='foreign-run')$ledger['run']='32345678-1234-4234-8234-123456789abc';if($case==='foreign-actor')$ledger['actor']=3;if($case==='foreign-target')$ledger['target']=3;if($case==='extra')$ledger['secret']='NOT_A_PASSWORD';$wpdb->ledger['option_value']=json_encode($ledger).($case==='noncanonical-ledger'?' ':'');status(M::apply($input),in_array($case,['expired','foreign-actor','foreign-target'],true)?403:503);check($wpdb->writes===0 && $wpdb->active===0);}
$input=seed();foreach($wpdb->meta as&$r)if($r['meta_key']==='_weact_next_permission_fixture_grant'){$g=unserialize($r['meta_value']);$g['target']=3;$r['meta_value']=serialize($g);}unset($r);status(M::apply($input),403);check($wpdb->writes===0);
$input=seed();$users[2]->roles=['weact_client','administrator'];status(M::apply($input),403);check($wpdb->writes===0);
$input=seed();$users[2]->allcaps['manage_options']=true;status(M::apply($input),403);check($wpdb->writes===0);
$input=seed();$users[1]->roles[]='weact_client';status(M::apply($input),403);check($wpdb->writes===0);
$input=seed();$input['targetId']=1;status(M::apply($input),403);check($wpdb->writes===0);
// A fresh reauthentication hash/role/token fence is required before any DML.
foreach(['password-hash','role','session']as$case){$input=seed();$passwordHook=static function()use($case){if($case==='password-hash')$GLOBALS['users'][1]->user_pass='CHANGED_HASH';if($case==='role')$GLOBALS['users'][1]->allcaps['weact_manage_client_policies']=false;if($case==='session')$GLOBALS['valid']=false;};status(M::apply($input),$case==='session'?401:($case==='role'?403:409));check($wpdb->writes===0 && $wpdb->active===0);}
// Authority loss after successful COMMIT must not undo, retry or claim success.
$input=seed();$wpdb->failure='postcommit-session';status(M::apply($input),401);check($wpdb->writes===2 && $wpdb->commits===1 && $wpdb->rollbacks===0);
// Failed rollback is unavailable; it is not reported as a clean transaction.
$input=seed();$wpdb->failure='rollback';$wpdb->hook=static function($sql,$db){if(str_starts_with($sql,'UPDATE '.$db->usermeta))$GLOBALS['valid']=false;};status(M::apply($input),503);check($wpdb->rollbacks===1 && $wpdb->active===1 && $wpdb->commits===0);
// A reentrant rejected invocation must not clear the outer writer's guard.
$input=seed();$nested=[];$armed=true;$wpdb->hook=static function($sql,$db)use(&$armed,&$nested,$input){if($armed && $sql==='SELECT @@session.in_transaction'){$armed=false;$nested[]=M::apply($input);$nested[]=M::apply($input);}};check(is_array(M::apply($input)));status($nested[0],503);status($nested[1],503);check($wpdb->writes===2);
// Unknown ledger audit resource is rejected even if JSON is otherwise canonical.
$input=seed();check(is_array(M::apply($input)));$v=json_decode($wpdb->ledger['option_value'],true);$v['receipts'][$input['mutationId']]['changes'][0]['resource']='untracked';$wpdb->ledger['option_value']=json_encode($v);$written=$wpdb->writes;status(M::apply($input),503);check($wpdb->writes===$written);
// A canonical JSON envelope does not make an impossible audit timestamp valid.
$input=seed();check(is_array(M::apply($input)));$v=json_decode($wpdb->ledger['option_value'],true);$v['receipts'][$input['mutationId']]['changedAt']='2026-99-99T00:00:00Z';$wpdb->ledger['option_value']=json_encode($v);$written=$wpdb->writes;status(M::apply($input),503);check($wpdb->writes===$written);
// Full valid request derives its CRUD applicability and audit bound from catalog.
$input=seed();foreach(B::snapshot('permissions')['resources']as$r)foreach($r['operations']as$op=>$before)$input['resources'][$r['id']][$op]=$before!=='na';$input['accounts']=['create'=>true,'delete'=>true];$out=M::apply($input);check(is_array($out));$v=json_decode($wpdb->ledger['option_value'],true);check(count($v['receipts'][$input['mutationId']]['changes'])===count($out['changes']));check(is_array(M::apply($input)));
// Ledger exhaustion/shape failures never make a partial policy update.
$input=seed();check(is_array(M::apply($input)));$v=json_decode($wpdb->ledger['option_value'],true);$one=$v['receipts'][$input['mutationId']];$v['receipts']=[];for($i=0;$i<100;$i++)$v['receipts'][sprintf('%08x-1234-4234-8234-123456789abc',$i)]=$one;$wpdb->ledger['option_value']=json_encode($v);$input['version']=B::snapshot('permissions')['version'];$input['resources']['stories.rescue']['edit']=true;$written=$wpdb->writes;status(M::apply($input),503);check($wpdb->writes===$written && $wpdb->active===0);
$input=seed();meta(2,'_weact_client_permissions',['version'=>1,'resources'=>[]]);status(M::apply($input),503);check($wpdb->writes===0 && $wpdb->active===0);
$input=seed();$input['unexpected']=true;status(M::apply($input),400);check($wpdb->calls===[] && $wpdb->writes===0);
$input=seed();$wpdb->failure='autocommit';status(M::apply($input),503);check($wpdb->rollbacks===0 && $wpdb->commits===0 && $wpdb->writes===0);
// Production wpdb's live connection guard cannot silently accept a fake port.
$input=seed();class_alias(Db::class,'wpdb');status(M::apply($input),503);check($wpdb->calls===[] && $wpdb->writes===0);
check(!defined('ABSPATH'));echo "Client permission mutation $count assertions passed\n";
