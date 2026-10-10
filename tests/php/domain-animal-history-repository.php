<?php
declare(strict_types=1);
define('ARRAY_A','ARRAY_A');
require __DIR__.'/../../wp-content/plugins/weact-core/src/Policy.php';
require __DIR__.'/../../wp-content/plugins/weact-core/src/Repository.php';
require __DIR__.'/../../wp-content/plugins/weact-core/src/RestApi.php';

$assertions=0;
function verify(bool $ok,string $message):void {global $assertions;++$assertions;if(!$ok)throw new RuntimeException($message);}
function denied(callable $call,string $class):void {
    try{$call();}catch(Throwable $e){verify(get_class($e)===$class,'Unexpected exception type');return;}
    throw new RuntimeException('Missing expected denial');
}
class HistoryDB {
    public string $prefix='fixture_wp_';public string $last_error='';
    public array $prepared=[];public array $reads=[];public array $writes=[];public array $events=[];
    public bool $override=false;public $result=[];public ?array $animal=null;
    public function prepare($sql,...$args){
        $this->prepared[]=[$sql,$args];
        foreach($args as$arg)$sql=preg_replace('/%[ds]/',is_int($arg)?(string)$arg:"'".str_replace("'","''",$arg)."'",$sql,1);
        return $sql;
    }
    public function get_results($sql,$format){
        $this->reads[]=[$sql,$format];if($this->override)return $this->result;
        verify($format===ARRAY_A,'History requires associative results');
        verify(preg_match('/^SELECT axis,old_value,new_value,reason,actor_ref,occurred_at FROM '.preg_quote($this->prefix,'/').'weact_animal_state_events WHERE animal_id=([1-9][0-9]*) ORDER BY occurred_at DESC,id DESC LIMIT 50$/D',$sql,$match)===1,'Unexpected history SQL');
        $events=array_values(array_filter($this->events,fn($e)=>$e['animal_id']===(int)$match[1]));
        usort($events,fn($a,$b)=>strcmp($b['occurred_at'],$a['occurred_at'])?:($b['id']<=>$a['id']));
        return array_map(fn($e)=>array_intersect_key($e,array_flip(['axis','old_value','new_value','reason','actor_ref','occurred_at'])),array_slice($events,0,50));
    }
    public function get_row($sql,$format){$this->reads[]=[$sql,$format];return $this->animal;}
    public function __call($name,$args){$this->writes[]=[$name,$args];throw new RuntimeException('Unexpected database write');}
}
$animal=['id'=>27,'public_id'=>'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','protection_status'=>'in_care','publication_status'=>'published','deleted_at'=>null];
$db=new HistoryDB();$repo=new Weact\Repository($db);
verify(method_exists($repo,'stateHistory'),'Shared stateHistory method missing');
foreach(['guest','client','worker','unknown',''] as$role){denied(fn()=>$repo->stateHistory($animal,$role),DomainException::class);}
foreach(['admin','operator'] as$role){
    denied(fn()=>$repo->stateHistory(array_replace($animal,['deleted_at'=>'2026-10-10 00:00:00']),$role),DomainException::class);
    foreach([0,-1,'27','27 OR 1=1',27.0,true,false,null] as$id){
        denied(fn()=>$repo->stateHistory(array_replace($animal,['id'=>$id]),$role),DomainException::class);
    }
    $missing=$animal;unset($missing['id']);denied(fn()=>$repo->stateHistory($missing,$role),DomainException::class);
}
denied(fn()=>$repo->stateHistory(array_replace($animal,['protection_status'=>'deceased']),'operator'),DomainException::class);
verify($db->prepared===[] && $db->reads===[] && $db->writes===[],'Denied history must not access database');

for($id=1;$id<=55;$id++)$db->events[]=['id'=>$id,'animal_id'=>27,'axis'=>'adoption_status','old_value'=>'available','new_value'=>'adopted','reason'=>'event '.$id,'actor_ref'=>'wp:7','occurred_at'=>'2026-10-09 13:04:05.123456'];
$db->events[]=['id'=>1000,'animal_id'=>999,'axis'=>'publication_status','old_value'=>'draft','new_value'=>'published','reason'=>'foreign','actor_ref'=>'wp:999','occurred_at'=>'2026-10-10 13:04:05.123456'];
$rows=$repo->stateHistory($animal,'operator');
verify(count($rows)===50,'History must be limited to fifty');
verify($db->prepared[0]===['SELECT axis,old_value,new_value,reason,actor_ref,occurred_at FROM fixture_wp_weact_animal_state_events WHERE animal_id=%d ORDER BY occurred_at DESC,id DESC LIMIT 50',[27]],'History SQL must bind native animal id and safe prefix');
foreach($rows as$index=>$row){
    verify($row['reason']==='event '.(55-$index),'Same timestamp must use descending event id');
    verify(array_keys($row)===['axis','old_value','new_value','reason','actor_ref','occurred_at'],'Existing native field schema must be retained');
    verify($row['actor_ref']==='wp:7' && $row['occurred_at']==='2026-10-09 13:04:05.123456','Actor and microsecond timestamp must be preserved');
}
verify($repo->stateHistory(array_replace($animal,['protection_status'=>'deceased']),'admin')===$rows,'Admin may read deceased history');
verify($repo->stateHistory(array_replace($animal,['publication_status'=>'hidden']),'operator')===$rows,'Management history is independent of public visibility');
verify($db->writes===[],'History must perform no writes or transaction commands');

