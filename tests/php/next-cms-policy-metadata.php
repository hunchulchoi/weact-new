<?php
declare(strict_types=1);
define('LOGGED_IN_COOKIE','logged');
class WP_Error {public function __construct(public string $code,public string $message='',public array $data=[]){}}
class WP_User {public int $ID=7;public array $roles=['weact_operator'];public string $display_name='운영자';}
class WP_Post {public int $ID=10;public string $post_type='weact_story',$post_status='draft';}
$count=0;$actor=new WP_User;$current=7;$rows=[];$failKey=null;$throwKey=null;$shapeKey=null;$shapeValue=null;$after=null;$caps=['read'=>true,'edit_weact_contents'=>true,'publish_weact_contents'=>true,'read_post'=>true,'edit_post'=>true];
function check(bool $ok):void{++$GLOBALS['count'];if(!$ok)throw new RuntimeException('Policy metadata assertion failed');}
function denied(mixed $value):void{check($value instanceof WP_Error && in_array($value->data['status'],[401,403,503],true));}
function get_userdata($id){return $id===7?$GLOBALS['actor']:false;}
function get_current_user_id(){return $GLOBALS['current'];}
function wp_set_current_user($id){$GLOBALS['current']=$id;}
function wp_validate_auth_cookie($c,$type){return $c==='signed'?7:false;}
function wp_parse_auth_cookie($c,$type){return ['expiration'=>(string)(time()+3600),'token'=>'token'];}
function wp_create_nonce($action){return 'nonce12345';}
function user_can($u,$cap,...$args){return ($GLOBALS['caps'][$cap]??false)===true;}
function current_user_can($cap,...$args){return user_can($GLOBALS['actor'],$cap,...$args);}
function clean_user_cache($id){}
function wp_cache_delete($id,$group){}
function get_user_meta($id,$key,$single=false){if($GLOBALS['throwKey']===$key)throw new RuntimeException('PRIVATE SQL FAILURE');if($GLOBALS['failKey']===$key)$GLOBALS['wpdb']->last_error='PRIVATE SQL FAILURE';if(is_callable($GLOBALS['after']))($GLOBALS['after'])($key,$single);if(!$single && $GLOBALS['shapeKey']===$key)return $GLOBALS['shapeValue'];$rows=$GLOBALS['rows'][$key]??[];return $single?($rows[0]??''):$rows;}
function get_post_meta($id,$key,$single=true){return $key==='_weact_board_tab'?'rescue':'';}
function get_post($id){return $id===10?new WP_Post:false;}
function home_url($path='/'){return 'https://weact-new.devfor.link'.$path;}
require __DIR__.'/../../wp-content/plugins/weact-core/src/CmsCategory.php';require __DIR__.'/../../wp-content/plugins/weact-core/src/CmsLogout.php';require __DIR__.'/../../wp-content/plugins/weact-core/src/CmsBridge.php';
use Weact\CmsBridge as B;
$predicate=new ReflectionMethod(B::class,'policyAllows');
function allows(string $resource='stories.rescue',string $operation='view'):bool{return $GLOBALS['predicate']->invoke(null,$resource,$operation);}
function seed():void{$GLOBALS['actor']=new WP_User;$GLOBALS['current']=7;$GLOBALS['rows']=[];$GLOBALS['failKey']=null;$GLOBALS['throwKey']=null;$GLOBALS['shapeKey']=null;$GLOBALS['shapeValue']=null;$GLOBALS['after']=null;$GLOBALS['wpdb']=(object)['last_error'=>''];$_COOKIE[LOGGED_IN_COOKIE]='signed';$GLOBALS['caps']=['read'=>true,'edit_weact_contents'=>true,'publish_weact_contents'=>true,'read_post'=>true,'edit_post'=>true];}
$allow=['version'=>1,'resources'=>['stories.rescue'=>['view'=>true,'edit'=>true,'publish'=>true],'popups'=>['view'=>true,'create'=>true,'edit'=>true],'schedules'=>['view'=>true,'edit'=>true]]];
seed();check(allows());check(is_array(B::session()));check(B::publicationPermission(new WP_Post,'publish')===true);check(B::visibilityPermission(new WP_Post,'private')===true);
seed();$caps['edit_weact_contents']=false;check(!allows());
seed();$actor->roles=['weact_client'];check(!allows());denied(B::session());
seed();$rows['_weact_client_permissions']=[$allow];check(allows());check(allows('stories.rescue','edit'));check(B::managementPermission('popups','create')===true);check(B::managementPermission('schedules','stop')===true);check(B::publicationPermission(new WP_Post,'publish')===true);
seed();$rows['_weact_client_permissions']=[$allow];$rows['_weact_client_permissions'][0]['resources']['stories.rescue']['view']=false;check(!allows());check(!allows('stories.rescue','edit'));denied(B::publicationPermission(new WP_Post,'publish'));
foreach(['policy-duplicate','disabled-duplicate','policy-sql','disabled-sql','policy-throw','disabled-throw','bad-version','bad-resource','bad-view','bad-edit','bad-publish','bad-account','bad-disabled']as$case){seed();$rows['_weact_client_permissions']=[$allow];if($case==='policy-duplicate')$rows['_weact_client_permissions'][]=['version'=>1,'resources'=>[]];elseif($case==='disabled-duplicate')$rows['_weact_client_disabled']=['0','1'];elseif($case==='policy-sql')$failKey='_weact_client_permissions';elseif($case==='disabled-sql')$failKey='_weact_client_disabled';elseif($case==='policy-throw')$throwKey='_weact_client_permissions';elseif($case==='disabled-throw')$throwKey='_weact_client_disabled';elseif($case==='bad-version')$rows['_weact_client_permissions'][0]['version']=2;elseif($case==='bad-resource')$rows['_weact_client_permissions'][0]['resources']['stories.rescue']='allow';elseif($case==='bad-account')$rows['_weact_client_permissions'][0]['accounts']=['create'=>'true'];elseif($case==='bad-disabled')$rows['_weact_client_disabled']=[true];else$rows['_weact_client_permissions'][0]['resources']['stories.rescue'][substr($case,4)]='true';
 check(!allows());denied(B::session());denied(B::managementSession('popups'));denied(B::publicationPermission(new WP_Post,'publish'));denied(B::visibilityPermission(new WP_Post,'private'));}
