<?php
declare(strict_types=1);
class WP_Error { public function __construct(public string $code,public string $message,public array $data=[]){} }
class WP_User { public function __construct(public int $ID=7,public array $roles=['weact_operator'],public string $display_name='테스트 운영자'){} }
class WP_Post { public int $ID=10; public string $post_type='weact_story',$post_name='',$post_status='publish',$post_password='',$post_title='구조 소식',$post_content='<p>원문</p>',$post_excerpt='',$post_date='2020-01-01 09:00:00',$post_date_gmt='2020-01-01 00:00:00',$post_modified_gmt='2026-01-01 00:00:00'; public int $post_author=7; }
define('LOGGED_IN_COOKIE','wordpress_logged_in_'.str_repeat('a',32));
$actor=new WP_User();$meta=[];$userMeta=[];$valid=true;$caps=true;$nativeEdit=true;$nativePublish=true;$readDenied=[];$posts=[];$now=time();
$_COOKIE[LOGGED_IN_COOKIE]='signed-cookie';$_SERVER['REQUEST_METHOD']='GET';
function wp_validate_auth_cookie($c,$s){return $GLOBALS['valid'] && $c==='signed-cookie' && $s==='logged_in'?7:false;}
function wp_parse_auth_cookie($c,$s){return ['expiration'=>(string)($GLOBALS['now']+300)];}
function wp_set_current_user($id){return $GLOBALS['actor'];}
function get_userdata($id){return $id===7?$GLOBALS['actor']:false;}
function get_user_meta($id,$key,$single){$value=$GLOBALS['userMeta'][$key]??'';return $single?$value:($value===''?[]:[$value]);}
function user_can($u,$cap,...$args){return $GLOBALS['caps'] && ($cap!=='edit_weact_contents' || $GLOBALS['nativeEdit']) && ($cap!=='publish_weact_contents' || $GLOBALS['nativePublish']) && !($cap==='read_post' && in_array($args[0],$GLOBALS['readDenied'],true));}
function current_user_can($cap,...$args){return user_can($GLOBALS['actor'],$cap,...$args);}
function wp_create_nonce($action){return 'abc1234567';}
function wp_verify_nonce($n,$a){return $n==='abc1234567';}
function get_current_user_id(){return 7;}
function clean_user_cache($id){}
function wp_cache_delete($id,$group){}
function get_post_meta($id,$key,$single=true){return $GLOBALS['meta'][$id][$key]??'';}
function get_posts($args){return $GLOBALS['posts'];}
function get_post($id){foreach($GLOBALS['posts'] as$p)if($p->ID===$id)return$p;return null;}
function wp_get_environment_type(){return 'staging';}
function home_url($p='/'){return 'https://weact-new.devfor.link'.$p;}
function wp_strip_all_tags($s){return strip_tags($s);}
$checks=0;function check($ok,$label){$GLOBALS['checks']++;if(!$ok)throw new RuntimeException($label);}
require __DIR__.'/../../wp-content/plugins/weact-core/src/CmsCategory.php';
require __DIR__.'/../../wp-content/plugins/weact-core/src/CmsBridge.php';
use Weact\CmsBridge as B;
putenv('WEACT_NEXT_CMS_BRIDGE_ENABLED=1');$pagenow='admin-post.php';$_GET['action']='weact_cms_session';
check(B::isBootstrapRequest(),'narrow native client bootstrap exception');
$_SERVER['REQUEST_METHOD']='POST';check(!B::isBootstrapRequest(),'no mutation exception');$_SERVER['REQUEST_METHOD']='GET';
$_GET['action']='other';check(!B::isBootstrapRequest(),'no unrelated admin-post exception');$_GET['action']='weact_cms_session';
check(B::loginReturn('https://weact-new.devfor.link/admin')==='https://weact-new.devfor.link/admin','public Next login return');
foreach(['https://evil.example/admin','https://weact-new.devfor.link/admin?next=evil','https://weact-new.devfor.link/wp-admin/','https://weact-new.devfor.link@evil.example/admin']as$bad)check(B::loginReturn($bad)===null,'return target allowlist');
putenv('WEACT_NEXT_CMS_BRIDGE_ENABLED=0');check(!B::isBootstrapRequest() && B::loginReturn('https://weact-new.devfor.link/admin')===null,'bridge disabled defaults');putenv('WEACT_NEXT_CMS_BRIDGE_ENABLED=1');
$s=B::session();check(is_array($s) && $s['actor']['id']===7 && $s['restNonce']==='abc1234567','trusted cookie session');
$valid=false;check(B::session() instanceof WP_Error,'revoked signature rejected');$valid=true;
$userMeta['_weact_client_disabled']='1';check(B::session() instanceof WP_Error,'disabled actor denied');$userMeta=[];
$caps=false;check(B::session()->data['status']===403,'native cap gate');$caps=true;
$now=time()-400;check(B::session() instanceof WP_Error,'expired cookie denied even when verifier grace accepts');$now=time();
$ws=B::workspace();check(count($ws['resources'])===9,'only supported native resources');
check(!isset($ws['developer']) && !isset($ws['restNonce']),'no developer promotion or nonce exposure');
check($ws['resources'][0]['operations']===['view'=>true,'create'=>false,'edit'=>false,'delete'=>false],'writer closed');
$actor->roles=['weact_client'];$nativeEdit=false;check(B::workspace() instanceof WP_Error,'missing personal policy denies');
$userMeta['_weact_client_permissions']=['version'=>1,'resources'=>['stories.rescue'=>['view'=>true]]];
check(count(B::workspace()['resources'])===1,'view-only native client reads personal scope without edit caps');
$actor->roles=['weact_operator'];$nativeEdit=true;
$p=new WP_Post();$private=clone$p;$private->ID=11;$private->post_status='private';$press=clone$p;$press->ID=12;
$meta[10]=['_weact_public_id'=>'e1421946-9047-4c01-b648-994433365967','_weact_cms_imported'=>'1'];
$meta[12]=['_weact_board_tab'=>'press'];$posts=[$p,$private,$press];$readDenied=[11];
$page=B::items(['resource'=>'stories.rescue']);check($page['total']===1 && count($page['items'])===1,'counts computed after per-object authorization');
check($page['items'][0]['publishedAt']===null,'unknown source date remains null');
check($page['items'][0]['id']==='wp:10' && $page['items'][0]['publicId']===$meta[10]['_weact_public_id'],'native ID and public UUID separate');
check(B::items(['resource'=>'stories.press'])->data['status']===403,'category tamper denied');
check(B::detail(['resource'=>'stories.rescue','id'=>12])->data['status']===404,'wrong resource detail hidden');
check(B::detail(['resource'=>'stories.rescue','id'=>11])->data['status']===404,'native object denial hidden');
$actor->roles=['weact_client'];$nativeEdit=false;check(is_array(B::detail(['resource'=>'stories.rescue','id'=>11])),'explicit client view includes permitted private documents without edit caps');
$actor->roles=['weact_operator'];$nativeEdit=true;
check(B::items(['resource'=>'stories.rescue','page'=>'0'])->data['status']===400,'pagination allowlist');
check(B::items(['resource'=>'stories.rescue','sort'=>'post_password'])->data['status']===400,'sort allowlist');
check(B::items(['resource'=>'stories.rescue','unexpected'=>'secret'])->data['status']===400,'unknown query rejected');
$v=B::detail(['resource'=>'stories.rescue','id'=>10])['version'];$p->post_content='<p>変更</p>';
check(B::detail(['resource'=>'stories.rescue','id'=>10])['version']!==$v,'version hashes canonical body');
$v=B::version($p);$meta[10]['_thumbnail_id']=3;
check(B::version($p)!==$v,'version hashes native featured reference');
check(B::detail(['resource'=>'stories.rescue','id'=>10])['featuredPhoto']===null,'absent media provider produces explicit null');
$actor->roles=['weact_client'];$nativeEdit=false;
$userMeta['_weact_client_permissions']=['version'=>1,'resources'=>['stories.rescue'=>['view'=>true,'create'=>true,'edit'=>true]]];
check(B::creationPermission('stories.rescue')===true,'personal create and edit scope can request draft allocation without native global caps');
check(B::creationPermission('stories.intro')->data['status']===403,'no duplicate menu pages');
check(B::creationPermission('stories.press')->data['status']===403,'different category denied');
foreach(['create','edit']as$operation){$userMeta['_weact_client_permissions']['resources']['stories.rescue'][$operation]=false;check(B::creationPermission('stories.rescue')->data['status']===403,'both creation and editing permission required');$userMeta['_weact_client_permissions']['resources']['stories.rescue'][$operation]=true;}
$valid=false;check(B::creationPermission('stories.rescue')->data['status']===401,'creation has online cookie validation');$valid=true;
$userMeta['_weact_client_permissions']['resources']['stories.rescue']['publish']=false;
check(B::publicationPermission($p,'publish')->data['status']===403,'edit does not imply publication');
$userMeta['_weact_client_permissions']['resources']['stories.rescue']['publish']=true;
check(B::publicationPermission($p,'publish')===true,'explicit personal publish policy required');
check(B::publicationPermission($p,'unpublish')===true,'withdrawal uses explicit publication permission');
$userMeta['_weact_client_permissions']['resources']['stories.rescue']['publish']=false;
check(B::publicationPermission($p,'editPublished')===true,'published editing uses edit authority separately');
check(B::publicationPermission($p,'delete')->data['status']===403,'unknown lifecycle authority refused');
$userMeta=[];$actor->roles=['weact_operator'];$nativeEdit=true;$nativePublish=false;
check(B::publicationPermission($p,'publish')->data['status']===403,'native operator requires publish capability');
$nativePublish=true;check(B::publicationPermission($p,'publish')===true,'native explicit publication capability');
$valid=false;check(B::publicationPermission($p,'publish')->data['status']===401,'publication validates online cookie');$valid=true;
$actor->roles=['weact_client'];$userMeta['_weact_client_permissions']=['version'=>1,'resources'=>['stories.rescue'=>['view'=>true,'edit'=>true]]];
check(B::deletionPermission($p)->data['status']===403,'edit never implies delete');
$userMeta['_weact_client_permissions']['resources']['stories.rescue']['delete']=true;
check(B::deletionPermission($p)===true,'personal delete requires separate policy');
$userMeta['_weact_client_permissions']['resources']['stories.rescue']['edit']=false;check(B::deletionPermission($p)->data['status']===403,'delete also requires edit');
$userMeta['_weact_client_permissions']['resources']['stories.rescue']['edit']=true;
$p->post_status='trash';$p->post_content='<p>private trashed bytes</p>';$d=B::detail(['resource'=>'stories.rescue','id'=>10]);
check($d['html']==='' && $d['featuredPhoto']===null && $d['publicUrl']===null && !$d['operations']['edit'],'trash only returns metadata');
check($d['trash']===['trash'=>false,'untrash'=>false],'missing provider has closed flags');
$valid=false;check(B::deletionPermission($p)->data['status']===401,'delete validates online session');$valid=true;
echo "Next CMS bridge ".$checks." assertions passed\n";
