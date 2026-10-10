<?php
declare(strict_types=1);
namespace Weact {
    final class DomainAnimalBridge {
        public static function session(): array|\WP_Error {
            if($GLOBALS['deny'])return new \WP_Error('AUTH_REQUIRED','',['status'=>401]);
            return ['actor'=>['id'=>$GLOBALS['actor'],'label'=>'fixture'],'expiresAt'=>time()*1000+60000,'restNonce'=>'private'];
        }
        public static function menuPermission(string $operation): true|\WP_Error {
            $GLOBALS['menuCalls'][]=$operation;
            if($GLOBALS['menuUnavailable'])return new \WP_Error('SOURCE_UNAVAILABLE','',['status'=>503]);
            if($GLOBALS['menuDenied'] || ($GLOBALS['menuRevokeAt']>0&&count($GLOBALS['menuCalls'])>=$GLOBALS['menuRevokeAt']))return new \WP_Error('FORBIDDEN','',['status'=>403]);
            return true;
        }
        public static function permission($request): true|\WP_Error {return true;}
        public static function detail(string $id): array|\WP_Error {
            $row=(new Repository($GLOBALS['wpdb']))->get($id);
            return ['id'=>$id,'name'=>$row['name'],'adoption'=>$row['adoption_status'],'application'=>$row['application_status'],'version'=>$row['version'],'canEdit'=>class_exists(DomainAnimalMutation::class)&&DomainAnimalMutation::editable($row),'canChangeState'=>DomainAnimalStateMutation::editable($row)];
        }
    }
}
namespace {
define('ARRAY_A','ARRAY_A');define('LOGGED_IN_COOKIE','synthetic_logged_in');
class WP_Error {
    public function __construct(private string $code,private string $message='',private array $data=[]){}
    public function get_error_code(): string{return $this->code;}
    public function get_error_data(): array{return $this->data;}
}
class WP_REST_Response {public function __construct(public array $data,public int $status,public array $headers){}}
class WP_User {public array $roles=['weact_operator'];public array $allcaps=['weact_manage'=>true];public string $user_login='';}
function wp_get_environment_type(){return $GLOBALS['environment'];}
function get_current_user_id(){return $GLOBALS['actor'];}
function get_userdata($id){$u=new WP_User();$u->user_login=$GLOBALS['fixtureLogin']??'nextcms_animal_state_'.str_replace('-','',$GLOBALS['run']);return $u;}
function get_user_meta($id,$key,$single=false){$values=$GLOBALS['meta'][$key]??[];return $single?($values[0]??''):$values;}
function clean_user_cache($id){}
function wp_cache_delete($key,$group){}
function weact_role(){return 'operator';}
function add_action($hook,$callback){$GLOBALS['registeredActions'][]=[$hook,$callback];}
function register_rest_route($namespace,$path,$config){$GLOBALS['registeredRoutes'][]=[$namespace,$path,$config];}
function add_filter(...$args){}
function remove_filter(...$args){}
function wp_generate_uuid4(){return '11111111-1111-4111-8111-111111111111';}
foreach(['Animal','Policy','ExternalVideo','Repository']as$class)require_once __DIR__.'/../../wp-content/plugins/weact-core/src/'.$class.'.php';
if(!is_file(__DIR__.'/../../wp-content/plugins/weact-core/src/DomainAnimalStateMutation.php')){echo "FAIL native state writer missing\n";exit(1);}
require_once __DIR__.'/../../wp-content/plugins/weact-core/src/DomainAnimalStateInput.php';
require_once __DIR__.'/../../wp-content/plugins/weact-core/src/DomainAnimalStateMutation.php';
if(!class_exists(Weact\DomainAnimalStateMutation::class)){echo "FAIL native state writer missing\n";exit(1);}
require_once __DIR__.'/../../wp-content/plugins/weact-core/src/DomainAnimalMutationInput.php';require_once __DIR__.'/../../wp-content/plugins/weact-core/src/DomainAnimalMutation.php';

final class StateDb {
    public string $prefix='weactnew_';public string $options='weactnew_options';public string $users='weactnew_users';public string $usermeta='weactnew_usermeta';
    public string $last_error='';public array $row=[];public array $optionsRows=[];public array $relations=[];public array $log=[];
    public bool $active=false;public ?array $snapshot=null;public int $insert_id=1;public string $failure='';public int $guardCalls=0;
    public function prepare($sql,...$args){foreach($args as$arg)$sql=preg_replace('/%[ds]/',is_int($arg)?(string)$arg:"'".addslashes($arg)."'",$sql,1);return$sql;}
    public function query($sql){
        $this->last_error='';$this->log[]=$sql;
        if($sql==='START TRANSACTION'){$this->active=true;$this->snapshot=[$this->row,$this->optionsRows,$this->relations];if($this->failure==='startThrowActive')throw new RuntimeException('PRIVATE START');return$this->failure==='startFalseActive'?false:0;}
        if($sql==='ROLLBACK'){if($this->snapshot)[$this->row,$this->optionsRows,$this->relations]=$this->snapshot;$this->active=false;$this->snapshot=null;return $this->failure==='rollback'?false:0;}
        if($sql==='COMMIT'){
            if($this->failure==='commit')return false;
            $this->active=false;$this->snapshot=null;
            if($this->failure==='commitLost')throw new RuntimeException('lost commit reply');
            if($this->failure==='postAuth')$GLOBALS['deny']=true;
            if($this->failure==='postMenu')$GLOBALS['menuDenied']=true;
            if($this->failure==='postGrant')$GLOBALS['meta']['_weact_next_animal_state_grant']=[];
            return 0;
        }
        return 0;
    }
    public function get_var($sql){
        $this->last_error='';
        if(str_contains($sql,'in_transaction')){$this->guardCalls++;if($this->failure==='lostTransaction' && $this->guardCalls>4)$this->active=false;return $this->active?'1':'0';}
        if(str_contains($sql,'SELECT ENGINE'))return $this->failure==='engine'?'MyISAM':'InnoDB';
        if(str_contains($sql,'species WHERE'))return 1;
        return null;
    }
    public function get_row($sql,$format=ARRAY_A){
        $this->last_error='';
        if(str_contains($sql,'SELECT a.*')){if($this->failure==='lockedMenu'&&str_contains($sql,'FOR UPDATE'))$GLOBALS['menuDenied']=true;return $this->row;}
        if(str_contains($sql,'option_name=')){
            preg_match("/option_name='([^']+)'/",$sql,$m);return isset($this->optionsRows[$m[1]])?['option_id'=>1,'option_value'=>$this->optionsRows[$m[1]]]:null;
        }
        return null;
    }
    public function get_results($sql,$format=ARRAY_A){
        $this->last_error='';
        foreach($this->relations as$table=>$rows)if(str_contains($sql,'weact_'.$table))return $rows;
        return [];
    }
    public function update($table,$data,$where){
        $this->last_error='';$this->log[]='UPDATE '.$table;
        if($table===$this->options){if($this->failure==='receipt')return false;$this->optionsRows[$where['option_name']]=$data['option_value'];if($this->failure==='receiptMenu')$GLOBALS['menuDenied']=true;return 1;}
        if($this->failure==='dml')return false;
        $this->row=array_replace($this->row,$data);$this->row['species_code']='dog';
        foreach(['id','species_id','version','age_observed_months']as$key)if($this->row[$key]!==null)$this->row[$key]=(int)$this->row[$key];
        $this->row['is_hall_of_fame']=(bool)$this->row['is_hall_of_fame'];
        if($this->failure==='preservation')$this->row['sex']='female';
        if($this->failure==='lateMenu')$GLOBALS['menuDenied']=true;
        if($this->failure==='lateGrant')$GLOBALS['meta']['_weact_next_animal_state_grant']=[];
        if($this->failure==='lateCookie')$_COOKIE[LOGGED_IN_COOKIE]='different';
        return 1;
    }
    public function insert($table,$data){if($table!==$this->prefix.'weact_animal_state_events')throw new RuntimeException('Unexpected INSERT');$this->log[]='INSERT '.$table;$this->insert_id++;$data=['id'=>$this->insert_id]+$data;if($this->failure==='eventTamper')$data['reason']='tampered';if($this->failure==='eventTimestampTamper'){$data['occurred_at']='2026-02-30 00:00:00.000000';$this->row[$data['axis'].'_changed_at']=$data['occurred_at'];}$this->relations['animal_state_events'][]=$data;return$this->failure==='eventInsert'?false:1;}
    public function delete($table,$where){throw new RuntimeException('Unexpected DELETE');}
}
$assertions=0;
function check($condition,$name){global $assertions;$assertions++;if(!$condition){echo "FAIL $name\n";exit(1);}}
function fixture(){
    global $wpdb,$run,$actor,$deny,$meta,$environment,$id;
    unset($GLOBALS['fixtureLogin']);$_COOKIE[LOGGED_IN_COOKIE]='synthetic-cookie';$GLOBALS['menuDenied']=false;$GLOBALS['menuUnavailable']=false;$GLOBALS['menuRevokeAt']=0;$GLOBALS['menuCalls']=[];$environment='staging';$run='22222222-2222-4222-8222-222222222222';$id='33333333-3333-4333-8333-333333333333';$actor=77;$deny=false;
    putenv('WEACT_NEXT_CMS_BRIDGE_ENABLED=1');putenv('WEACT_NEXT_CMS_WRITE_SCOPE=fixture');putenv('WEACT_DATA_SCOPE=weact-new');
    $wpdb=new StateDb();$now=new DateTimeImmutable('2026-10-01',new DateTimeZone('UTC'));
    $wpdb->row=Weact\Animal::normalize(['public_id'=>$id,'slug'=>'nextcms-state-'.str_replace('-','',$run),'name'=>'합성 이름','species_code'=>'dog','sex'=>'unknown'],$now);
    $wpdb->row=array_replace($wpdb->row,['id'=>1,'species_id'=>1,'version'=>1,'updated_at'=>$now->format('Y-m-d H:i:s.u'),'created_at'=>$now->format('Y-m-d H:i:s.u'),'deleted_at'=>null]);
    foreach(['protection_changed_at','adoption_changed_at','application_changed_at','publication_changed_at']as$key)$wpdb->row[$key]=$now->format('Y-m-d H:i:s.u');
    $baseline=$wpdb->row;unset($baseline['adoption_status'],$baseline['application_status'],$baseline['adoption_changed_at'],$baseline['application_changed_at'],$baseline['version'],$baseline['updated_at']);ksort($baseline);
    $ledger=['id'=>$id,'run'=>$run,'actor'=>$actor,'expiresAt'=>time()+600,'invariantHash'=>hash('sha256',serialize($baseline)),'receipts'=>[]];
    $wpdb->optionsRows[Weact\DomainAnimalStateMutation::optionName($id)]=json_encode($ledger,JSON_THROW_ON_ERROR);
    $meta=['_weact_next_animal_state_fixture_run'=>[$run],'_weact_next_animal_state_grant'=>[['id'=>$id,'run'=>$run,'expiresAt'=>$ledger['expiresAt'],'axes'=>['adoption','application']]]];
    return ['version'=>1,'axis'=>'application','value'=>'open','reason'=>'합성 시험 사유','mutationId'=>'44444444-4444-4444-8444-444444444444'];
}
function code($value,$expected){check($value instanceof WP_Error && $value->get_error_code()===$expected,'fixed error '.$expected);}
$input=fixture();$stateOption=$wpdb->optionsRows[Weact\DomainAnimalStateMutation::optionName($id)];unset($wpdb->optionsRows[Weact\DomainAnimalStateMutation::optionName($id)]);$wpdb->optionsRows['weact_next_animal_'.str_replace('-','',$id)]='existing-name-owner';Weact\DomainAnimalStateMutation::guard($id);check(true,'name-only owners keep original writer');unset($wpdb->optionsRows['weact_next_animal_'.str_replace('-','',$id)]);$wpdb->optionsRows[Weact\DomainAnimalStateMutation::optionName($id)]=$stateOption;
$input=fixture();check(Weact\DomainAnimalStateMutation::editable($wpdb->row)===['adoption'=>true,'application'=>true],'owned state rights');
try{(new Weact\Repository($wpdb))->save(['public_id'=>$id,'application_status'=>'open'],'operator','wp:77',1,'우회');check(false,'native bypass denied');}catch(DomainException $e){}
check($wpdb->row['version']===1,'bypass rollback');
$wpdb->log=[];$before=$wpdb->row;$out=Weact\DomainAnimalStateMutation::apply($id,$input);
check(is_array($out)&&$out['version']===2&&$out['application']==='open'&&$out['canEdit']===false,'application state saved');
$immutable=$wpdb->row;foreach(['adoption_status','application_status','adoption_changed_at','application_changed_at','version','updated_at']as$k)unset($immutable[$k],$before[$k]);check($immutable===$before,'nonstate fields preserved');
check(count($wpdb->relations['animal_state_events'])===1,'single event');$event=$wpdb->relations['animal_state_events'][0];check($event['axis']==='application'&&$event['reason']===$input['reason']&&$event['old_value']==='closed'&&$event['new_value']==='open'&&$event['actor_ref']==='wp:77','exact event');
$snapshot=[$wpdb->row,$wpdb->optionsRows,$wpdb->relations];$wpdb->log=[];$out=Weact\DomainAnimalStateMutation::apply($id,$input);check(is_array($out)&&$out['version']===2,'same receipt replay');check([$wpdb->row,$wpdb->optionsRows,$wpdb->relations]===$snapshot,'replay unchanged');check(!array_filter($wpdb->log,fn($q)=>preg_match('/^(UPDATE|INSERT|DELETE|COMMIT)/',$q)),'replay0DML');
code(Weact\DomainAnimalStateMutation::apply($id,array_replace($input,['reason'=>'다른 이유'])),'CONFLICT');
code(Weact\DomainAnimalStateMutation::apply($id,array_replace($input,['mutationId'=>'55555555-5555-4555-8555-555555555555'])),'CONFLICT');
// adoption closes a currently open application in the same transaction.
$input=fixture();$wpdb->row['application_status']='open';$out=Weact\DomainAnimalStateMutation::apply($id,array_replace($input,['axis'=>'adoption','value'=>'adopted']));check(is_array($out)&&$out['version']===2&&$out['adoption']==='adopted'&&$out['application']==='closed','adoption cascade');check(count($wpdb->relations['animal_state_events'])===2,'two atomic events');check($wpdb->relations['animal_state_events'][0]['occurred_at']===$wpdb->relations['animal_state_events'][1]['occurred_at'],'cascade timestamps same');
// Invalid no-op never increments a version or writes a receipt/history.
foreach([['application','closed'],['adoption','available']]as[$axis,$value]){$input=fixture();$snapshot=[$wpdb->row,$wpdb->optionsRows,$wpdb->relations];code(Weact\DomainAnimalStateMutation::apply($id,array_replace($input,['axis'=>$axis,'value'=>$value])),'INVALID_TRANSITION');check([$wpdb->row,$wpdb->optionsRows,$wpdb->relations]===$snapshot,'no-op rollback');}
$input=fixture();$wpdb->row['adoption_status']='adopted';code(Weact\DomainAnimalStateMutation::apply($id,$input),'INVALID_TRANSITION');check($wpdb->row['version']===1,'adopted open no-op rejected');
foreach([['protection','deceased'],['publication','published']]as[$axis,$value]){$input=fixture();code(Weact\DomainAnimalStateMutation::apply($id,array_replace($input,['axis'=>$axis,'value'=>$value])),'FORBIDDEN');check($wpdb->row['version']===1,'unsupported grant cannot write');}
foreach(['startFalseActive','startThrowActive','receipt','dml','preservation','eventTamper','eventTimestampTamper','eventInsert','lateGrant','lateCookie','engine','lostTransaction','commit']as$failure){$input=fixture();$snapshot=[$wpdb->row,$wpdb->optionsRows,$wpdb->relations];$wpdb->failure=$failure;$out=Weact\DomainAnimalStateMutation::apply($id,$input);check($out instanceof WP_Error,'failure denied '.$failure);check([$wpdb->row,$wpdb->optionsRows,$wpdb->relations]===$snapshot,'failure atomic rollback '.$failure);check(!$wpdb->active,'closed failure '.$failure);}
$input=fixture();$wpdb->failure='commitLost';code(Weact\DomainAnimalStateMutation::apply($id,$input),'SOURCE_UNAVAILABLE');check($wpdb->row['version']===2,'ambiguous commit no compensation');$wpdb->failure='';check(is_array(Weact\DomainAnimalStateMutation::apply($id,$input)),'retry committed receipt');
$input=fixture();$wpdb->failure='postAuth';code(Weact\DomainAnimalStateMutation::apply($id,$input),'AUTH_REQUIRED');check($wpdb->row['version']===2,'postcommit auth deny no compensation');
foreach(['disabled','expired','duplicate','malformed','wrongActor','coOwner']as$case){$input=fixture();if($case==='disabled')putenv('WEACT_NEXT_CMS_WRITE_SCOPE=disabled');if($case==='expired')$meta['_weact_next_animal_state_grant'][0]['expiresAt']=time()-1;if($case==='duplicate')$meta['_weact_next_animal_state_grant'][]=$meta['_weact_next_animal_state_grant'][0];if($case==='malformed')$wpdb->optionsRows[Weact\DomainAnimalStateMutation::optionName($id)]='broken';if($case==='wrongActor')$actor=88;if($case==='coOwner')$wpdb->optionsRows['weact_next_animal_'.str_replace('-','',$id)]='broken';
 check(Weact\DomainAnimalStateMutation::editable($wpdb->row)===['adoption'=>false,'application'=>false],'rights failclosed '.$case);check(Weact\DomainAnimalStateMutation::apply($id,$input) instanceof WP_Error,'write failclosed '.$case);try{Weact\DomainAnimalStateMutation::guard($id);check(false,'guard active '.$case);}catch(DomainException $e){}check($wpdb->row['version']===1,'no changes '.$case);putenv('WEACT_NEXT_CMS_WRITE_SCOPE=disabled');$snapshot=[$wpdb->row,$wpdb->optionsRows,$wpdb->relations];try{(new Weact\Repository($wpdb))->save(['public_id'=>$id,'application_status'=>'open'],'operator','wp:77',1,'우회');check(false,'disabled native bypass '.$case);}catch(DomainException $e){}check([$wpdb->row,$wpdb->optionsRows,$wpdb->relations]===$snapshot,'disabled bypass conserved '.$case);}
// Capacity and exact receipt conservation are independent of current state text.
foreach([100,101]as$count){$input=fixture();$option=Weact\DomainAnimalStateMutation::optionName($id);$ledger=json_decode($wpdb->optionsRows[$option],true);for($i=1;$i<=$count;$i++)$ledger['receipts'][sprintf('a%07x-1111-4111-8111-111111111111',$i)]=['actor'=>77,'requestHash'=>str_repeat('a',64),'afterVersion'=>2,'snapshotHash'=>str_repeat('b',64),'relationsHash'=>str_repeat('c',64)];$wpdb->optionsRows[$option]=json_encode($ledger);code(Weact\DomainAnimalStateMutation::apply($id,$input),'SOURCE_UNAVAILABLE');check($wpdb->row['version']===1,'receipt bounded');}
$input=fixture();$out=Weact\DomainAnimalStateMutation::apply($id,$input);$wpdb->relations['animal_state_events'][0]['reason']='changed externally';code(Weact\DomainAnimalStateMutation::apply($id,$input),'CONFLICT');
$input=fixture();$out=Weact\DomainAnimalStateMutation::apply($id,$input);$out=Weact\DomainAnimalStateMutation::apply($id,['version'=>2,'axis'=>'application','value'=>'under_review','reason'=>'다음 상태','mutationId'=>'55555555-5555-4555-8555-555555555555']);check(is_array($out)&&$out['version']===3,'next state CAS');code(Weact\DomainAnimalStateMutation::apply($id,$input),'CONFLICT');
$input=fixture();$input['reason']="\t \u{00a0} \r\n";$out=Weact\DomainAnimalStateMutation::apply($id,$input);check(is_array($out)&&$wpdb->relations['animal_state_events'][0]['reason']==="\u{00a0}",'native reason normalization same');
$input=fixture();$wpdb->relations['animal_media']=[['animal_id'=>1,'asset_id'=>9,'position'=>2,'alt_text'=>'합성 ALT']];$wpdb->relations['media_assets']=[['id'=>9,'rights_status'=>'authorized','processing_status'=>'ready']];$wpdb->relations['external_links']=[['id'=>10,'animal_id'=>1,'url'=>'https://example.invalid/fixture','position'=>0]];$preserved=$wpdb->relations;check(is_array(Weact\DomainAnimalStateMutation::apply($id,$input)),'related records retained');foreach($preserved as$table=>$rows)check($wpdb->relations[$table]===$rows,'exact unchanged relation '.$table);
$input=fixture();$wpdb->active=true;code(Weact\DomainAnimalStateMutation::apply($id,$input),'SOURCE_UNAVAILABLE');check($wpdb->active&&!in_array('ROLLBACK',$wpdb->log,true),'inherited transaction untouched');
$input=fixture();$wpdb->failure='postGrant';code(Weact\DomainAnimalStateMutation::apply($id,$input),'FORBIDDEN');check($wpdb->row['version']===2,'postcommit grant denial no compensation');
$registeredActions=[];$registeredRoutes=[];putenv('WEACT_NEXT_CMS_BRIDGE_ENABLED=0');Weact\DomainAnimalStateMutation::register();check($registeredActions===[],'registration disabled');putenv('WEACT_NEXT_CMS_BRIDGE_ENABLED=1');Weact\DomainAnimalStateMutation::register();check(count($registeredActions)===1&&$registeredActions[0][0]==='rest_api_init','native register');$registeredActions[0][1]();check(count($registeredRoutes)===1,'one state route');[$ns,$route,$config]=$registeredRoutes[0];check($ns==='weact/v1'&&$route==='/next-cms/animals/(?P<uuid>[a-f0-9-]{36})/state'&&$config['methods']==='POST'&&$config['permission_callback']===[Weact\DomainAnimalBridge::class,'permission'],'fixed native POST authority');
$request=new class {public string $method='POST';public array $query=[];public string $type='application/json';public string $body='';public function get_method(){return$this->method;}public function get_query_params(){return$this->query;}public function get_header($key){return$this->type;}public function get_body(){return$this->body;}public function get_url_params(){return['uuid'=>$GLOBALS['id']];}};
$input=fixture();$request->body=json_encode($input);$out=$config['callback']($request);check($out instanceof WP_REST_Response&&$out->status===200&&$out->headers===['Cache-Control'=>'private, no-store','Vary'=>'Cookie','X-Content-Type-Options'=>'nosniff'],'private response');
foreach(['method','query','type','duplicate','claimedActor']as$case){$input=fixture();$request->method=$case==='method'?'GET':'POST';$request->query=$case==='query'?['actor'=>77]:[];$request->type=$case==='type'?'text/plain':'application/json';$request->body=$case==='duplicate'?str_replace('"version":1','"version":1,"version":1',json_encode($input)):json_encode($case==='claimedActor'?$input+['actor'=>77]:$input);code($config['callback']($request),'INVALID_REQUEST');check($wpdb->row['version']===1,'request failed before writing '.$case);}
$input=fixture();$wpdb->failure='rollback';code(Weact\DomainAnimalStateMutation::apply($id,array_replace($input,['value'=>'closed'])),'SOURCE_UNAVAILABLE');
// Both controlled classes load in native core: name-only fixture stays usable.
$input=fixture();unset($wpdb->optionsRows[Weact\DomainAnimalStateMutation::optionName($id)]);$wpdb->row['slug']='nextcms-name-'.str_replace('-','',$run);$GLOBALS['fixtureLogin']='nextcms_animal_'.str_replace('-','',$run);$immutable=$wpdb->row;unset($immutable['name'],$immutable['version'],$immutable['updated_at']);ksort($immutable);$expiry=time()+600;$wpdb->optionsRows[Weact\DomainAnimalMutation::optionName($id)]=json_encode(['id'=>$id,'run'=>$run,'actor'=>77,'expiresAt'=>$expiry,'invariantHash'=>hash('sha256',serialize($immutable)),'receipts'=>[]]);$meta=['_weact_next_animal_fixture_run'=>[$run],'_weact_next_animal_name_grant'=>[['id'=>$id,'run'=>$run,'expiresAt'=>$expiry,'canEdit'=>true]]];$out=Weact\DomainAnimalMutation::apply($id,['version'=>1,'name'=>'이름만 수정','mutationId'=>$input['mutationId']]);check(is_array($out)&&$out['name']==='이름만 수정'&&$out['version']===2&&$out['canEdit']===true,'original name writer with state class loaded');$wpdb->optionsRows[Weact\DomainAnimalStateMutation::optionName($id)]='broken';$snapshot=[$wpdb->row,$wpdb->optionsRows,$wpdb->relations];code(Weact\DomainAnimalMutation::apply($id,['version'=>2,'name'=>'동시 소유 쓰기','mutationId'=>'55555555-5555-4555-8555-555555555555']),'SOURCE_UNAVAILABLE');check([$wpdb->row,$wpdb->optionsRows,$wpdb->relations]===$snapshot,'dual owner name write conserved');
// Menu edit permission is independent of fixture grants and checked at every authority fence.
$input=fixture();$GLOBALS['menuDenied']=true;check(Weact\DomainAnimalStateMutation::editable($wpdb->row)===['adoption'=>false,'application'=>false],'menu denied editable false');$snapshot=[$wpdb->row,$wpdb->optionsRows,$wpdb->relations];code(Weact\DomainAnimalStateMutation::apply($id,$input),'FORBIDDEN');check([$wpdb->row,$wpdb->optionsRows,$wpdb->relations]===$snapshot,'menu denied canonical preserved');check(!array_filter($wpdb->log,fn($q)=>preg_match('/^(UPDATE|INSERT|DELETE|COMMIT|START)/',$q)),'initial menu denied no transaction or DML');
$input=fixture();$GLOBALS['menuUnavailable']=true;$snapshot=[$wpdb->row,$wpdb->optionsRows,$wpdb->relations];code(Weact\DomainAnimalStateMutation::apply($id,$input),'SOURCE_UNAVAILABLE');check([$wpdb->row,$wpdb->optionsRows,$wpdb->relations]===$snapshot,'menu SQL unavailable conserved');
$input=fixture();$GLOBALS['menuRevokeAt']=2;check(Weact\DomainAnimalStateMutation::editable($wpdb->row)===['adoption'=>false,'application'=>false],'editable late menu denial');
foreach(['lockedMenu','lateMenu','receiptMenu']as$failure){$input=fixture();$snapshot=[$wpdb->row,$wpdb->optionsRows,$wpdb->relations];$wpdb->failure=$failure;code(Weact\DomainAnimalStateMutation::apply($id,$input),'FORBIDDEN');check([$wpdb->row,$wpdb->optionsRows,$wpdb->relations]===$snapshot,'menu revoke rollback '.$failure);check(!$wpdb->active,'menu revoke transaction closed '.$failure);if($failure==='lockedMenu')check(!array_filter($wpdb->log,fn($q)=>preg_match('/^(UPDATE|INSERT|DELETE|COMMIT)/',$q)),'locked menu denied preDML');}
$input=fixture();check(is_array(Weact\DomainAnimalStateMutation::apply($id,$input)),'menu approved original success');$snapshot=[$wpdb->row,$wpdb->optionsRows,$wpdb->relations];$wpdb->log=[];$GLOBALS['menuDenied']=true;code(Weact\DomainAnimalStateMutation::apply($id,$input),'FORBIDDEN');check([$wpdb->row,$wpdb->optionsRows,$wpdb->relations]===$snapshot,'revoked replay snapshot retained');check(!array_filter($wpdb->log,fn($q)=>preg_match('/^(UPDATE|INSERT|DELETE|COMMIT|START)/',$q)),'revoked replay no transaction DML');
$input=fixture();$wpdb->failure='postMenu';code(Weact\DomainAnimalStateMutation::apply($id,$input),'FORBIDDEN');check($wpdb->row['version']===2,'postcommit menu denial no compensation');check($GLOBALS['menuCalls']!==[]&&!array_filter($GLOBALS['menuCalls'],fn($op)=>$op!=='edit'),'writer requests exact edit policy');
echo "native animal state contract assertions passed: $assertions assertions\n";
}
