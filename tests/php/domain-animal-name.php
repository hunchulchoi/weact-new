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
            return ['id'=>$id,'name'=>$row['name'],'version'=>$row['version'],'canEdit'=>DomainAnimalMutation::editable($row)];
        }
    }
}
namespace {
define('ARRAY_A','ARRAY_A');
class WP_Error {
    public function __construct(private string $code,private string $message='',private array $data=[]){}
    public function get_error_code(): string{return $this->code;}
    public function get_error_data(): array{return $this->data;}
}
class WP_User {public array $roles=['weact_operator'];public array $allcaps=['weact_manage'=>true];public string $user_login='';}
function wp_get_environment_type(){return $GLOBALS['environment'];}
function get_current_user_id(){return $GLOBALS['actor'];}
function get_userdata($id){$u=new WP_User();$u->user_login='nextcms_animal_'.str_replace('-','',$GLOBALS['run']);return $u;}
function get_user_meta($id,$key,$single=false){$values=$GLOBALS['meta'][$key]??[];return $single?($values[0]??''):$values;}
function clean_user_cache($id){}
function wp_cache_delete($key,$group){}
function weact_role(){return 'operator';}
function add_filter(...$args){}
function remove_filter(...$args){}
function wp_generate_uuid4(){return '11111111-1111-4111-8111-111111111111';}
foreach(['Animal','Policy','ExternalVideo','Repository']as$class)require_once __DIR__.'/../../wp-content/plugins/weact-core/src/'.$class.'.php';
if(!is_file(__DIR__.'/../../wp-content/plugins/weact-core/src/DomainAnimalMutation.php')){echo "FAIL native name writer missing\n";exit(1);}
require_once __DIR__.'/../../wp-content/plugins/weact-core/src/DomainAnimalMutationInput.php';
require_once __DIR__.'/../../wp-content/plugins/weact-core/src/DomainAnimalMutation.php';

final class NameDb {
    public string $prefix='weactnew_';public string $options='weactnew_options';public string $users='weactnew_users';public string $usermeta='weactnew_usermeta';
    public string $last_error='';public array $row=[];public array $optionsRows=[];public array $relations=[];public array $log=[];
    public bool $active=false;public ?array $snapshot=null;public int $insert_id=1;public string $failure='';public int $guardCalls=0;
    public function prepare($sql,...$args){foreach($args as$arg)$sql=preg_replace('/%[ds]/',is_int($arg)?(string)$arg:"'".addslashes($arg)."'",$sql,1);return$sql;}
    public function query($sql){
        $this->last_error='';$this->log[]=$sql;
        if($sql==='START TRANSACTION'){$this->active=true;$this->snapshot=[$this->row,$this->optionsRows];return 0;}
        if($sql==='ROLLBACK'){if($this->snapshot)[$this->row,$this->optionsRows]=$this->snapshot;$this->active=false;$this->snapshot=null;return $this->failure==='rollback'?false:0;}
        if($sql==='COMMIT'){
            if($this->failure==='commit')return false;
            $this->active=false;$this->snapshot=null;
            if($this->failure==='commitLost')throw new RuntimeException('lost commit reply');
            if($this->failure==='postAuth')$GLOBALS['deny']=true;
            if($this->failure==='postMenu')$GLOBALS['menuDenied']=true;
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
        if($this->failure==='lateGrant')$GLOBALS['meta']['_weact_next_animal_name_grant']=[];
        return 1;
    }
    public function insert($table,$data){throw new RuntimeException('Unexpected INSERT');}
    public function delete($table,$where){throw new RuntimeException('Unexpected DELETE');}
}
$assertions=0;
function check($condition,$name){global $assertions;$assertions++;if(!$condition){echo "FAIL $name\n";exit(1);}}
function fixture(){
    global $wpdb,$run,$actor,$deny,$meta,$environment,$id;
    $GLOBALS['menuDenied']=false;$GLOBALS['menuUnavailable']=false;$GLOBALS['menuRevokeAt']=0;$GLOBALS['menuCalls']=[];$environment='staging';$run='22222222-2222-4222-8222-222222222222';$id='33333333-3333-4333-8333-333333333333';$actor=77;$deny=false;
    putenv('WEACT_NEXT_CMS_BRIDGE_ENABLED=1');putenv('WEACT_NEXT_CMS_WRITE_SCOPE=fixture');putenv('WEACT_DATA_SCOPE=weact-new');
    $wpdb=new NameDb();$now=new DateTimeImmutable('2026-10-01',new DateTimeZone('UTC'));
    $wpdb->row=Weact\Animal::normalize(['public_id'=>$id,'slug'=>'nextcms-name-'.str_replace('-','',$run),'name'=>'합성 이름','species_code'=>'dog','sex'=>'unknown'],$now);
    $wpdb->row=array_replace($wpdb->row,['id'=>1,'species_id'=>1,'version'=>1,'updated_at'=>$now->format('Y-m-d H:i:s.u'),'created_at'=>$now->format('Y-m-d H:i:s.u'),'deleted_at'=>null]);
    foreach(['protection_changed_at','adoption_changed_at','application_changed_at','publication_changed_at']as$key)$wpdb->row[$key]=$now->format('Y-m-d H:i:s.u');
    $baseline=$wpdb->row;unset($baseline['name'],$baseline['version'],$baseline['updated_at']);ksort($baseline);
    $ledger=['id'=>$id,'run'=>$run,'actor'=>$actor,'expiresAt'=>time()+600,'invariantHash'=>hash('sha256',serialize($baseline)),'receipts'=>[]];
    $wpdb->optionsRows[Weact\DomainAnimalMutation::optionName($id)]=json_encode($ledger,JSON_THROW_ON_ERROR);
    $meta=['_weact_next_animal_fixture_run'=>[$run],'_weact_next_animal_name_grant'=>[['id'=>$id,'run'=>$run,'expiresAt'=>$ledger['expiresAt'],'canEdit'=>true]]];
    return ['version'=>1,'name'=>' 새로운 이름 ','mutationId'=>'44444444-4444-4444-8444-444444444444'];
}
function code($value,$expected){check($value instanceof WP_Error && $value->get_error_code()===$expected,'fixed error '.$expected);}
$input=fixture();check(Weact\DomainAnimalMutation::editable($wpdb->row),'owned fixture editable');
try{(new Weact\Repository($wpdb))->save(['public_id'=>$id,'name'=>'우회'],'operator','wp:77',1);check(false,'legacy bypass denied');}catch(DomainException $e){}
check($wpdb->row['version']===1,'bypass rollback');
$wpdb->log=[];$before=$wpdb->row;$result=Weact\DomainAnimalMutation::apply($id,$input);
check(is_array($result) && $result['name']==='새로운 이름' && $result['version']===2 && $result['canEdit']===true,'name saved once');
$rest=$wpdb->row;foreach(['name','version','updated_at']as$key)unset($rest[$key],$before[$key]);check($rest===$before,'all other canonical fields preserved');
check(count(array_filter($wpdb->log,fn($q)=>str_starts_with($q,'UPDATE ')))===2,'owner and receipt exactly two updates');
$snapshot=[$wpdb->row,$wpdb->optionsRows];$wpdb->log=[];$result=Weact\DomainAnimalMutation::apply($id,$input);
check(is_array($result) && $result['version']===2,'stale input replay succeeds');check([$wpdb->row,$wpdb->optionsRows]===$snapshot,'replay full snapshot preserved');
check(!array_filter($wpdb->log,fn($q)=>preg_match('/^(UPDATE|INSERT|DELETE|COMMIT)/',$q)),'replay no DML or commit');
code(Weact\DomainAnimalMutation::apply($id,array_replace($input,['name'=>'다른 이름'])),'CONFLICT');
code(Weact\DomainAnimalMutation::apply($id,array_replace($input,['mutationId'=>'55555555-5555-4555-8555-555555555555'])),'CONFLICT');
foreach(['receipt','dml','preservation','lateGrant','engine','lostTransaction','commit']as$failure){$input=fixture();$snapshot=[$wpdb->row,$wpdb->optionsRows];$wpdb->failure=$failure;$out=Weact\DomainAnimalMutation::apply($id,$input);check($out instanceof WP_Error,'failure denied '.$failure);check([$wpdb->row,$wpdb->optionsRows]===$snapshot,'failure atomic rollback '.$failure);}
$input=fixture();$wpdb->failure='commitLost';code(Weact\DomainAnimalMutation::apply($id,$input),'SOURCE_UNAVAILABLE');check($wpdb->row['version']===2,'ambiguous committed row retained');$wpdb->failure='';check(is_array(Weact\DomainAnimalMutation::apply($id,$input)),'ambiguous retry confirmed');
$input=fixture();$wpdb->failure='postAuth';code(Weact\DomainAnimalMutation::apply($id,$input),'AUTH_REQUIRED');check($wpdb->row['version']===2,'postcommit denial no compensation');
$input=fixture();$meta['_weact_next_animal_name_grant'][]=$meta['_weact_next_animal_name_grant'][0];check(!Weact\DomainAnimalMutation::editable($wpdb->row),'duplicate grant denied');code(Weact\DomainAnimalMutation::apply($id,$input),'FORBIDDEN');
$input=fixture();putenv('WEACT_NEXT_CMS_WRITE_SCOPE=disabled');check(!Weact\DomainAnimalMutation::editable($wpdb->row),'disabled capability false');code(Weact\DomainAnimalMutation::apply($id,$input),'WRITE_DISABLED');
try{Weact\DomainAnimalMutation::guard($id);check(false,'disabled bypass denied');}catch(DomainException $e){}
$input=fixture();$wpdb->optionsRows[Weact\DomainAnimalMutation::optionName($id)]='broken';check(!Weact\DomainAnimalMutation::editable($wpdb->row),'broken ledger capability false');code(Weact\DomainAnimalMutation::apply($id,$input),'SOURCE_UNAVAILABLE');
$input=fixture();$meta['_weact_next_animal_name_grant'][0]['expiresAt']=time()-1;code(Weact\DomainAnimalMutation::apply($id,$input),'FORBIDDEN');
// Menu edit permission is independent of fixture grants and checked at every authority fence.
$input=fixture();$GLOBALS['menuDenied']=true;check(Weact\DomainAnimalMutation::editable($wpdb->row)===false,'menu denied editable false');$snapshot=[$wpdb->row,$wpdb->optionsRows];code(Weact\DomainAnimalMutation::apply($id,$input),'FORBIDDEN');check([$wpdb->row,$wpdb->optionsRows]===$snapshot,'menu denied canonical preserved');check(!array_filter($wpdb->log,fn($q)=>preg_match('/^(UPDATE|INSERT|DELETE|COMMIT|START)/',$q)),'initial menu denied no transaction or DML');
$input=fixture();$GLOBALS['menuUnavailable']=true;$snapshot=[$wpdb->row,$wpdb->optionsRows];code(Weact\DomainAnimalMutation::apply($id,$input),'SOURCE_UNAVAILABLE');check([$wpdb->row,$wpdb->optionsRows]===$snapshot,'menu SQL unavailable conserved');
$input=fixture();$GLOBALS['menuRevokeAt']=2;check(Weact\DomainAnimalMutation::editable($wpdb->row)===false,'editable late menu denial');
foreach(['lockedMenu','lateMenu','receiptMenu']as$failure){$input=fixture();$snapshot=[$wpdb->row,$wpdb->optionsRows];$wpdb->failure=$failure;code(Weact\DomainAnimalMutation::apply($id,$input),'FORBIDDEN');check([$wpdb->row,$wpdb->optionsRows]===$snapshot,'menu revoke rollback '.$failure);check(!$wpdb->active,'menu revoke transaction closed '.$failure);if($failure==='lockedMenu')check(!array_filter($wpdb->log,fn($q)=>preg_match('/^(UPDATE|INSERT|DELETE|COMMIT)/',$q)),'locked menu denied preDML');}
$input=fixture();check(is_array(Weact\DomainAnimalMutation::apply($id,$input)),'menu approved original success');$snapshot=[$wpdb->row,$wpdb->optionsRows];$wpdb->log=[];$GLOBALS['menuDenied']=true;code(Weact\DomainAnimalMutation::apply($id,$input),'FORBIDDEN');check([$wpdb->row,$wpdb->optionsRows]===$snapshot,'revoked replay snapshot retained');check(!array_filter($wpdb->log,fn($q)=>preg_match('/^(UPDATE|INSERT|DELETE|COMMIT|START)/',$q)),'revoked replay no transaction DML');
$input=fixture();$wpdb->failure='postMenu';code(Weact\DomainAnimalMutation::apply($id,$input),'FORBIDDEN');check($wpdb->row['version']===2,'postcommit menu denial no compensation');check($GLOBALS['menuCalls']!==[]&&!array_filter($GLOBALS['menuCalls'],fn($op)=>$op!=='edit'),'writer requests exact edit policy');
echo "native animal name contract assertions passed: $assertions assertions\n";
}
