<?php
declare(strict_types=1);
namespace {
class WP_Error {public function __construct(public string $code,public string $message,public array $data=[]) {}}
class WP_User {public function __construct(public int $ID,public array $roles=['weact_client'],public string $display_name='Fixture') {}}
class WP_Post {public int $ID=10,$post_author=7,$post_parent=0;public string $post_type='weact_story',$post_status='draft',$post_password='',$post_name='owner',$post_title='Owner',$post_content='<p>Private owner</p>',$post_excerpt='',$post_date='2026-10-10 09:00:00',$post_date_gmt='2026-10-10 00:00:00',$post_modified='2026-10-10 09:00:00',$post_modified_gmt='2026-10-10 00:00:00';}
define('LOGGED_IN_COOKIE','fixture_cookie');
$checks=0;$actor=8;$valid=true;$readCap=true;$userMeta=[];$posts=[];$meta=[];$afterRead=null;$cacheEvents=[];
function check($ok,$label){$GLOBALS['checks']++;if(!$ok)throw new \RuntimeException($label);}
function get_current_user_id(){return $GLOBALS['actor'];}
function wp_set_current_user($id){$GLOBALS['actor']=$id;return get_userdata($id);}
function get_userdata($id){return $id>0?new WP_User($id):false;}
function wp_validate_auth_cookie($cookie,$scheme){return $GLOBALS['valid'] && $cookie==='signed' && $scheme==='logged_in'?$GLOBALS['cookieActor']:false;}
function wp_parse_auth_cookie($cookie,$scheme){return ['expiration'=>(string)(time()+600)];}
function home_url($path='/'){return 'https://weact-new.devfor.link'.$path;}
function wp_create_nonce($action){return 'abc1234567';}
function user_can($user,$cap,...$args){return $cap==='read' && $GLOBALS['readCap'];}
function current_user_can($cap,...$args){return false;}
function get_user_meta($id,$key,$single=true){$value=$GLOBALS['userMeta'][$id][$key]??'';return $single?$value:($value===''?[]:[$value]);}
function get_post_meta($id,$key,$single=true){$value=$GLOBALS['meta'][$id][$key]??null;return $single?($value??''):($value===null?[]:[$value]);}
function get_post($id){return $GLOBALS['posts'][$id]??null;}
function clean_user_cache($id){$GLOBALS['cacheEvents'][]=['user',$id];}
function clean_post_cache($id){$GLOBALS['cacheEvents'][]=['post',$id];}
function wp_cache_delete($id,$group){$GLOBALS['cacheEvents'][]=[$group,$id];}
function wp_strip_all_tags($value){return strip_tags($value);}
function wp_is_post_autosave($post){return false;}
function wp_get_post_revisions($id,$args){$rows=[100=>clone $GLOBALS['posts'][100]];if(is_callable($GLOBALS['afterRead']))($GLOBALS['afterRead'])();return $rows;}
function resetFixture($own=false,$edit=true){
 $GLOBALS['actor']=$GLOBALS['cookieActor']=$own?7:8;$GLOBALS['valid']=true;$GLOBALS['readCap']=true;$GLOBALS['afterRead']=null;$GLOBALS['cacheEvents']=[];
 $_COOKIE[LOGGED_IN_COOKIE]='signed';$run='a1421946-9047-4c01-b648-994433365967';
 $post=new WP_Post();$revision=clone$post;$revision->ID=100;$revision->post_parent=10;$revision->post_type='revision';$revision->post_status='inherit';$revision->post_name='10-revision-v1';$revision->post_title=$own?'Private history':'<b>Private history</b>';
 $GLOBALS['posts']=[10=>$post,100=>$revision];
 $GLOBALS['meta']=[10=>['_weact_public_id'=>$run,'_weact_next_cms_fixture_run'=>$run],100=>['_weact_next_cms_revision_featured'=>'0','_weact_next_cms_revision_lifecycle'=>['version'=>1,'status'=>'draft','date'=>$revision->post_date,'dateGmt'=>$revision->post_date_gmt]]];
 $GLOBALS['userMeta']=[];$GLOBALS['userMeta'][$GLOBALS['actor']]=['_weact_client_permissions'=>['version'=>1,'resources'=>['stories.rescue'=>['view'=>true,'edit'=>$edit],'stories.press'=>['view'=>true]]],'_weact_next_cms_fixture_restore_grant'=>['version'=>1,'run'=>$run,'resources'=>['stories.rescue'],'expiresAt'=>time()+300]];
}
}
namespace Weact {
class CmsMutation {static function ordinaryEnabled(){return false;}
 static function enabled(){return true;}
 static function editable($p){return $p->post_author===\get_current_user_id() && in_array($p->post_status,['draft','publish'],true);}
 static function supported($html,$p){return true;}
 static function error($code,$status){return new \WP_Error($code,'',['status'=>$status]);}
}
}
namespace {
require __DIR__.'/../../wp-content/plugins/weact-core/src/CmsCategory.php';
require __DIR__.'/../../wp-content/plugins/weact-core/src/CmsBridge.php';
require __DIR__.'/../../wp-content/plugins/weact-core/src/CmsRevision.php';
use Weact\CmsBridge as B;
$query=['resource'=>'stories.rescue','id'=>'10'];
foreach([[false,true],[true,false]]as[$own,$edit]){
 resetFixture($own,$edit);$result=B::revisions($query);
 check(is_array($result) && $result['contentId']==='wp:10' && count($result['items'])===1,'authorized metadata-only history remains visible');
 check($result['items'][0]===['id'=>100,'parentId'=>10,'title'=>'Private history','modifiedAt'=>'2026-10-10T00:00:00Z'],'metadata only never contains preview/body/restore authority');
 check(!isset($result['version'],$result['canRestore']),'metadata-only response does not promote restore');
}
foreach(['token','disabled','view','readCap','category','removed']as$mode){
 resetFixture();$afterRead=static function()use($mode){
  $actor=$GLOBALS['actor'];
  if($mode==='token')$GLOBALS['valid']=false;
  if($mode==='disabled')$GLOBALS['userMeta'][$actor]['_weact_client_disabled']='1';
  if($mode==='view')$GLOBALS['userMeta'][$actor]['_weact_client_permissions']['resources']['stories.rescue']['view']=false;
  if($mode==='readCap')$GLOBALS['readCap']=false;
  if($mode==='category')$GLOBALS['meta'][10]['_weact_board_tab']='press';
  if($mode==='removed')unset($GLOBALS['posts'][10]);
 };
 $result=B::revisions($query);$expected=match($mode){'token','disabled'=>401,'view','readCap'=>403,default=>404};
 check($result instanceof WP_Error && $result->data['status']===$expected,'metadata-only after-read '.$mode.' gate');
 check(!isset($result->items),'rejected metadata is not returned');
}
resetFixture();$result=B::revisions($query);check(in_array(['user',8],$cacheEvents,true) && in_array(['post',10],$cacheEvents,true),'metadata-only authorization reloads user and owner caches');
resetFixture(true);$result=B::revisions($query);check(is_array($result) && $result['canRestore']===true && isset($result['version']),'existing owner restore authority preserved');check($result['items'][0]['restorable']===true && isset($result['items'][0]['revisionVersion']),'controlled row retains revision proof');
foreach(['token','disabled','view','edit','author','body','grant']as$mode){
 resetFixture(true);$afterRead=static function()use($mode){
  if($mode==='token')$GLOBALS['valid']=false;
  if($mode==='disabled')$GLOBALS['userMeta'][7]['_weact_client_disabled']='1';
  if($mode==='view' || $mode==='edit')$GLOBALS['userMeta'][7]['_weact_client_permissions']['resources']['stories.rescue'][$mode]=false;
  if($mode==='author')$GLOBALS['posts'][10]->post_author=8;
  if($mode==='body')$GLOBALS['posts'][10]->post_content='<p>Changed</p>';
  if($mode==='grant')$GLOBALS['userMeta'][7]['_weact_next_cms_fixture_restore_grant']['resources']=[];
 };
 $result=B::revisions($query);$expected=match($mode){'token','disabled'=>401,'body'=>409,default=>403};
 check($result instanceof WP_Error && $result->data['status']===$expected,'controlled after-read '.$mode.' gate');
}
echo 'Next CMS bridge revisions refresh '.$checks." assertions passed\n";
}
