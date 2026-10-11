<?php
declare(strict_types=1);
namespace {
class WP_Error {public function __construct(public string $code,public string $message,public array $data=[]) {}}
class WP_User {public array $roles=['weact_client'],$allcaps=['read'=>true];public string $display_name='Synthetic reader';public function __construct(public int $ID) {}}
class WP_Post {public int $ID=10,$post_author=7;public string $post_type='weact_story',$post_status='publish',$post_password='',$post_name='owned',$post_title='합성 사진 글',$post_content='',$post_excerpt='',$post_date='2026-10-10 09:00:00',$post_date_gmt='2026-10-10 00:00:00',$post_modified_gmt='2026-10-10 00:00:00';}
define('LOGGED_IN_COOKIE','fixture_cookie');$checks=0;
function check($ok,$label){$GLOBALS['checks']++;if(!$ok)throw new RuntimeException($label);}
function get_current_user_id(){return $GLOBALS['actor'];}function wp_set_current_user($id){$GLOBALS['actor']=$id;}
function get_userdata($id){if($id<1)return false;$u=new WP_User($id);$u->roles=$GLOBALS['roles'];$u->allcaps=$GLOBALS['caps'];return$u;}
function user_can($u,$cap,...$args){return $GLOBALS['caps'][$cap]??false;}function current_user_can($cap,...$args){return user_can(get_userdata(get_current_user_id()),$cap,...$args);}
function get_user_meta($id,$key,$single=true){$value=$GLOBALS['userMeta'][$id][$key]??'';return $single?$value:($value===''?[]:[$value]);}
function metadata_exists($type,$id,$key){return array_key_exists($key,$GLOBALS['userMeta'][$id]??[]);}
function get_post_meta($id,$key,$single=true){$v=$GLOBALS['meta'][$id][$key]??'';if($GLOBALS['postMetaHook'] && $key==='_weact_next_cms_version'){$h=$GLOBALS['postMetaHook'];$GLOBALS['postMetaHook']=null;$h();}return$v;}
function get_post($id){$p=$GLOBALS['posts'][$id]??null;return $p?clone$p:null;}
function wp_validate_auth_cookie($cookie,$scheme){if($GLOBALS['authHook']){$h=$GLOBALS['authHook'];$GLOBALS['authHook']=null;$h();}return $GLOBALS['valid']&&$cookie==='signed'&&$scheme==='logged_in'?$GLOBALS['cookieActor']:false;}
function wp_parse_auth_cookie($cookie,$scheme){return ['expiration'=>(string)$GLOBALS['expiresAt']];}
function clean_user_cache($id){}function clean_post_cache($id){}function wp_cache_delete($id,$group){}
function wp_create_nonce($action){return 'synthetic_nonce';}function wp_strip_all_tags($s){return strip_tags($s);}function home_url($p='/'){return 'https://weact-new.devfor.link'.$p;}
function resetFixture(){
 $GLOBALS['actor']=$GLOBALS['cookieActor']=7;$GLOBALS['valid']=true;$GLOBALS['expiresAt']=time()+3600;$GLOBALS['roles']=['weact_client'];$GLOBALS['caps']=['read'=>true];
 $GLOBALS['renderCalls']=$GLOBALS['storageReads']=$GLOBALS['storageWrites']=0;$GLOBALS['lateHook']=$GLOBALS['postMetaHook']=$GLOBALS['authHook']=null;
 $_COOKIE[LOGGED_IN_COOKIE]='signed';$p=new WP_Post;$p->post_content="<!-- wp:image {\"id\":99,\"sizeSlug\":\"large\"} -->\r\n<figure><img src=\"/?weact-cms-media=99\" /></figure>\r\n<!-- /wp:image -->";$GLOBALS['posts']=[10=>$p];
 $GLOBALS['meta']=[10=>['_weact_board_tab'=>'rescue','_weact_public_id'=>'12345678-1234-4234-8234-123456789abc','_weact_next_cms_fixture_run'=>'22345678-1234-4234-8234-123456789abc']];
 $GLOBALS['userMeta']=[7=>['_weact_client_permissions'=>['version'=>1,'resources'=>['stories.rescue'=>['view'=>true,'create'=>false,'edit'=>false,'delete'=>false]]]]];
}
function scopeFixture(){$GLOBALS['userMeta'][7]['_weact_next_cms_demo_scope']=['version'=>1,'actor'=>7,'run'=>$GLOBALS['meta'][10]['_weact_next_cms_fixture_run'],'expiresAt'=>time()+3600,'resources'=>['stories.rescue'=>['10'=>$GLOBALS['meta'][10]['_weact_public_id']]]];}
function invokeCanonical(){return Weact\CmsBridge::detail(['resource'=>'stories.rescue','id'=>'10','format'=>'canonical']);}
function denied($result,int $status){check($result instanceof WP_Error&&$result->data['status']===$status,'safe denied response');}
}
namespace Weact {
class CmsMedia {function featuredForBridge($p,$r){return null;}static function renderBody($html,$id,$unused){++$GLOBALS['renderCalls'];return '<picture>responsive display</picture>';}}
class Cms {static function isPublicPost($p){return $p->post_status==='publish';}}
class CmsMutation {static function ordinaryEnabled(){return false;}static function enabled(){return false;}static function editable($p){return false;}static function supported($html,$p){return true;}}
class CmsVisibility {static function workerActive(){return false;}static function workerOwns($r,$id){return true;}static function flags($p){if($GLOBALS['lateHook']){$h=$GLOBALS['lateHook'];$GLOBALS['lateHook']=null;$h();}return ['private'=>false,'draft'=>false,'schedule'=>false,'cancelSchedule'=>false];}static function scheduledAt($p){return null;}}
class Storage {function __construct(){throw new \RuntimeException('No storage access allowed');}}
}
namespace {
require __DIR__.'/../../wp-content/plugins/weact-core/src/CmsCategory.php';require __DIR__.'/../../wp-content/plugins/weact-core/src/CmsDemoScope.php';require __DIR__.'/../../wp-content/plugins/weact-core/src/CmsBridge.php';
resetFixture();$raw=$posts[10]->post_content;$r=invokeCanonical();check(is_array($r)&&$r['html']===$raw,'canonical original bytes including block ID and CRLF');check($renderCalls===0,'no public rendering for canonical');
check($r['operations']===['view'=>true,'create'=>false,'edit'=>false,'delete'=>false],'view adds no edit or create grant');check($r['version']===Weact\CmsBridge::version($posts[10]),'same native canonical version');
resetFixture();$r=Weact\CmsBridge::detail(['resource'=>'stories.rescue','id'=>10]);check(is_array($r)&&$r['html']==='<picture>responsive display</picture>'&&$renderCalls===1,'absent format keeps public responsive display');
foreach(['draft','private','future','trash']as$status){resetFixture();$posts[10]->post_status=$status;$r=invokeCanonical();check(is_array($r)&&$r['html']===($status==='trash'?'':$posts[10]->post_content),'native readable status canonical');check($renderCalls===0,'canonical bypasses display formatter');}
foreach([null,'','Canonical','responsive','canonical ',true,1,[],['canonical']]as$value){resetFixture();denied(Weact\CmsBridge::detail(['resource'=>'stories.rescue','id'=>10,'format'=>$value]),400);check($renderCalls===0,'invalid format causes no rendering');}
resetFixture();denied(Weact\CmsBridge::detail(['resource'=>'stories.rescue','id'=>10,'format'=>'canonical','unknown'=>'x']),400);
resetFixture();$valid=false;denied(invokeCanonical(),401);resetFixture();$userMeta[7]['_weact_client_permissions']['resources']['stories.rescue']['view']=false;denied(invokeCanonical(),403);
resetFixture();$meta[10]['_weact_board_tab']='press';denied(invokeCanonical(),404);resetFixture();scopeFixture();$posts[10]->post_author=8;denied(invokeCanonical(),404);
foreach([false,true]as$scoped)foreach(['token','disabled','read','view','roles','caps','scope','body','title','status','author','uuid','removed']as$case){
 resetFixture();if($scoped)scopeFixture();$lateHook=static function()use($case){
  if($case==='token')$GLOBALS['valid']=false;if($case==='disabled')$GLOBALS['userMeta'][7]['_weact_client_disabled']='1';
  if($case==='read')$GLOBALS['caps']['read']=false;if($case==='view')$GLOBALS['userMeta'][7]['_weact_client_permissions']['resources']['stories.rescue']['view']=false;
  if($case==='roles')$GLOBALS['roles']=['subscriber'];if($case==='caps')$GLOBALS['caps']['edit_weact_contents']=true;
  if($case==='scope')$GLOBALS['userMeta'][7]['_weact_next_cms_demo_scope']=['version'=>1];
  if($case==='body')$GLOBALS['posts'][10]->post_content='<p>new body</p>';if($case==='title')$GLOBALS['posts'][10]->post_title='new title';
  if($case==='status')$GLOBALS['posts'][10]->post_status='private';if($case==='author')$GLOBALS['posts'][10]->post_author=8;
  if($case==='uuid')$GLOBALS['meta'][10]['_weact_public_id']='32345678-1234-4234-8234-123456789abc';if($case==='removed')unset($GLOBALS['posts'][10]);
 };$r=invokeCanonical();check($r instanceof WP_Error,'late actor/native owner cannot return old canonical body');check($renderCalls===0,'late denial no display call');
}
resetFixture();$lateHook=static function(){$GLOBALS['postMetaHook']=static function(){$GLOBALS['valid']=false;};};denied(invokeCanonical(),401);
foreach(['body','uuid']as$case){resetFixture();$lateHook=static function()use($case){$GLOBALS['postMetaHook']=static function()use($case){if($case==='body')$GLOBALS['posts'][10]->post_content='<p>late version scan</p>';else $GLOBALS['meta'][10]['_weact_public_id']='42345678-1234-4234-8234-123456789abc';};};check(invokeCanonical() instanceof WP_Error,'owner changes during last version scan cannot finish');}
resetFixture();scopeFixture();$userMeta[7]['_weact_next_cms_demo_scope']['expiresAt']=1;denied(invokeCanonical(),403);
check($storageReads===0&&$storageWrites===0,'canonical adds no storage operations');
echo 'Canonical detail '.$checks." assertions passed\n";
}