foreach(['_weact_client_permissions','_weact_client_disabled']as$key)foreach([false,null,'',new stdClass,[2=>$allow]]as$value){seed();$shapeKey=$key;$shapeValue=$value;check(!allows());denied(B::session());}
foreach([[],null,'',false,['version'=>1],['version'=>1,'resources'=>null]]as$value){seed();$rows['_weact_client_permissions']=[$value];if($value===''||$value===null)check(allows());else check(!allows());}
seed();$rows['_weact_client_disabled']=['1'];check(!allows());denied(B::session());
// Late ambiguity cannot choose an unconfigured operator fallback for publication.
seed();$read=0;$after=function($key,$single)use(&$read,$allow){if($key==='_weact_client_permissions' && ++$read===5)$GLOBALS['rows'][$key]=[$allow,[]];};denied(B::publicationPermission(new WP_Post,'publish'));
seed();$read=0;$after=function($key,$single)use(&$read,$allow){if($key==='_weact_client_permissions' && ++$read===5)$GLOBALS['rows'][$key]=[$allow,[]];};denied(B::visibilityPermission(new WP_Post,'private'));
// Ordinary operator fallback remains capability-specific when no policy exists.
seed();$caps['publish_weact_contents']=false;denied(B::publicationPermission(new WP_Post,'publish'));denied(B::visibilityPermission(new WP_Post,'private'));
seed();$rows['_weact_client_permissions']=[$allow];$caps['publish_weact_contents']=false;check(B::publicationPermission(new WP_Post,'publish')===true);
foreach(['resources-count','bytes','depth','references','unknown-object','unknown-invalid-flag']as$case){seed();$policy=$allow;if($case==='resources-count')$policy['resources']=array_fill_keys(range('a','z'),[])+array_combine(array_map(fn($i)=>'scope'.$i,range(1,101)),array_fill(0,101,[]));elseif($case==='bytes')$policy['opaque']=str_repeat('a',65537);elseif($case==='depth'){$deep='x';for($i=0;$i<20;++$i)$deep=['x'=>$deep];$policy['opaque']=$deep;}elseif($case==='references'){$alias=true;$policy['resources']['stories.rescue']['view']=&$alias;}elseif($case==='unknown-object')$policy['opaque']=new stdClass;else $policy['resources']['home']=['edit'=>'true'];$rows['_weact_client_permissions']=[$policy];check(!allows());denied(B::session());}
seed();$rows['_weact_client_permissions']=[$allow];$rows['_weact_client_permissions'][0]['opaque']=['future'=>true];check(allows());
seed();$failKey='_weact_client_permissions';$error=B::session();check(!str_contains(json_encode($error),'PRIVATE SQL FAILURE'));
check(!defined('ABSPATH'));echo "CMS policy metadata $count assertions passed\n";