foreach(['wp_','a0_'] as$prefix){$db=new HistoryDB();$db->prefix=$prefix;$db->events=[];$repo=new Weact\Repository($db);verify($repo->stateHistory($animal,'admin')===[],'Empty history is valid');verify(str_contains($db->prepared[0][0],'FROM '.$prefix.'weact_animal_state_events '),'Table prefix must be exact');}
foreach(['bad;DROP_','wp_`','wp_--','wp_.',''] as$prefix){$db=new HistoryDB();$db->prefix=$prefix;denied(fn()=>new Weact\Repository($db),DomainException::class);verify($db->prepared===[],'Unsafe prefix must not be queried');}
foreach([null,false,'not rows',[false],(object)['private'=>'value']] as$result){
    $db=new HistoryDB();$db->override=true;$db->result=$result;$repo=new Weact\Repository($db);
    try{$repo->stateHistory($animal,'admin');throw new LogicException('Invalid result accepted');}
    catch(RuntimeException $e){verify(get_class($e)===RuntimeException::class && $e->getMessage()==='Animal history query failed','Malformed query results need a fixed failure');}
}
$db=new HistoryDB();$db->last_error='private SQL connection failure';$repo=new Weact\Repository($db);
try{$repo->stateHistory($animal,'admin');throw new LogicException('Database error accepted');}
catch(RuntimeException $e){verify(get_class($e)===RuntimeException::class && $e->getMessage()==='Animal history query failed','Database error must not appear in exception');}

class WP_Error {public function __construct(public string $code,public string $message,public array $data) {}}
$routes=[];$role='operator';$canManage=true;$loggedIn=true;
function register_rest_route($namespace,$path,$args){global $routes;$routes[$namespace.$path]=$args;}
function add_filter(...$args){}
function rest_ensure_response($data){return $data;}
function weact_role(){global $role;return $role;}
function current_user_can($cap){global $canManage;return $canManage && $cap==='weact_manage';}
function is_user_logged_in(){global $loggedIn;return $loggedIn;}
class HistoryRequest {public function get_url_params(){return ['owner'=>'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'];}public function get_param($key){return 'foreign-query-owner';}}
Weact\RestApi::register();$route=$routes['weact/v1/manage/animals/(?P<owner>[0-9a-f-]{36})/history'];
verify($route['methods']==='GET' && $route['permission_callback']===[Weact\RestApi::class,'managePermission'],'Native history permission must remain unchanged');
$wpdb=new HistoryDB();$wpdb->animal=$animal+['species_id'=>1,'version'=>3,'age_observed_months'=>null,'is_hall_of_fame'=>false,'weight_kg'=>null];
$wpdb->events=[['id'=>1,'animal_id'=>27,'axis'=>'publication_status','old_value'=>'draft','new_value'=>'published','reason'=>'native event','actor_ref'=>'wp:7','occurred_at'=>'2026-10-09 13:04:05.123456']];
$response=($route['callback'])(new HistoryRequest());
verify(is_array($response) && count($response)===1 && $response[0]['actor_ref']==='wp:7','Native history must retain legacy array and actor reference');
verify($wpdb->prepared[0][1]===['aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'],'Native history must bind URL identity');
verify(count($wpdb->prepared)===2 && $wpdb->prepared[1][1]===[27],'Native history must reuse shared prepared query');
$wpdb->last_error='private SQL';$response=($route['callback'])(new HistoryRequest());
verify($response instanceof WP_Error && $response->data['status']===500 && !str_contains($response->message,'private'),'Native history DB failure must be fixed error response');
$wpdb->last_error='';$wpdb->animal['deleted_at']='2026-10-09';$reads=count($wpdb->reads);$response=($route['callback'])(new HistoryRequest());
verify($response instanceof WP_Error && $response->data['status']===404 && count($wpdb->reads)===$reads+1,'Deleted record must not query history');
$canManage=false;verify(($route['permission_callback'])()->data['status']===403,'Logged-in native capability denial remains 403');
$loggedIn=false;verify(($route['permission_callback'])()->data['status']===401,'Anonymous native denial remains 401');
echo "Animal history repository $assertions assertions passed\n";
