<?php
declare(strict_types=1);
namespace Weact {final class CmsLogout {public static function session(){if(!$GLOBALS['valid'])return new \WP_Error('AUTH_REQUIRED','',['status'=>401]);return ['actor'=>['id'=>$GLOBALS['sessionActor'],'label'=>'fixture'],'restNonce'=>'nonce12345','expiresAt'=>(time()+3600)*1000];}}final class CmsMutation {public static function enabled(){return$GLOBALS['enabled'];}}}
namespace {
define('ARRAY_A','ARRAY_A');define('LOGGED_IN_COOKIE','synthetic_cookie');
class WP_Error {public function __construct(public string $code,public string $message='',public array $data=[]){}public function get_error_code(){return$this->code;}public function get_error_data(){return$this->data;}}
class WP_User {public array $roles=['weact_client'];public array $allcaps=['read'=>true];public string $user_login='';public int $ID=7;}
class WP_REST_Response {public function __construct(public mixed $data,public int $status=200,public array $headers=[]){}public function header($key,$value){$this->headers[$key]=$value;}}
function get_current_user_id(){return$GLOBALS['actor'];}function clean_user_cache($id){}function wp_cache_delete($id,$group){}function wp_set_current_user($id){$GLOBALS['actor']=$id;}function user_can($user,$cap){return$GLOBALS['read'];}
function get_userdata($id){$u=new WP_User();$u->ID=$id;$u->user_login='nextcms_schedule_'.str_replace('-','',$GLOBALS['run']);$u->allcaps=['read'=>$GLOBALS['read'],'extra'=>$GLOBALS['extra']];return$u;}
function get_user_meta($id,$key,$single=false){$values=$GLOBALS['meta'][$key]??[];return$single?($values[0]??''):$values;}
function wp_verify_nonce($value,$type){return$value==='nonce12345';}function add_action($key,$fn){$GLOBALS['actions'][$key][]=$fn;}function add_filter($key,$fn,$priority=10,$args=1){$GLOBALS['filters'][$key][]=$fn;}function remove_filter($key,$fn,$priority=10){$GLOBALS['filters'][$key]=array_values(array_filter($GLOBALS['filters'][$key]??[],fn($f)=>$f!==$fn));}function register_rest_route($namespace,$route,$options){$GLOBALS['routes'][$route]=$options;}
function update_option($key,$value,$autoload=false){return$GLOBALS['wpdb']->updateOption($key,$value);}function wp_get_environment_type(){return'staging';}
final class ScheduleDb {
 public string $prefix='weactnew_';public string $options='weactnew_options';public string $users='weactnew_users';public string $usermeta='weactnew_usermeta';public string $last_error='';public array $log=[];public array $values=[];public bool $active=false;public ?array $snapshot=null;public string $failure='';public $after=null;
 public function prepare($sql,...$args){foreach($args as$arg)$sql=preg_replace('/%[ds]/',is_int($arg)?(string)$arg:"'".addslashes($arg)."'",$sql,1);return$sql;}
 private function event($sql){$this->last_error='';$this->log[]=$sql;if($this->after)($this->after)($sql);}
 public function query($sql){$this->event($sql);if($sql==='START TRANSACTION'){$this->active=true;$this->snapshot=$this->values;}elseif($sql==='ROLLBACK'){$this->values=$this->snapshot??$this->values;$this->active=false;}elseif($sql==='COMMIT'){$this->active=false;if($this->failure==='commit'){return false;}if($this->failure==='ambiguous')throw new RuntimeException('private lost commit');}return$this->failure==='rollback' && $sql==='ROLLBACK'?false:0;}
 public function get_var($sql){$this->event($sql);if(str_contains($sql,'@@session.in_transaction'))return$this->active?'1':'0';if(str_contains($sql,'ENGINE'))return$this->failure==='engine'?'MyISAM':'InnoDB';throw new RuntimeException('Unexpected variable SQL');}
 public function get_row($sql,$format){$this->event($sql);if($this->failure==='sql')$this->last_error='0';if(str_contains($sql,'FROM '.$this->users))return['ID'=>(string)$GLOBALS['actor']];foreach($this->values as$key=>$value)if(str_contains($sql,"'".$key."'"))return['option_id'=>'1','option_value'=>$value];return null;}
 public function get_results($sql,$format){$this->event($sql);return$this->failure==='meta'?null:[];}
 public function updateOption($key,$value){$this->event('UPDATE OPTION '.$key);if($this->failure==='update'){return false;}$this->values[$key]=$this->failure==='readback'?substr($value,0,-1):$value;return true;}
}
foreach(['CmsBridge','PopupInput','ScheduleInput','ScheduleBridge','ScheduleMutation']as$class)require __DIR__.'/../../wp-content/plugins/weact-core/src/'.$class.'.php';
use Weact\ScheduleBridge as B;use Weact\ScheduleMutation as M;use Weact\CmsBridge as C;
$count=0;function check($ok){++$GLOBALS['count'];if(!$ok)throw new RuntimeException('Schedule assertion '.$GLOBALS['count']);}function status($value,$n){check($value instanceof WP_Error && $value->data['status']===$n);}
function seed(){
 $GLOBALS['run']='12345678-1234-4234-8234-123456789abc';$GLOBALS['actor']=7;$GLOBALS['sessionActor']=7;$GLOBALS['valid']=true;$GLOBALS['enabled']=true;$GLOBALS['read']=true;$GLOBALS['extra']=false;$_COOKIE[LOGGED_IN_COOKIE]='fixture';$GLOBALS['actions']=[];$GLOBALS['routes']=[];$GLOBALS['filters']=[];
 putenv('WEACT_DATA_SCOPE=weact-new');putenv('WEACT_NEXT_CMS_BRIDGE_ENABLED=1');$run=$GLOBALS['run'];$expiry=time()+3600;$GLOBALS['meta']=['_weact_client_permissions'=>[['version'=>1,'resources'=>['schedules'=>['view'=>true,'create'=>true,'edit'=>true]]]],'_weact_next_schedule_fixture_run'=>[$run],'_weact_next_schedule_fixture_grant'=>[['version'=>1,'run'=>$run,'expiresAt'=>$expiry]]];
 $GLOBALS['wpdb']=new ScheduleDb();$GLOBALS['wpdb']->values[M::optionName($run)]=json_encode(['run'=>$run,'actor'=>7,'expiresAt'=>$expiry,'revision'=>0,'items'=>[],'receipts'=>[]],JSON_THROW_ON_ERROR);
 return['id'=>null,'version'=>null,'mutationId'=>'22345678-1234-4234-8234-123456789abc','title'=>' 공지 ','description'=>"안내\r\n둘째",'startsAt'=>'2026-10-10T00:00:00Z','endsAt'=>'2026-10-11T00:00:00Z','location'=>' 행사 장소 ','detailsUrl'=>'/?view=donate','publication'=>'enabled'];
}
$input=seed();check(C::managementPermission('schedules','view')===true);status(C::managementPermission('about','view'),403);
check(B::session()['actor']['id']===7);$page=B::listing();check($page['items']===[] && $page['operations']===['view'=>true,'create'=>true,'edit'=>true,'stop'=>true]);
$GLOBALS['enabled']=false;$page=B::listing();check($page['operations']===['view'=>true,'create'=>false,'edit'=>false,'stop'=>false]);status(M::save($input),503);$GLOBALS['enabled']=true;
$record=M::save($input);check(is_array($record) && Weact\ScheduleInput::record($record) && $record['id']===$input['mutationId'] && $record['version']===1 && $record['title']==='공지' && $record['description']==="안내\n둘째");check(!$wpdb->active);check(B::listing()['items']===[$record]);
$before=$wpdb->values;$wpdb->log=[];check(M::save($input)===$record);check($wpdb->values===$before && !array_filter($wpdb->log,fn($sql)=>str_starts_with($sql,'UPDATE') || $sql==='COMMIT'));
status(M::save(array_replace($input,['title'=>'다른 입력'])),409);check($wpdb->values===$before);
$update=array_replace($input,['id'=>$record['id'],'version'=>1,'mutationId'=>'32345678-1234-4234-8234-123456789abc','publication'=>'stopped']);$saved=M::save($update);check(is_array($saved) && $saved['version']===2 && $saved['publication']==='stopped');status(M::save($input),409);check(M::save($update)===$saved);
status(M::save(array_replace($update,['mutationId'=>'42345678-1234-4234-8234-123456789abc'])),409);
foreach(['valid','disabled','read','policy','marker','grant','expiry','actor']as$kind){$input=seed();if($kind==='valid')$valid=false;elseif($kind==='read')$read=false;elseif($kind==='actor')$sessionActor=8;elseif($kind==='disabled')$meta['_weact_client_disabled']=['1'];elseif($kind==='policy')$meta['_weact_client_permissions'][0]['resources']['schedules']['view']=false;elseif($kind==='marker')$meta['_weact_next_schedule_fixture_run']=[];elseif($kind==='grant')$meta['_weact_next_schedule_fixture_grant'][0]['version']=2;else$meta['_weact_next_schedule_fixture_grant'][0]['expiresAt']=time()-1;
 status(B::listing(),in_array($kind,['valid','disabled'])?401:403);status(M::save($input),in_array($kind,['valid','disabled'])?401:403);}
foreach(['create','edit']as$op){$input=seed();$meta['_weact_client_permissions'][0]['resources']['schedules'][$op]=false;check(B::listing()['operations'][$op]===false);if($op==='create')status(M::save($input),403);}
foreach(['update','readback','engine','commit','ambiguous']as$failure){$input=seed();$before=$wpdb->values;$wpdb->failure=$failure;status(M::save($input),503);if(!in_array($failure,['commit','ambiguous']))check($wpdb->values===$before);else check($wpdb->values!==$before);check(!$wpdb->active);}
$input=seed();$wpdb->active=true;status(M::save($input),503);check($wpdb->active);
foreach(['sql','meta']as$failure){$input=seed();$wpdb->failure=$failure;status(M::save($input),503);check(!$wpdb->active);}
foreach(['valid','disabled','policy','grant','caps','cookie','scope','transaction']as$kind){$input=seed();$before=$wpdb->values;$fired=false;$wpdb->after=static function($sql)use($kind,&$fired){if(!$fired && str_starts_with($sql,'UPDATE OPTION')){$fired=true;if($kind==='valid')$GLOBALS['valid']=false;elseif($kind==='disabled')$GLOBALS['meta']['_weact_client_disabled']=['1'];elseif($kind==='policy')$GLOBALS['meta']['_weact_client_permissions'][0]['resources']['schedules']['edit']=false;elseif($kind==='grant')$GLOBALS['meta']['_weact_next_schedule_fixture_grant'][0]['expiresAt']=1;elseif($kind==='caps')$GLOBALS['extra']=true;elseif($kind==='cookie')$_COOKIE[LOGGED_IN_COOKIE]='rotated';elseif($kind==='scope')$GLOBALS['enabled']=false;else$GLOBALS['wpdb']->active=false;}};
 status(M::save($input),match($kind){'valid','disabled'=>401,'scope','transaction'=>503,default=>403});check($wpdb->values===$before);}
$input=seed();$wpdb->failure='rollback';$wpdb->after=static function($sql){if(str_starts_with($sql,'UPDATE OPTION'))$GLOBALS['valid']=false;};status(M::save($input),503);
$input=seed();$record=M::save($input);$locks=array_values(array_filter($wpdb->log,fn($sql)=>str_ends_with($sql,' FOR UPDATE')));check(str_contains($locks[0],$wpdb->users) && str_contains($locks[1],$wpdb->usermeta) && str_contains($locks[2],$wpdb->options));
// Menu/marker isolation and deterministic list ordering never rewrite the ledger.
status(C::managementPermission('popups','view'),403);$key=M::optionName($run);$ledger=json_decode($wpdb->values[$key],true);
$later=array_replace($record,['id'=>'42345678-1234-4234-8234-123456789abc','startsAt'=>'2027-01-01T00:00:00Z','endsAt'=>'2030-01-01T00:00:00Z']);
$unknown=array_replace($record,['id'=>'52345678-1234-4234-8234-123456789abc','startsAt'=>null,'endsAt'=>null,'publication'=>'draft']);
$sameTime=array_replace($record,['id'=>'12345678-1234-4234-8234-123456789abc']);$ledger['items']=[$unknown,$later,$record,$sameTime];$wpdb->values[$key]=json_encode($ledger,JSON_THROW_ON_ERROR);$raw=$wpdb->values[$key];
check(array_column(B::listing()['items'],'id')===[$sameTime['id'],$record['id'],$later['id'],$unknown['id']]);check($wpdb->values[$key]===$raw);
$meta['_weact_client_permissions'][0]['resources']=['popups'=>['view'=>true,'create'=>true,'edit'=>true]];status(B::listing(),403);
$input=seed();$meta['_weact_next_schedule_fixture_grant'][0]['run']='22345678-1234-4234-8234-123456789abc';status(B::listing(),403);
$input=seed();$meta['_weact_next_schedule_fixture_run'][]=$run;status(B::listing(),403);
$input=seed();$wpdb->after=static function($sql){if(str_contains($sql,'option_value'))$GLOBALS['meta']['_weact_client_permissions'][0]['resources']['schedules']['view']=false;};status(B::listing(),403);
$input=seed();$record=M::save($input);
$ledger=json_decode($wpdb->values[M::optionName($run)],true);$base=$ledger;
foreach(['missing','foreign','extra','duplicate','float','record','receipts','bytes','expiry']as$kind){$input=seed();$key=M::optionName($run);$ledger=json_decode($wpdb->values[$key],true);
 if($kind==='missing')unset($wpdb->values[$key]);elseif($kind==='bytes')$wpdb->values[$key]=str_repeat('x',1048577);elseif($kind==='duplicate')$wpdb->values[$key]=substr($wpdb->values[$key],0,-1).',"revision":1}';
 else{if($kind==='foreign')$ledger['run']='22345678-1234-4234-8234-123456789abc';elseif($kind==='extra')$ledger['private']='x';elseif($kind==='float')$ledger['revision']=1.5;elseif($kind==='record')$ledger['items']=[['id'=>$run]];elseif($kind==='receipts')$ledger['receipts']=['invalid'=>[]];else$ledger['expiresAt']=1;$wpdb->values[$key]=json_encode($ledger,JSON_THROW_ON_ERROR);}
 status(B::listing(),in_array($kind,['missing','expiry'])?403:503);}
$input=seed();$record=M::save($input);$key=M::optionName($run);$ledger=json_decode($wpdb->values[$key],true);$ledger['items']=[];
for($i=0;$i<100;$i++)$ledger['items'][]=array_replace($record,['id'=>sprintf('%08x',$i).'-1234-4234-8234-123456789abc']);$ledger['receipts']=[];$wpdb->values[$key]=json_encode($ledger,JSON_THROW_ON_ERROR);status(M::save(array_replace($input,['mutationId'=>'42345678-1234-4234-8234-123456789abc'])),400);
$input=seed();$record=M::save($input);$key=M::optionName($run);$ledger=json_decode($wpdb->values[$key],true);$receipt=current($ledger['receipts']);
for($i=0;$i<499;$i++)$ledger['receipts'][sprintf('%08x',$i).'-1234-4234-8234-123456789abc']=$receipt;$wpdb->values[$key]=json_encode($ledger,JSON_THROW_ON_ERROR);check(M::save($input)===$record);status(M::save(array_replace($input,['mutationId'=>'42345678-1234-4234-8234-123456789abc'])),503);
$input=seed();putenv('WEACT_DATA_SCOPE=customer');status(B::listing(),503);$input=seed();$wpdb->prefix='customer_';status(B::listing(),503);
$input=seed();status(B::listing(['q'=>'bad']),400);putenv('WEACT_NEXT_CMS_BRIDGE_ENABLED=0');B::register();check($actions===[]);putenv('WEACT_NEXT_CMS_BRIDGE_ENABLED=1');B::register();check(isset($actions['admin_post_weact_schedule_session'],$actions['admin_post_nopriv_weact_schedule_session']));foreach($actions['rest_api_init']as$fn)$fn();check(count($routes)===2);
$request=new class {public string $method='GET';public array $query=[];public string $body='{}';public function get_method(){return$this->method;}public function get_query_params(){return$this->query;}public function get_body(){return$this->body;}public function get_header($key){return$key==='content-type'?'application/json':'nonce12345';}public function get_route(){return'/weact/v1/next-cms/schedules';}};
check(($routes['/next-cms/schedules']['callback'])($request)->status===200);$request->method='HEAD';$n=count($wpdb->log);check(($routes['/next-cms/schedules']['callback'])($request)->status===405 && count($wpdb->log)===$n);$request->method='POST';$request->body=json_encode($input,JSON_THROW_ON_ERROR);check(($routes['/next-cms/schedules/save']['callback'])($request)->status===200);
$response=new WP_REST_Response([],403);foreach($filters['rest_post_dispatch']as$fn)$response=$fn($response,null,$request);check($response->headers===['Cache-Control'=>'private, no-store','Vary'=>'Cookie','X-Content-Type-Options'=>'nosniff']);
echo 'Native schedules '.$count.' assertions passed'.PHP_EOL;
}
