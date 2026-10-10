<?php
declare(strict_types=1);
namespace {
    const ARRAY_A='ARRAY_A';
    class WP_Error {public function __construct(public string $code,public string $message,public array $data){}public function get_error_code(){return$this->code;}public function get_error_data(){return$this->data;}}
    class WP_User {public array $roles=['weact_operator'];public array $allcaps=['weact_manage'=>true];}
    class WP_REST_Response {public function __construct(public mixed $data,public int $status=200,public array $headers=[]){}public function header($key,$value){$this->headers[$key]=$value;}}
    function get_current_user_id(){return$GLOBALS['state']['actor'];}function clean_user_cache($id){}function wp_cache_delete($id,$group){}function wp_set_current_user($id){$GLOBALS['state']['actor']=$id;}
    function get_user_meta($id,$key,$single){$value=$key==='_weact_client_disabled'?($GLOBALS['state']['disabled']?'1':null):($GLOBALS['state']['menuPolicy']??null);return $single?($value??''):($value===null?[]:[$value]);}function current_user_can($cap){return$GLOBALS['state']['manage'];}function weact_role(){return$GLOBALS['state']['role'];}
    function get_userdata($id){if($GLOBALS['state']['userMissing'])return false;$user=new WP_User();$user->roles=$GLOBALS['state']['roles'];$user->allcaps=['weact_manage'=>$GLOBALS['state']['manage'],'extra'=>$GLOBALS['state']['extra']];return$user;}
    function wp_verify_nonce($nonce,$action){return$nonce==='validnonce';}function add_action($hook,$callback){$GLOBALS['actions'][$hook][]=$callback;}function add_filter($hook,$callback,$priority=10,$args=1){$GLOBALS['filters'][$hook][]=$callback;}function register_rest_route($namespace,$route,$options){$GLOBALS['routes'][$route]=$options;}
    final class DashboardDb {
        public string $prefix='weactnew_';public string $last_error='';public array $queries=[];public array $rows=[];public mixed $override=null;public bool $hasOverride=false;public bool $throws=false;public string $queryError='';public $after=null;
        public function get_row($sql,$format){
            $this->queries[]=$sql;if($this->throws)throw new RuntimeException('private database error');$this->last_error=$this->queryError;
            if($this->hasOverride)$result=$this->override;
            else{$result=['total'=>'0','inCare'=>'0','adopted'=>'0','underReview'=>'0'];if(str_contains($sql,' AS recruiting'))$result['recruiting']='0';foreach($this->rows as$row){if($row['deleted'] || !$row['species'] || (str_contains($sql,"a.protection_status<>'deceased'") && $row['protection']==='deceased'))continue;$result['total']=(string)((int)$result['total']+1);foreach(['inCare'=>['protection','in_care'],'adopted'=>['adoption','adopted'],'underReview'=>['application','under_review']]as$key=>[$axis,$value])if($row[$axis]===$value)$result[$key]=(string)((int)$result[$key]+1);if(isset($result['recruiting']) && \Weact\Policy::publicTab(['publication_status'=>$row['publication'],'protection_status'=>$row['protection'],'adoption_status'=>$row['adoption'],'application_status'=>$row['application'],'is_hall_of_fame'=>$row['hall'],'deleted_at'=>$row['deleted']?true:null])==='available')$result['recruiting']=(string)((int)$result['recruiting']+1);}}
            if($this->after)($this->after)();return$result;
        }
    }
    function reset_dashboard(){
        $GLOBALS['state']=['actor'=>7,'valid'=>true,'manage'=>true,'role'=>'operator','roles'=>['weact_operator'],'disabled'=>false,'extra'=>false,'userMissing'=>false];$GLOBALS['wpdb']=new DashboardDb();$GLOBALS['sessions']=0;
    }
    function check($value){$GLOBALS['assertions']++;if(!$value)throw new RuntimeException('Dashboard assertion failed at '.$GLOBALS['assertions']);}
    function status($value,$expected){check($value instanceof WP_Error && $value->data['status']===$expected);}
}
namespace Weact {final class CmsLogout {public static function session(){++$GLOBALS['sessions'];if($GLOBALS['sessions']>1)$GLOBALS['wpdb']->last_error='';if(!$GLOBALS['state']['valid'])return new \WP_Error('AUTH_REQUIRED','',['status'=>401]);return ['actor'=>['id'=>$GLOBALS['state']['actor'],'label'=>'관리자'],'restNonce'=>'validnonce','expiresAt'=>(time()+3600)*1000];}}}
namespace {
    require __DIR__.'/../../wp-content/plugins/weact-core/src/Policy.php';
    require __DIR__.'/../../wp-content/plugins/weact-core/src/DomainAnimalBridge.php';
    require __DIR__.'/../../wp-content/plugins/weact-core/src/DomainAnimalDashboard.php';
    use Weact\DomainAnimalDashboard as D;
    $assertions=0;$actions=[];$filters=[];$routes=[];reset_dashboard();
    $value=D::summary();check(array_keys($value)===['counts','asOf']);check($value['counts']===['total'=>0,'inCare'=>0,'adopted'=>0,'underReview'=>0,'recruiting'=>0]);check(preg_match('/^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}Z$/D',$value['asOf'])===1);check(abs(time()-strtotime($value['asOf']))<=2);check(count($wpdb->queries)===1 && $sessions===2);
    $sql=$wpdb->queries[0];check(str_contains($sql,'JOIN weactnew_weact_species s ON s.id=a.species_id'));check(str_contains($sql,'a.deleted_at IS NULL'));check(str_contains($sql,"a.protection_status<>'deceased'"));check(str_contains($sql,'COALESCE(SUM('));check(!preg_match('/\b(?:INSERT|UPDATE|DELETE|CREATE|ALTER|DROP)\b/i',$sql));check(!str_contains($sql,'animal_state_events'));check(str_contains($sql,'COALESCE(SUM('.Weact\Policy::publicTabWhere('available','a').'),0) AS recruiting'));
    $row=['deleted'=>false,'species'=>true,'protection'=>'in_care','adoption'=>'adopted','application'=>'under_review','publication'=>'published','hall'=>false];
    $wpdb->rows=[$row,array_replace($row,['protection'=>'deceased']),array_replace($row,['deleted'=>true]),array_replace($row,['species'=>false]),array_replace($row,['adoption'=>'available','application'=>'closed'])];
    check(D::summary()['counts']===['total'=>2,'inCare'=>2,'adopted'=>1,'underReview'=>1,'recruiting'=>0]);$state['role']='admin';$state['roles']=['administrator'];check(D::summary()['counts']===['total'=>3,'inCare'=>2,'adopted'=>2,'underReview'=>2,'recruiting'=>0]);check(!str_contains(end($wpdb->queries),"a.protection_status<>'deceased'"));
    reset_dashboard();$available=array_replace($row,['adoption'=>'available','application'=>'open']);
    $wpdb->rows=[$available,array_replace($available,['publication'=>'hidden']),array_replace($available,['protection'=>'deceased']),array_replace($available,['deleted'=>true]),array_replace($available,['species'=>false]),array_replace($available,['adoption'=>'adopted']),array_replace($available,['application'=>'closed']),array_replace($available,['application'=>'under_review']),array_replace($available,['hall'=>true])];
    check(D::summary()['counts']['recruiting']===1);check(count($wpdb->queries)===1);$state['role']='admin';$state['roles']=['administrator'];check(D::summary()['counts']['recruiting']===1);
    foreach(['valid','disabled','manage','role','userMissing']as$kind){reset_dashboard();$state[$kind]=match($kind){'valid','manage'=>false,'disabled','userMissing'=>true,'role'=>'guest'};status(D::summary(),match($kind){'valid','disabled'=>401,'manage','role'=>403,default=>503});check($wpdb->queries===[]);}
    foreach(['valid','disabled','manage','role','roles','extra','actor','userMissing']as$kind){reset_dashboard();$wpdb->after=static function()use($kind){$GLOBALS['state'][$kind]=match($kind){'valid','manage'=>false,'disabled','extra','userMissing'=>true,'role'=>'admin','roles'=>['administrator'],'actor'=>8};};status(D::summary(),match($kind){'valid','disabled'=>401,'userMissing'=>503,default=>403});check(count($wpdb->queries)===1);}
    foreach([['q'=>'x'],['version'=>'1'],['0'=>'x'],['resource'=>[]]]as$query){reset_dashboard();status(D::summary($query),400);check($wpdb->queries===[]);}
    $valid=['total'=>'5','inCare'=>'2','adopted'=>'3','underReview'=>'1','recruiting'=>'1'];
    foreach([null,false,[],['total'=>'1'],array_merge($valid,['extra'=>'1'])]as$bad){reset_dashboard();$wpdb->hasOverride=true;$wpdb->override=$bad;status(D::summary(),503);}
    foreach(['total','inCare','adopted','underReview','recruiting']as$key){foreach([null,false,[],1.0,'','01','+1','-1','1.0','1e0',' 1','1 ','9007199254740992','99999999999999999999']as$bad){reset_dashboard();$wpdb->hasOverride=true;$wpdb->override=array_replace($valid,[$key=>$bad]);status(D::summary(),503);}}
    foreach(['inCare','adopted','underReview','recruiting']as$key){reset_dashboard();$wpdb->hasOverride=true;$wpdb->override=array_replace($valid,[$key=>'6']);status(D::summary(),503);}
    reset_dashboard();$wpdb->hasOverride=true;$wpdb->override=['total'=>9007199254740991,'inCare'=>'9007199254740991','adopted'=>'0','underReview'=>0,'recruiting'=>0];check(D::summary()['counts']['total']===9007199254740991);
    foreach(['database failure','0']as$error){reset_dashboard();$wpdb->queryError=$error;status(D::summary(),503);}
    reset_dashboard();$wpdb->throws=true;status(D::summary(),503);reset_dashboard();$wpdb->prefix='unsafe-prefix';status(D::summary(),503);check($wpdb->queries===[]);
    reset_dashboard();putenv('WEACT_NEXT_CMS_BRIDGE_ENABLED=0');D::register();check($actions===[] && $filters===[]);putenv('WEACT_NEXT_CMS_BRIDGE_ENABLED=1');D::register();check(count($actions['rest_api_init'])===1);($actions['rest_api_init'][0])();check(array_keys($routes)===['/next-cms/animal-dashboard']);$route=$routes['/next-cms/animal-dashboard'];check($route['methods']==='GET');check($route['permission_callback']===[Weact\DomainAnimalBridge::class,'permission']);
    $request=new class {public string $method='GET';public array $query=[];public string $path='/weact/v1/next-cms/animal-dashboard';public string $nonce='validnonce';public function get_method(){return$this->method;}public function get_query_params(){return$this->query;}public function get_route(){return$this->path;}public function get_header($key){return$this->nonce;}};
    $response=($route['callback'])($request);check($response->status===200 && $response->headers===['Cache-Control'=>'private, no-store','Vary'=>'Cookie','X-Content-Type-Options'=>'nosniff']);
    foreach(['HEAD','POST','OPTIONS']as$method){$request->method=$method;$before=count($wpdb->queries);$response=($route['callback'])($request);check($response->status===405 && $response->headers['Allow']==='GET');check(count($wpdb->queries)===$before);}
    $request->method='GET';$request->query=['unused'=>''];$before=count($wpdb->queries);check(($route['callback'])($request)->status===400 && count($wpdb->queries)===$before);
    $request->nonce='bad';status(($route['permission_callback'])($request),401);$response=new WP_REST_Response(['code'=>'rest_cookie_invalid_nonce'],403);foreach($filters['rest_post_dispatch']as$filter)$response=$filter($response,null,$request);check($response->headers===['Cache-Control'=>'private, no-store','Vary'=>'Cookie','X-Content-Type-Options'=>'nosniff']);
    $request->path='/weact/v1/next-cms/animal-dashboard/';$response=new WP_REST_Response([],401);foreach($filters['rest_post_dispatch']as$filter)$response=$filter($response,null,$request);check(($response->headers['Cache-Control']??null)==='private, no-store');
    $request->path='/unrelated';$response=new WP_REST_Response([],401);foreach($filters['rest_post_dispatch']as$filter)$response=$filter($response,null,$request);check($response->headers===[]);
    check(str_contains(file_get_contents(__DIR__.'/../../wp-content/plugins/weact-core/weact-core.php'),'DomainAnimalDashboard'));check(str_contains(file_get_contents(__DIR__.'/../../wp-content/plugins/weact-core/weact-core.php'),'\\Weact\\DomainAnimalDashboard::register();'));
    echo 'Next CMS animal dashboard '.$assertions.' assertions passed'.PHP_EOL;
}
