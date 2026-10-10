<?php
declare(strict_types=1);
namespace {
class WP_Error {public function __construct(public string $code,public string $message,public array $data=[]) {}}
class WP_User {public array $roles=['weact_client'],$allcaps=['read'=>true];public string $display_name='Synthetic reader';public function __construct(public int $ID) {}}
class WP_Post {public int $ID=10,$post_author=7,$post_parent=0;public string $post_type='weact_story',$post_status='draft',$post_password='',$post_name='fixture',$post_title='Synthetic private title',$post_content='<p>Synthetic private body</p>',$post_excerpt='',$post_date='2026-10-10 09:00:00',$post_date_gmt='2026-10-10 00:00:00',$post_modified='2026-10-10 09:00:00',$post_modified_gmt='2026-10-10 00:00:00';}
define('LOGGED_IN_COOKIE','fixture_cookie');
$checks=0;$actor=7;$meta=[];$userMeta=[];$posts=[];$hook=null;$postHook=null;$revisionHook=null;$mediaHook=null;
function check($ok,$label){$GLOBALS['checks']++;if(!$ok)throw new RuntimeException($label);}
function get_current_user_id(){return $GLOBALS['actor'];}
function wp_set_current_user($id){$GLOBALS['actor']=$id;return get_userdata($id);}
function get_userdata($id){return $id>0?new WP_User($id):false;}
function get_user_meta($id,$key,$single=true){$value=$GLOBALS['userMeta'][$id][$key]??'';return $single?$value:($value===''?[]:[$value]);}
function metadata_exists($type,$id,$key){return $type==='user'&&array_key_exists($key,$GLOBALS['userMeta'][$id]??[]);}
function get_post_meta($id,$key,$single=true){$value=$GLOBALS['meta'][$id][$key]??'';if(is_callable($GLOBALS['postHook'])&&$key==='_weact_public_id'){$h=$GLOBALS['postHook'];$GLOBALS['postHook']=null;$h();}return $single?$value:($value===''?[]:[$value]);}
function get_post($id){return $GLOBALS['posts'][$id]??null;}
function get_posts($args){$rows=array_values($GLOBALS['posts']);if(is_callable($GLOBALS['hook'])){$h=$GLOBALS['hook'];$GLOBALS['hook']=null;$h();}return $rows;}
function wp_get_post_revisions($id,$args){$row=clone $GLOBALS['posts'][$id];$row->ID=100;$row->post_parent=$id;$row->post_type='revision';if(is_callable($GLOBALS['revisionHook'])){$h=$GLOBALS['revisionHook'];$GLOBALS['revisionHook']=null;$h();}return [100=>$row];}
function wp_validate_auth_cookie($cookie,$scheme){return $cookie==='signed'?7:false;}
function wp_parse_auth_cookie($cookie,$scheme){return ['expiration'=>(string)(time()+3600)];}
function user_can($user,$cap,...$args){return in_array($cap,['read','read_post'],true);}
function current_user_can($cap,...$args){return false;}
function clean_user_cache($id){}
function clean_post_cache($id){}
function wp_cache_delete($id,$group){}
function home_url($path='/'){return 'https://weact-new.devfor.link'.$path;}
function wp_create_nonce($action){return 'synthetic_nonce';}
function wp_strip_all_tags($html){return strip_tags($html);}
function resetFixture(){
 $GLOBALS['actor']=7;$_COOKIE[LOGGED_IN_COOKIE]='signed';$GLOBALS['hook']=$GLOBALS['postHook']=$GLOBALS['revisionHook']=$GLOBALS['mediaHook']=null;
 $GLOBALS['userMeta']=[7=>['_weact_client_permissions'=>['version'=>1,'resources'=>['stories.rescue'=>['view'=>true,'edit'=>false,'create'=>false,'delete'=>false],'stories.press'=>['view'=>true]]]]];
 $a=new WP_Post();$b=clone$a;$b->ID=11;$b->post_title='Second synthetic title';$other=clone$a;$other->ID=12;$other->post_author=8;$other->post_title='Other actor synthetic title';$page=clone$a;$page->ID=13;$page->post_type='weact_page';$page->post_name='about';
 $GLOBALS['posts']=[10=>$a,11=>$b,12=>$other,13=>$page];$GLOBALS['meta']=[];
 foreach([10,11,12]as$id)$GLOBALS['meta'][$id]=['_weact_board_tab'=>'rescue','_weact_public_id'=>sprintf('12345678-1234-4234-8234-%012d',$id),'_weact_next_cms_fixture_run'=>'a1421946-9047-4c01-b648-994433365967'];
}
function scopeValue(){return ['version'=>1,'actor'=>7,'run'=>'a1421946-9047-4c01-b648-994433365967','expiresAt'=>time()+3600,'resources'=>['stories.rescue'=>['10'=>$GLOBALS['meta'][10]['_weact_public_id']]]];}
function scoped($value=null){$GLOBALS['userMeta'][7]['_weact_next_cms_demo_scope']=$value??scopeValue();}
}
namespace Weact {
class CmsMedia {
 public function featuredForBridge($post,$resource){if(is_callable($GLOBALS['mediaHook'])){$h=$GLOBALS['mediaHook'];$GLOBALS['mediaHook']=null;$h();}return null;}
 static function renderBody($html,$id,$unused){return $html;}
}
class Cms {static function isPublicPost($post){return $post->post_status==='publish';}}
}
namespace {
require __DIR__.'/../../wp-content/plugins/weact-core/src/CmsCategory.php';
if(is_file(__DIR__.'/../../wp-content/plugins/weact-core/src/CmsDemoScope.php'))require __DIR__.'/../../wp-content/plugins/weact-core/src/CmsDemoScope.php';
require __DIR__.'/../../wp-content/plugins/weact-core/src/CmsBridge.php';
use Weact\CmsBridge as B;
resetFixture();scoped();$result=B::items(['resource'=>'stories.rescue']);check(is_array($result)&&$result['total']===1&&array_column($result['items'],'id')===['wp:10'],'scoped list must return only the exact synthetic owner');
check($result['items'][0]['operations']===['view'=>true,'create'=>false,'edit'=>false,'delete'=>false],'scope never grants writes');
resetFixture();$result=B::items(['resource'=>'stories.rescue']);check(is_array($result)&&$result['total']===3,'absent scope preserves ordinary shared resource reads');
resetFixture();scoped();check(is_array(B::detail(['resource'=>'stories.rescue','id'=>10])),'allowed synthetic detail readable');foreach([11,12,13]as$id){$result=B::detail(['resource'=>'stories.rescue','id'=>$id]);check($result instanceof WP_Error&&$result->data['status']===404,'unmapped owner detail hidden');}
check(is_array(B::revisions(['resource'=>'stories.rescue','id'=>10])),'allowed metadata-only revision list');check(B::revisions(['resource'=>'stories.rescue','id'=>11]) instanceof WP_Error,'unmapped revision title hidden');
check(B::postFor('stories.rescue',11) instanceof WP_Error,'shared media owner gate rejects unmapped owners');check(B::postFor('stories.rescue',10,'edit') instanceof WP_Error,'scope adds no native edit authority');check(B::creationPermission('stories.rescue') instanceof WP_Error,'scope adds no creation authority');
resetFixture();scoped();$workspace=B::workspace();check(is_array($workspace)&&array_column($workspace['resources'],'id')===['stories.rescue'],'scope hides resources outside its map');check(B::items(['resource'=>'stories.press']) instanceof WP_Error,'unmapped resource total never returned');
$invalids=['',null,false,[],['version'=>1],['extra'=>true]+scopeValue(),array_replace(scopeValue(),['version'=>2]),array_replace(scopeValue(),['version'=>'1']),array_replace(scopeValue(),['actor'=>8]),array_replace(scopeValue(),['actor'=>'7']),array_replace(scopeValue(),['run'=>'A1421946-9047-4c01-b648-994433365967']),array_replace(scopeValue(),['run'=>'a1421946-9047-5c01-b648-994433365967']),array_replace(scopeValue(),['expiresAt'=>time()-1]),array_replace(scopeValue(),['expiresAt'=>time()+86500]),array_replace(scopeValue(),['expiresAt'=>(string)(time()+3600)]),array_replace(scopeValue(),['resources'=>['about'=>['10'=>'12345678-1234-4234-8234-000000000010']]]),array_replace(scopeValue(),['resources'=>['stories.rescue'=>['010'=>'12345678-1234-4234-8234-000000000010']]]),array_replace(scopeValue(),['resources'=>['stories.rescue'=>['-1'=>'12345678-1234-4234-8234-000000000010']]]),array_replace(scopeValue(),['resources'=>['stories.rescue'=>['10'=>'invalid']]]),array_replace(scopeValue(),['resources'=>['stories.rescue'=>['10'=>'12345678-1234-4234-8234-000000000010'],'stories.press'=>['10'=>'12345678-1234-4234-8234-000000000010']]]),array_replace(scopeValue(),['resources'=>array_fill_keys(['stories.rescue'],array_fill_keys(range(1,21),'12345678-1234-4234-8234-000000000010'))])];
foreach($invalids as$value){resetFixture();$userMeta[7]['_weact_next_cms_demo_scope']=$value;foreach(['items','detail','revisions']as$method){$result=B::$method($method==='items'?['resource'=>'stories.rescue']:['resource'=>'stories.rescue','id'=>10]);check($result instanceof WP_Error,'invalid/past scope must fail closed '.$method);}}
foreach(['author','type','run','uuid','category']as$change){resetFixture();scoped();if($change==='author')$posts[10]->post_author=8;if($change==='type')$posts[10]->post_type='post';if($change==='run')$meta[10]['_weact_next_cms_fixture_run']='b1421946-9047-4c01-b648-994433365967';if($change==='uuid')$meta[10]['_weact_public_id']=$meta[11]['_weact_public_id'];if($change==='category')$meta[10]['_weact_board_tab']='press';$result=B::items(['resource'=>'stories.rescue']);check(is_array($result)&&$result['total']===0,'invalid owner proof excluded before counts');check(B::detail(['resource'=>'stories.rescue','id'=>10]) instanceof WP_Error,'invalid owner detail proof');}
foreach(['enumeration','summary','revisions','detail']as$phase){resetFixture();scoped();$change=static function(){$GLOBALS['userMeta'][7]['_weact_next_cms_demo_scope']['resources']['stories.rescue']['11']=$GLOBALS['meta'][11]['_weact_public_id'];};if($phase==='enumeration')$hook=$change;if($phase==='summary')$postHook=$change;if($phase==='revisions')$revisionHook=$change;if($phase==='detail')$mediaHook=$change;$result=$phase==='detail'?B::detail(['resource'=>'stories.rescue','id'=>10]):($phase==='revisions'?B::revisions(['resource'=>'stories.rescue','id'=>10]):B::items(['resource'=>'stories.rescue']));check($result instanceof WP_Error&&$result->data['status']===403,'same-resource scope mutation must not return old metadata '.$phase);}
resetFixture();scoped();$postHook=static function(){unset($GLOBALS['userMeta'][7]['_weact_next_cms_demo_scope']);};$result=B::items(['resource'=>'stories.rescue']);check($result instanceof WP_Error,'scope removal during read cannot widen late payload');
resetFixture();scoped();$userMeta[7]['_weact_client_permissions']['resources']['stories.rescue']['view']=false;check(B::items(['resource'=>'stories.rescue']) instanceof WP_Error,'scope does not grant policy view');

resetFixture();scoped();$userMeta[7]['_weact_next_cms_demo_scope']['resources']['stories.press']=['11'=>$meta[11]['_weact_public_id']];$meta[11]['_weact_board_tab']='press';$result=B::items(['resource'=>'stories.press']);check(is_array($result)&&$result['total']===1,'separate known mapped resource readable');
resetFixture();scoped();$userMeta[7]['_weact_next_cms_demo_scope']['resources']=[];check(B::workspace() instanceof WP_Error,'empty scope cannot gain a menu');
resetFixture();scoped();$userMeta[7]['_weact_next_cms_demo_scope']['resources']['stories.rescue']=[];check(B::workspace() instanceof WP_Error,'empty resource map cannot gain a menu');
resetFixture();$posts[10]->post_status='trash';$postHook=static function(){$v=scopeValue();$v['resources']['stories.rescue']=['11'=>$GLOBALS['meta'][11]['_weact_public_id']];$GLOBALS['userMeta'][7]['_weact_next_cms_demo_scope']=$v;};check(B::detail(['resource'=>'stories.rescue','id'=>10]) instanceof WP_Error,'scope introduced during final trash summary hides old metadata');
foreach(['','invalid']as$tab){resetFixture();scoped();$meta[10]['_weact_board_tab']=$tab;check(B::postFor('stories.rescue',10) instanceof WP_Error,'fixture category must be explicit canonical tab');}
resetFixture();$seed=$posts[10];$posts=[];$mapping=[];foreach(range(10,29)as$id){$p=clone$seed;$p->ID=$id;$posts[$id]=$p;$meta[$id]=$meta[10];$meta[$id]['_weact_public_id']=sprintf('12345678-1234-4234-8234-%012d',$id);$mapping[(string)$id]=$meta[$id]['_weact_public_id'];}scoped();$userMeta[7]['_weact_next_cms_demo_scope']['resources']['stories.rescue']=$mapping;$result=B::items(['resource'=>'stories.rescue','page'=>2,'perPage'=>10]);check(is_array($result)&&$result['total']===20&&count($result['items'])===10&&!$result['hasMore'],'twenty unique allowed owners preserve pagination');
foreach(['publish','private','future','trash']as$status){resetFixture();scoped();$posts[10]->post_status=$status;check(is_array(B::detail(['resource'=>'stories.rescue','id'=>10])),'native status policy retained for mapped owner');}
foreach(['run','uuid','author']as$change){resetFixture();scoped();$mediaHook=static function()use($change){if($change==='run')$GLOBALS['meta'][10]['_weact_next_cms_fixture_run']='b1421946-9047-4c01-b648-994433365967';if($change==='uuid')$GLOBALS['meta'][10]['_weact_public_id']=$GLOBALS['meta'][11]['_weact_public_id'];if($change==='author')$GLOBALS['posts'][10]->post_author=8;};check(B::detail(['resource'=>'stories.rescue','id'=>10]) instanceof WP_Error,'late fixture owner binding revoked');}
resetFixture();scoped();$revisionHook=static function(){$GLOBALS['meta'][10]['_weact_next_cms_fixture_run']='b1421946-9047-4c01-b648-994433365967';};check(B::revisions(['resource'=>'stories.rescue','id'=>10]) instanceof WP_Error,'late revision binding revoked');
resetFixture();$revisionHook=static function(){$GLOBALS['userMeta'][7]['_weact_next_cms_demo_scope']=scopeValue();};$result=B::revisions(['resource'=>'stories.rescue','id'=>10]);check($result instanceof WP_Error&&$result->data['status']===403,'scope introduced during metadata history cannot return old authority');
resetFixture();scoped();$hook=static function(){$GLOBALS['userMeta'][7]['_weact_next_cms_demo_scope']['expiresAt']=time()-1;};check(B::items(['resource'=>'stories.rescue']) instanceof WP_Error,'expiry during enumeration hides titles and totals');
resetFixture();scoped();$postHook=static function(){$GLOBALS['userMeta'][7]['_weact_client_disabled']='1';};check(B::detail(['resource'=>'stories.rescue','id'=>10]) instanceof WP_Error,'disabled scoped reader cannot finish detail');
echo 'Next CMS demo scope '.$checks." assertions passed\n";
}
