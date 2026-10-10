<?php
declare(strict_types=1);
define('LOGGED_IN_COOKIE','logged');define('ARRAY_A','ARRAY_A');
class WP_Error {public function __construct(public string $code,public string $message='',public array $data=[]){}public function get_error_code(){return $this->code;}public function get_error_data(){return $this->data;}}
class WP_User {public function __construct(public int $ID,public string $user_login,public string $display_name,public array $roles,public array $allcaps,public string $user_pass='SYNTHETIC_HASH'){}}
function wp_get_environment_type(){return 'staging';}
function clean_user_cache($id){if(is_callable($GLOBALS['cacheHook']??null))($GLOBALS['cacheHook'])($id);}function wp_cache_delete($id,$group){}
function get_current_user_id(){return $GLOBALS['current'];}function wp_set_current_user($id){$GLOBALS['current']=$id;}
function get_userdata($id){return $GLOBALS['users'][$id]??false;}
function user_can($u,$cap){return ($u->allcaps[$cap]??false)===true;}
function wp_validate_auth_cookie($cookie,$kind){return $GLOBALS['valid'] && $cookie==='signed'?1:false;}
function wp_parse_auth_cookie($cookie,$kind){return ['expiration'=>(string)($GLOBALS['sessionExpiry']),'token'=>'token'];}
function wp_create_nonce($kind){return 'nonce12345';}
function wp_check_password($p,$h,$id){++$GLOBALS['passwordChecks'];if(is_callable($GLOBALS['passwordHook']??null))($GLOBALS['passwordHook'])();return $GLOBALS['passwordValid'] && $p==='SYNTHETIC_PASSWORD' && $h==='SYNTHETIC_HASH' && $id===1;}
function get_user_meta($id,$key,$single=false){$rows=[];foreach($GLOBALS['wpdb']->meta as$r)if($r['user_id']===$id && $r['meta_key']===$key){$raw=$r['meta_value'];$rows[]=str_starts_with($raw,'a:')?unserialize($raw,['allowed_classes'=>false]):$raw;}return $single?($rows[0]??''):$rows;}
function get_users($args){return array_values(array_filter($GLOBALS['users'],fn($u)=>in_array('weact_client',$u->roles,true)));}
$count=0;function check(bool $v):void{++$GLOBALS['count'];if(!$v)throw new RuntimeException('Account mutation assertion failed');}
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
  if(str_starts_with($sql,'DELETE FROM '.$this->usermeta)){if($this->failure==='credential-cas')return 0;foreach($this->meta as$i=>$r)if((int)$r['umeta_id']===$a[0] && $r['user_id']===$a[1] && $r['meta_key']===$a[2] && $r['meta_value']===$a[4]){array_splice($this->meta,$i,1);++$this->writes;return 1;}return 0;}
  if(str_starts_with($sql,'UPDATE '.$this->options)){if($this->failure==='ledger-cas')return 0;if($this->ledger['option_value']!==$a[2])return 0;$this->ledger['option_value']=$a[0];++$this->writes;return 1;}
  throw new RuntimeException('Unexpected mutation SQL');
 }
}
function apply_filters($hook,$value){return $GLOBALS['sessionManager']??$value;}
foreach(['CmsCategory','CmsLogout','ClientManagementBridge','ClientAccountChangeInput','ClientAccountReauthentication','ClientAccountMutation']as$class)require __DIR__.'/../../wp-content/plugins/weact-core/src/'.$class.'.php';
use Weact\ClientAccountMutation as AccountMutation;use Weact\ClientManagementBridge as AccountBridge;
function accountMeta(int $id,string $key,mixed $value):void{$max=0;foreach($GLOBALS['wpdb']->meta as$r)$max=max($max,(int)$r['umeta_id']);$GLOBALS['wpdb']->meta[]=['umeta_id'=>$max+1,'user_id'=>$id,'meta_key'=>$key,'meta_value'=>is_array($value)?serialize($value):$value];}
function accountSeed(bool $existing=true):array{
 $run='12345678-1234-4234-8234-123456789abc';$compact=str_replace('-','',$run);$expiry=time()+1800;$GLOBALS['wpdb']=new Db;$GLOBALS['current']=0;$GLOBALS['valid']=true;$GLOBALS['passwordValid']=true;$GLOBALS['passwordChecks']=0;$GLOBALS['passwordHook']=null;$GLOBALS['cacheHook']=null;$GLOBALS['sessionExpiry']=time()+3600;$GLOBALS['sessionManager']=null;$_COOKIE[LOGGED_IN_COOKIE]='signed';
 $GLOBALS['users']=[1=>new WP_User(1,'nextcms_account_actor_'.$compact,'개발자',['administrator'],['read'=>true,'weact_manage_client_policies'=>true]),2=>new WP_User(2,'nextcms_account_client_'.$compact,'담당자',['weact_client'],['read'=>true]),3=>new WP_User(3,'other','다른 담당자',['weact_client'],['read'=>true])];
 foreach([1,2]as$id){accountMeta($id,'_weact_next_account_fixture_run',$run);accountMeta($id,'_weact_next_account_fixture_grant',['version'=>1,'run'=>$run,'actor'=>1,'target'=>2,'expiresAt'=>$expiry]);}
 foreach($GLOBALS['users']as$id=>$u)accountMeta($id,'weactnew_capabilities',array_fill_keys($u->roles,true));
 accountMeta(2,'_weact_client_permissions',['version'=>1,'resources'=>['adopt'=>['view'=>true]],'accounts'=>['create'=>false,'delete'=>false],'opaque'=>['keep'=>true]]);
 if($existing)accountMeta(2,'_weact_client_disabled','0');accountMeta(2,'session_tokens',['synthetic-token'=>['expiration'=>time()+3600]]);accountMeta(2,'_application_passwords',[['password'=>'SYNTHETIC_HASH_ONLY']]);
 $GLOBALS['wpdb']->ledger=['option_id'=>1,'option_value'=>json_encode(['version'=>1,'run'=>$run,'actor'=>1,'target'=>2,'expiresAt'=>$expiry,'receipts'=>[]],JSON_THROW_ON_ERROR)];
 foreach(['WEACT_NEXT_CMS_BRIDGE_ENABLED'=>'1','WEACT_NEXT_CMS_WRITE_SCOPE'=>'fixture','WEACT_DATA_SCOPE'=>'weact-new']as$k=>$v)putenv($k.'='.$v);
 return ['operation'=>'delete','version'=>AccountBridge::snapshot('accounts')['version'],'targetId'=>2,'mutationId'=>'22345678-1234-4234-8234-123456789abc','reauthPassword'=>'SYNTHETIC_PASSWORD'];
}
$input=accountSeed();$policy=get_user_meta(2,'_weact_client_permissions',true);$usersBefore=$users;$out=AccountMutation::apply($input);check(is_array($out));check($out['actorId']===1 && $out['operation']==='delete' && $out['targetId']===2 && $out['mutationId']===$input['mutationId'] && !$out['replayed']);
check(get_user_meta(2,'_weact_client_disabled',false)===['1']);check(get_user_meta(2,'session_tokens',false)===[] && get_user_meta(2,'_application_passwords',false)===[]);check(get_user_meta(2,'_weact_client_permissions',true)===$policy && $users===$usersBefore);check($wpdb->active===0 && $wpdb->commits===1 && $wpdb->writes===4);check($out['version']===AccountBridge::snapshot('accounts')['version']);check(!str_contains(json_encode($out),'SYNTHETIC') && !str_contains($wpdb->ledger['option_value'],'SYNTHETIC'));
$writes=$wpdb->writes;$retry=AccountMutation::apply($input);check(is_array($retry) && $retry['replayed']===true && $retry['version']===$out['version'] && $wpdb->writes===$writes);
$input=accountSeed(false);check(is_array(AccountMutation::apply($input)));check(get_user_meta(2,'_weact_client_disabled',false)===['1']);
foreach(['meta-cas','credential-cas','ledger-cas','read','begin','begin-throw','engine','index','autocommit']as$case){$input=accountSeed();$before=$wpdb->meta;$ledger=$wpdb->ledger;$wpdb->failure=$case;status(AccountMutation::apply($input),in_array($case,['meta-cas','credential-cas','ledger-cas'],true)?409:503);check($wpdb->meta===$before && $wpdb->ledger===$ledger && $wpdb->active===0);}
$input=accountSeed(false);$wpdb->failure='absence';status(AccountMutation::apply($input),409);check($wpdb->active===0 && get_user_meta(2,'session_tokens',false)!==[]);
$input=accountSeed();$wpdb->active=1;status(AccountMutation::apply($input),503);check($wpdb->rollbacks===0 && $wpdb->active===1);
$input=accountSeed();$wpdb->failure='commit';status(AccountMutation::apply($input),503);check($wpdb->commits===1 && $wpdb->active===0 && $wpdb->rollbacks===0 && get_user_meta(2,'_weact_client_disabled',false)===['1']);
$input=accountSeed();$wpdb->failure='postcommit-session';status(AccountMutation::apply($input),401);check($wpdb->commits===1 && $wpdb->rollbacks===0);
$input=accountSeed();$wpdb->failure='postcommit-unknown';status(AccountMutation::apply($input),409);check($wpdb->commits===1 && $wpdb->rollbacks===0);
$input=accountSeed();$sessionManager='CUSTOM_MANAGER';status(AccountMutation::apply($input),503);check($wpdb->writes===0);
$input=accountSeed();putenv('WEACT_NEXT_CMS_WRITE_SCOPE=disabled');status(AccountMutation::apply($input),503);check($wpdb->calls===[]);
$input=accountSeed();$passwordValid=false;status(AccountMutation::apply($input),403);check($wpdb->writes===0);
$input=accountSeed();$users[2]->user_login='customer';status(AccountMutation::apply($input),403);check($wpdb->writes===0);
$input=accountSeed();$input['targetId']=1;status(AccountMutation::apply($input),403);check($wpdb->writes===0);
$input=accountSeed();$users[2]->roles=['weact_client','administrator'];status(AccountMutation::apply($input),403);check($wpdb->writes===0);
$input=accountSeed();foreach($wpdb->meta as&$r)if($r['user_id']===2 && $r['meta_key']==='_weact_client_permissions'){$v=unserialize($r['meta_value']);$v['accounts']['delete']=true;$r['meta_value']=serialize($v);}unset($r);$input['version']=AccountBridge::snapshot('accounts')['version'];status(AccountMutation::apply($input),403);check($wpdb->writes===0);
$input=accountSeed();$input['version']='sha256:'.str_repeat('f',64);status(AccountMutation::apply($input),409);check($wpdb->writes===0);
$input=accountSeed();check(is_array(AccountMutation::apply($input)));$writes=$wpdb->writes;$passwordValid=false;status(AccountMutation::apply($input),403);check($wpdb->writes===$writes);
$input=accountSeed();check(is_array(AccountMutation::apply($input)));$writes=$wpdb->writes;accountMeta(2,'session_tokens',['new'=>'synthetic']);status(AccountMutation::apply($input),409);check($wpdb->writes===$writes);
$input=accountSeed();$passwordHook=static function(){$GLOBALS['users'][1]->allcaps['weact_manage_client_policies']=false;};status(AccountMutation::apply($input),403);check($wpdb->writes===0 && $wpdb->active===0);
// Receipt date is canonical UTC, with a real nonzero calendar year.
$input=accountSeed();check(is_array(AccountMutation::apply($input)));$ledger=json_decode($wpdb->ledger['option_value'],true);$ledger['receipts'][$input['mutationId']]['changedAt']='0000-01-01T00:00:00Z';$wpdb->ledger['option_value']=json_encode($ledger);$writes=$wpdb->writes;status(AccountMutation::apply($input),503);check($wpdb->writes===$writes);
// A native cache/password hook must not silently commit unrelated raw metadata.
$input=accountSeed();accountMeta(2,'unrelated_customer_field','preserved');$before=$wpdb->meta;$passwordHook=static function(){foreach($GLOBALS['wpdb']->meta as&$row)if($row['user_id']===2 && $row['meta_key']==='unrelated_customer_field')$row['meta_value']='changed';unset($row);};status(AccountMutation::apply($input),409);check($wpdb->meta===$before && $wpdb->commits===0 && $wpdb->active===0);
// Create/delete delegation is independent; a client can disable another client.
$input=accountSeed();$users[1]->roles=['weact_client'];$users[1]->allcaps=['read'=>true];accountMeta(1,'_weact_client_permissions',['version'=>1,'resources'=>[],'accounts'=>['create'=>false,'delete'=>true]]);$input['version']=AccountBridge::snapshot('accounts')['version'];$out=AccountMutation::apply($input);check(is_array($out) && $out['operation']==='delete');check(get_user_meta(1,'_weact_client_disabled',false)===[]);
$input=accountSeed();$users[1]->roles=['weact_client'];$users[1]->allcaps=['read'=>true];accountMeta(1,'_weact_client_permissions',['version'=>1,'resources'=>[],'accounts'=>['create'=>true,'delete'=>false]]);$input['version']=AccountBridge::snapshot('accounts')['version'];status(AccountMutation::apply($input),403);check($wpdb->writes===0);
// Ambiguous metadata and grants never reach DML.
foreach(['duplicate-disabled','duplicate-grant','duplicate-session','oversize-raw','bad-grant','expired-owner','bad-ledger','disabled-actor']as$case){
 $input=accountSeed();
 if($case==='duplicate-disabled')accountMeta(2,'_weact_client_disabled','0');
 if($case==='duplicate-grant')accountMeta(2,'_weact_next_account_fixture_grant',get_user_meta(2,'_weact_next_account_fixture_grant',true));
 if($case==='duplicate-session')accountMeta(2,'session_tokens',[]);
 if($case==='oversize-raw')accountMeta(2,'unrelated',str_repeat('x',65537));
 if($case==='bad-grant')foreach($wpdb->meta as&$r)if($r['user_id']===2 && $r['meta_key']==='_weact_next_account_fixture_grant'){$v=unserialize($r['meta_value']);$v['target']=3;$r['meta_value']=serialize($v);}unset($r);
 if($case==='expired-owner'){$v=json_decode($wpdb->ledger['option_value'],true);$v['expiresAt']=time()-1;$wpdb->ledger['option_value']=json_encode($v);}
 if($case==='bad-ledger')$wpdb->ledger['option_value'].=' ';
 if($case==='disabled-actor')accountMeta(1,'_weact_client_disabled','1');
 $caseResult=AccountMutation::apply($input);status($caseResult,$case==='disabled-actor'?401:(in_array($case,['duplicate-grant','bad-grant','expired-owner'],true)?403:503));check($wpdb->writes===0 && $wpdb->active===0);
}
// No native creation is advertised until its independent writer is integrated.
$input=accountSeed();$create=['operation'=>'create','version'=>$input['version'],'login'=>'fixture_user','displayName'=>'담당자','password'=>'SYNTHETIC_NEW_PASSWORD','reauthPassword'=>$input['reauthPassword'],'mutationId'=>$input['mutationId']];status(AccountMutation::apply($create),503);check($wpdb->calls===[] && $wpdb->writes===0);
// Cache cleanup must keep the mutation reentry fence until cleanup completes.
$input=accountSeed();$nested=null;$tried=false;$cacheHook=static function()use($input,&$nested,&$tried){$stack=debug_backtrace(DEBUG_BACKTRACE_IGNORE_ARGS,3);if(!$tried && $GLOBALS['wpdb']->commits===1 && ($stack[2]['function']??null)==='apply'){$tried=true;$nested=AccountMutation::apply($input);}};$out=AccountMutation::apply($input);check(is_array($out));check($tried);status($nested,503);check($wpdb->commits===1);
// A changed global DB object must never strand or roll back another transaction.
$input=accountSeed();$original=$wpdb;$swapped=false;$replacement=new Db;$original->hook=static function($sql,$db)use(&$swapped,$replacement){if(!$swapped && $sql==='SELECT ID,user_login,display_name FROM weactnew_users ORDER BY ID LIMIT 1001 FOR UPDATE'){$swapped=true;$GLOBALS['wpdb']=$replacement;}};status(AccountMutation::apply($input),503);check($swapped && $original->active===0 && $original->rollbacks===1);check($wpdb===$replacement && $replacement->rollbacks===0 && $replacement->writes===0);
check(!function_exists('wp_delete_user'));echo "Client account mutation assertions passed $count\n";
