<?php
declare(strict_types=1);
namespace {
class WP_Error {public function __construct(public string $code,public string $message,public array $data){}public function get_error_code(){return $this->code;}public function get_error_data(){return $this->data;}}
class WP_User {public int $ID=7;public array $roles=['weact_operator'];public array $allcaps=['weact_manage'=>true];}
$actor=7;$user=new WP_User();$meta=[];$wpdb=(object)['last_error'=>''];$role='operator';$cap=true;$afterMeta=null;$routes=[];
function get_current_user_id(){return $GLOBALS['actor'];}function clean_user_cache($id){}function wp_cache_delete($id,$group){}function wp_set_current_user($id){$GLOBALS['actor']=$id;}
function get_userdata($id){return $GLOBALS['user'];}function current_user_can($cap){return $GLOBALS['cap'];}function weact_role(){return $GLOBALS['role'];}function is_user_logged_in(){return $GLOBALS['actor']>0;}
function get_user_meta($id,$key,$single){$rows=$GLOBALS['meta'][$key]??[];if($GLOBALS['afterMeta'])($GLOBALS['afterMeta'])($key);return $single?($rows[0]??''):$rows;}
function add_filter(...$args){}function register_rest_route($ns,$route,$config){$GLOBALS['routes'][$config['methods'].' '.$route]=$config;}
class Request {public function __construct(public string $method='GET',public array $url=[],public array $query=[],public string $route='/weact/v1/manage/animals'){ }public function get_route(){return $this->route;}public function get_method(){return $this->method;}public function get_url_params(){return $this->url;}public function get_params(){return $this->query+$this->url;}}
function reset_policy(){ $GLOBALS['actor']=7;$GLOBALS['user']=new WP_User();$GLOBALS['meta']=[];$GLOBALS['role']='operator';$GLOBALS['cap']=true;$GLOBALS['wpdb']->last_error='';$GLOBALS['afterMeta']=null;}
$count=0;function check($value,$name){++$GLOBALS['count'];if(!$value)throw new \RuntimeException($name);}function status($value,$code){check($value instanceof WP_Error && $value->data['status']===$code,'status '.$code);}
}
namespace Weact {class CmsLogout {public static function session(){return ['actor'=>['id'=>$GLOBALS['actor'],'label'=>'운영자'],'restNonce'=>'abc1234567','expiresAt'=>(time()+3600)*1000];}}}
namespace {
require __DIR__.'/../../wp-content/plugins/weact-core/src/DomainAnimalBridge.php';require __DIR__.'/../../wp-content/plugins/weact-core/src/RestApi.php';
use Weact\DomainAnimalBridge as B;use Weact\RestApi as A;
// Reproduce the bypass through existing read bootstrap before introducing the shared predicate.
$user->roles=['weact_client'];status(B::session(),403);
$meta['_weact_client_permissions']=[['version'=>1,'resources'=>['adopt'=>['view'=>true,'edit'=>false,'create'=>false]]]];
check(is_array(B::session()),'explicit animal view');status(B::menuPermission('edit'),403);status(B::menuPermission('create'),403);
$meta['_weact_client_permissions'][0]['resources']['adopt']['edit']=true;check(B::menuPermission('edit')===true,'edit granted');
$meta['_weact_client_permissions'][0]['resources']['adopt']['view']=false;status(B::menuPermission('edit'),403);status(B::session(),403);
reset_policy();check(B::session()['actor']['id']===7,'unconfigured native operator kept');
foreach(['view','create','edit','delete'] as $operation)check(B::menuPermission($operation)===true,'native operation');status(B::menuPermission('publish'),403);
// Explicit policies take precedence over native broad capabilities.
$meta['_weact_client_permissions']=[['version'=>1,'resources'=>['adopt'=>['view'=>false,'edit'=>true]]]];status(B::menuPermission('view'),403);status(B::menuPermission('edit'),403);
foreach([['version'=>2],false,'bad',['version'=>1,'resources'=>false],['version'=>1,'resources'=>['adopt'=>false]],['version'=>1,'resources'=>['adopt'=>['view'=>'1']]],['version'=>1,'resources'=>['adopt'=>['view'=>true,'edit'=>1]]]] as $bad){reset_policy();$meta['_weact_client_permissions']=[$bad];status(B::menuPermission('view'),503);}
reset_policy();$good=['version'=>1,'resources'=>['adopt'=>['view'=>true,'edit'=>true]]];$meta['_weact_client_permissions']=[$good,$good];status(B::menuPermission('view'),503);
foreach([['1'],['0','1'],[true],[0],false] as $bad){reset_policy();$meta['_weact_client_disabled']=$bad;status(B::menuPermission('view'),$bad===['1']?401:503);}
foreach([[],[''],['0']] as $active){reset_policy();$meta['_weact_client_disabled']=$active;check(B::menuPermission('view')===true,'active marker');}
reset_policy();$actor=0;status(B::menuPermission('view'),401);reset_policy();$cap=false;status(B::menuPermission('view'),403);reset_policy();$role='guest';status(B::menuPermission('view'),403);
reset_policy();$afterMeta=function($key){$GLOBALS['wpdb']->last_error='private SQL failure';};status(B::menuPermission('view'),503);
// CP315: reject non-plain policy trees before PHP serialization can invoke code.
class PolicySerializeProbe {public function __serialize():array {++$GLOBALS['serializeCalls'];return [];}}
class PolicySleepProbe {public function __sleep():array {++$GLOBALS['serializeCalls'];return [];}}
foreach([new PolicySerializeProbe(),new PolicySleepProbe(),new \stdClass(),static fn()=>true]as$object){
    reset_policy();$GLOBALS['serializeCalls']=0;$raw=$good;$raw['extension']=$object;$meta['_weact_client_permissions']=[$raw];$reply=B::menuPermission('view');
    check($GLOBALS['serializeCalls']===0,'policy object never serialized');status($reply,503);
}
// References are not authority, even when their referent is a scalar or an acyclic array.
foreach([true,['safe'=>'value']]as$value){reset_policy();$raw=$good;$raw['extension']=&$value;$meta['_weact_client_permissions']=[$raw];status(B::menuPermission('view'),503);unset($raw,$value);}
reset_policy();$recursive=[];$recursive['self']=&$recursive;$raw=$good;$raw['extension']=$recursive;$meta['_weact_client_permissions']=[$raw];status(B::menuPermission('view'),503);unset($raw,$recursive);
foreach([INF,-INF,NAN,"\xff",['nested'=>"\xff"],["\xff"=>'valid']]as$value){reset_policy();$raw=$good;$raw['extension']=$value;$meta['_weact_client_permissions']=[$raw];status(B::menuPermission('view'),503);}
// The complete stored policy is validated, not just the requested adopt flags.
foreach(['view','create','edit','delete','publish']as$op){foreach(['adopt','stories.rescue','future.resource']as$resource){reset_policy();$raw=$good;$raw['resources'][$resource][$op]='true';$meta['_weact_client_permissions']=[$raw];status(B::menuPermission('view'),503);}}
foreach(['create','delete']as$op){reset_policy();$raw=$good;$raw['accounts']=[$op=>1];$meta['_weact_client_permissions']=[$raw];status(B::menuPermission('edit'),503);}
foreach([['version'=>1],['version'=>1,'resources'=>null],['version'=>1,'resources'=>[0=>[]]],['version'=>1,'resources'=>['adopt'=>['view'=>true],'other'=>true]],$good+['accounts'=>false]]as$raw){reset_policy();$meta['_weact_client_permissions']=[$raw];status(B::menuPermission('view'),503);}
// Known limits are inclusive; unknown ordinary metadata is inspected but preserved.
reset_policy();$raw=$good;$raw['extension']=[null,true,false,1,-1,1.25,'한글',[],['nested'=>['value'=>"\tplain"]]];$raw['accounts']=['create'=>false,'delete'=>true,'extension'=>['value'=>2]];$raw['resources']['future.resource']=['extension'=>['value'=>1]];
$meta['_weact_client_permissions']=[$raw];check(B::menuPermission('edit')===true,'valid unknown plain metadata');check($meta['_weact_client_permissions'][0]===$raw,'policy original values preserved');
$nested='leaf';for($i=0;$i<15;++$i)$nested=['child'=>$nested];reset_policy();$raw=$good;$raw['extension']=$nested;$meta['_weact_client_permissions']=[$raw];check(B::menuPermission('view')===true,'tree depth16 accepted');
$nested=['child'=>$nested];reset_policy();$raw=$good;$raw['extension']=$nested;$meta['_weact_client_permissions']=[$raw];status(B::menuPermission('view'),503);
foreach([array_fill(0,1001,null),array_fill(0,10,array_fill(0,1000,null)),str_repeat('x',65536)]as$value){reset_policy();$raw=$good;$raw['extension']=$value;$meta['_weact_client_permissions']=[$raw];status(B::menuPermission('view'),503);}
reset_policy();$raw=$good;$raw['extension']=array_fill(0,1000,null);$meta['_weact_client_permissions']=[$raw];check(B::menuPermission('view')===true,'array1000 accepted');
reset_policy();$raw=$good;for($i=0;$i<15;++$i)$raw['extension'.$i]=null;$meta['_weact_client_permissions']=[$raw];status(B::menuPermission('view'),503);
reset_policy();$raw=$good;for($i=0;$i<100;++$i)$raw['resources']['extension'.$i]=[];$meta['_weact_client_permissions']=[$raw];status(B::menuPermission('view'),503);
reset_policy();$raw=['version'=>1,'resources'=>[]];$meta['_weact_client_permissions']=[$raw];status(B::menuPermission('view'),403);
// Route policy uses captured URL identity and the native method only.
reset_policy();$user->roles=['weact_client'];$meta['_weact_client_permissions']=[$good];
check(A::managePermission(new Request('GET'))===true,'direct GET view');status(A::managePermission(new Request('POST')),403);
check(A::managePermission(new Request('POST',['uuid'=>'12345678-1234-4234-8234-123456789abc']))===true,'captured update needs edit');
status(A::managePermission(new Request('POST',[],['uuid'=>'12345678-1234-4234-8234-123456789abc'])),403);
foreach(['/weact/v1/manage/uploads/12345678-1234-4234-8234-123456789abc','/weact/v1/manage/media/12345678-1234-4234-8234-123456789abc/process','/weact/v1/manage/media/12345678-1234-4234-8234-123456789abc/rights']as$route){check(A::managePermission(new Request('POST',[],[],$route))===true,'media needs edit not create');$meta['_weact_client_permissions'][0]['resources']['adopt']['edit']=false;status(A::managePermission(new Request('POST',[],[],$route)),403);$meta['_weact_client_permissions'][0]['resources']['adopt']['edit']=true;}
check(A::managePermission(new Request('HEAD'))===true,'native read HEAD');
check(A::managePermission(new Request('PUT'))===true,'gallery edit');status(A::managePermission(new Request('DELETE')),403);status(A::managePermission(new Request('PATCH')),403);status(A::managePermission(),403);
$meta['_weact_client_permissions'][0]['resources']['adopt']['create']=true;check(A::managePermission(new Request('POST'))===true,'create explicit');
A::register();foreach($routes as $key=>$config)if(str_contains($key,' /manage/'))check($config['permission_callback']===[A::class,'managePermission'],'every manage route checked');
echo 'Next CMS animal menu policy '.$count.' assertions passed'.PHP_EOL;
}
