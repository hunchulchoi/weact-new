<?php
declare(strict_types=1);
namespace {
class WP_Error {public function __construct(public string $code,public string $message,public array $data=[]) {}}
class WP_User {public function __construct(public int $ID,public array $roles=['weact_client'],public string $display_name='Fixture') {}public array $allcaps=[];}
class WP_Post {public int $ID=10,$post_author=7,$post_parent=0;public string $post_type='weact_story',$post_status='draft',$post_password='',$post_name='owner',$post_title='Owner',$post_content='<p>Private owner</p>',$post_excerpt='',$post_date='2026-10-10 09:00:00',$post_date_gmt='2026-10-10 00:00:00',$post_modified='2026-10-10 09:00:00',$post_modified_gmt='2026-10-10 00:00:00';}
define('LOGGED_IN_COOKIE','fixture_cookie');
$checks=0;$actor=8;$valid=true;$readCap=true;$userMeta=[];$posts=[];$meta=[];$afterRead=null;$cacheEvents=[];
function check($ok,$label){$GLOBALS['checks']++;if(!$ok)throw new \RuntimeException($label);}
function get_current_user_id(){return $GLOBALS['actor'];}
function wp_set_current_user($id){$GLOBALS['actor']=$id;return get_userdata($id);}
function get_userdata($id){if($id<1)return false;$user=new WP_User($id,$GLOBALS['roles']??['weact_client']);$user->allcaps=$GLOBALS['userCaps']??[];return $user;}
function wp_validate_auth_cookie($cookie,$scheme){return $GLOBALS['valid'] && $cookie==='signed' && $scheme==='logged_in'?$GLOBALS['cookieActor']:false;}
function wp_parse_auth_cookie($cookie,$scheme){return ['expiration'=>(string)(time()+600)];}
function home_url($path='/'){return 'https://weact-new.devfor.link'.$path;}
function wp_create_nonce($action){return 'abc1234567';}
function user_can($user,$cap,...$args){return match($cap){'read'=>$GLOBALS['readCap'],'edit_weact_contents'=>$GLOBALS['nativeEdit']??false,'read_post'=>!in_array($args[0]??0,$GLOBALS['deniedPosts']??[],true),default=>false};}
function current_user_can($cap,...$args){return false;}
function get_user_meta($id,$key,$single=true){$value=$GLOBALS['userMeta'][$id][$key]??'';return $single?$value:($value===''?[]:[$value]);}
function get_post_meta($id,$key,$single=true){if($key==='_weact_cms_import_source_url' && isset($GLOBALS['sortHook']) && ++$GLOBALS['sourceReads']===5)($GLOBALS['sortHook'])();$value=$GLOBALS['meta'][$id][$key]??null;return $single?($value??''):($value===null?[]:[$value]);}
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
class CmsMutation {
 static function enabled(){return true;}
 static function ordinaryEnabled(){return false;}
 static function editable($p){return $p->post_author===\get_current_user_id() && in_array($p->post_status,['draft','publish'],true);}
 static function supported($html,$p){return true;}
}
class CmsCreate {
 static function canCreate($resource){$result=CmsBridge::creationPermission($resource)===true && ($GLOBALS['createGrant']??true);if($resource==='stories.press' && isset($GLOBALS['workspaceHook'])){$hook=$GLOBALS['workspaceHook'];unset($GLOBALS['workspaceHook']);$hook();}return $result;}
}
}
namespace {
function get_posts($args){$rows=array_values($GLOBALS['posts']);if(isset($GLOBALS['enumerationHook']))($GLOBALS['enumerationHook'])();return $rows;}
function resetList(){
 resetFixture(true);$GLOBALS['roles']=['weact_client'];$GLOBALS['nativeEdit']=false;$GLOBALS['deniedPosts']=[];$GLOBALS['sourceReads']=0;$GLOBALS['userCaps']=['read'=>true,'edit_weact_contents'=>true];$GLOBALS['createGrant']=true;
 unset($GLOBALS['enumerationHook'],$GLOBALS['sortHook'],$GLOBALS['workspaceHook']);
 $first=$GLOBALS['posts'][10];$first->post_title='B title';$second=clone$first;$second->ID=11;$second->post_author=8;$second->post_title='A title';$other=clone$first;$other->ID=12;$other->post_title='Other board';
 $GLOBALS['posts']=[10=>$first,11=>$second,12=>$other];
 $GLOBALS['meta'][11]=$GLOBALS['meta'][10];$GLOBALS['meta'][10]['_weact_board_tab']=$GLOBALS['meta'][11]['_weact_board_tab']='rescue';$GLOBALS['meta'][12]=['_weact_board_tab'=>'press'];
 $GLOBALS['userMeta'][7]['_weact_client_permissions']['resources']['stories.rescue']=['view'=>true,'edit'=>true,'create'=>true];
}
function revoke($mode){
 if($mode==='nativeCaps')$GLOBALS['userCaps']['edit_weact_contents']=false;
 if($mode==='createGrant')$GLOBALS['createGrant']=false;
 if($mode==='token')$GLOBALS['valid']=false;
 if($mode==='disabled')$GLOBALS['userMeta'][7]['_weact_client_disabled']='1';
 if($mode==='readCap')$GLOBALS['readCap']=false;
 if($mode==='view' || $mode==='edit' || $mode==='create')$GLOBALS['userMeta'][7]['_weact_client_permissions']['resources']['stories.rescue'][$mode]=false;
 if($mode==='allView')foreach($GLOBALS['userMeta'][7]['_weact_client_permissions']['resources']as&$row)$row['view']=false;
 if($mode==='role'){$GLOBALS['roles']=['subscriber'];$GLOBALS['deniedPosts']=[10,11];}
 if($mode==='postRead')$GLOBALS['deniedPosts']=[10,11];
}
require __DIR__.'/../../wp-content/plugins/weact-core/src/CmsCategory.php';
require __DIR__.'/../../wp-content/plugins/weact-core/src/CmsBridge.php';
use Weact\CmsBridge as B;
$query=['resource'=>'stories.rescue','sort'=>'published_desc'];
resetList();$page=B::items($query);check(is_array($page) && $page['total']===2 && count($page['items'])===2,'normal shared-resource inventory has correct total');check(array_column($page['items'],'id')===['wp:11','wp:10'],'published same-date stable ID sort preserved');check($page['items'][0]['operations']['edit']===false && $page['items'][1]['operations']['edit']===true,'only own fixture gets write operations');
$part=B::items(['resource'=>'stories.rescue','sort'=>'title_asc','page'=>'1','perPage'=>'1']);check($part['total']===2 && $part['items'][0]['id']==='wp:11' && $part['hasMore'],'first page preserves title sort and full authorized total');$part=B::items(['resource'=>'stories.rescue','sort'=>'title_asc','page'=>'2','perPage'=>'1']);check($part['items'][0]['id']==='wp:10' && !$part['hasMore'],'second page preserves authorized pagination');
foreach(['enumeration','sort']as$phase)foreach(['token','disabled','readCap','view','edit','role','nativeCaps']as$mode){
 resetList();$hook=static fn()=>revoke($mode);if($phase==='enumeration')$enumerationHook=$hook;else $sortHook=$hook;
 $result=B::items($query);$expected=in_array($mode,['token','disabled'],true)?401:403;
 check($result instanceof WP_Error && $result->data['status']===$expected,'items '.$phase.' '.$mode.' fresh authority');check(!is_array($result),'denial returns no private items/total/page');
}
resetList();$ws=B::workspace();check(is_array($ws) && array_column($ws['resources'],'id')===['stories.rescue','stories.press'],'normal authorized resource menu retained');check($ws['resources'][0]['operations']['create']===true && $ws['resources'][1]['operations']['create']===false,'normalized resource creation authority retained');
foreach(['token','disabled','readCap','view','allView','edit','create','role','nativeCaps','createGrant']as$mode){resetList();$workspaceHook=static fn()=>revoke($mode);$result=B::workspace();$expected=in_array($mode,['token','disabled'],true)?401:403;check($result instanceof WP_Error && $result->data['status']===$expected,'workspace final enumeration '.$mode.' authority');}
resetList();$userMeta[7]['_weact_client_permissions']['resources']['stories.rescue']['edit']=false;$result=B::items($query);check(is_array($result) && $result['total']===2,'stable view-only authority preserves shared authorized rows');check(array_column(array_column($result['items'],'operations'),'edit')===[false,false],'stable view-only authority returns no stale editor grants');
resetList();$result=B::items($query);check(in_array(['user',7],$cacheEvents,true),'list refresh clears actor/policy cache before returning');
echo 'Next CMS bridge list refresh '.$checks." assertions passed\n";
}
