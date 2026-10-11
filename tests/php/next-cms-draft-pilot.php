<?php
declare(strict_types=1);
namespace {
require '/usr/src/wordpress/wp-includes/class-wp-post.php';
class WP_Error {function __construct(public string $code,public string $message,public array $data=[]) {}}
class WP_User {public array $roles=['weact_client'],$allcaps=['read'=>true,'weact_client'=>true];function __construct(public int $ID=7,public string $display_name='합성 작성 계정') {}}
define('LOGGED_IN_COOKIE','wordpress_logged_in_'.str_repeat('a',32));define('ARRAY_A','ARRAY_A');
$actor=7;$users=[7=>new WP_User()];$posts=[];$postMeta=[];$userMeta=[];$options=[];$revisions=[];$projections=[];$updates=0;$inserts=0;$nextId=100;$checks=0;$valid=true;$lateHook=null;$metaHook=null;$lockHook=null;$metadataError=false;$userMetaHook=null;
$run='a1421946-9047-4c01-b648-994433365967';$uuid='e1421946-9047-4c01-b648-994433365967';
$_COOKIE[LOGGED_IN_COOKIE]='synthetic-private-cookie';
function check($ok,$label){$GLOBALS['checks']++;if(!$ok)throw new RuntimeException($label);}
function is_wp_error($v){return $v instanceof WP_Error;}function wp_get_environment_type(){return $GLOBALS['environment']??'staging';}
function wp_validate_auth_cookie($cookie,$scheme){return $GLOBALS['valid']&&$cookie==='synthetic-private-cookie'&&$scheme==='logged_in'?7:false;}
function wp_parse_auth_cookie($cookie,$scheme){return ['expiration'=>(string)(time()+1800)];}
function wp_create_nonce($scheme){return 'synthetic-nonce';}function wp_set_current_user($id){$GLOBALS['actor']=$id;return $GLOBALS['users'][$id]??null;}
function get_current_user_id(){return $GLOBALS['actor'];}function get_userdata($id){return $GLOBALS['users'][$id]??false;}
function user_can($u,$cap,...$a){return $u instanceof WP_User&&($u->allcaps[$cap]??false)===true;}
function clean_user_cache($id){}function clean_post_cache($id){}function wp_cache_delete(...$args){}function wp_cache_set_posts_last_changed(){}
function metadata_exists($type,$id,$key){return array_key_exists($key,$GLOBALS[$type==='user'?'userMeta':'postMeta'][$id]??[]);}
function get_user_meta($id,$key,$single=false){if($GLOBALS['metadataError'])$GLOBALS['wpdb']->last_error='private SQL';$rows=$GLOBALS['userMeta'][$id][$key]??[];return $single?($rows[0]??''):$rows;}
function get_post_meta($id,$key,$single=true){$rows=$GLOBALS['postMeta'][$id][$key]??[];return $single?($rows[0]??''):$rows;}
function update_user_meta($id,$key,$v,$old=null){$GLOBALS['userMeta'][$id][$key]=[$v];if(is_callable($GLOBALS['userMetaHook']))($GLOBALS['userMetaHook'])($id,$key);return true;}
function update_post_meta($id,$key,$v){$GLOBALS['postMeta'][$id][$key]=[$v];if(is_callable($GLOBALS['metaHook']))($GLOBALS['metaHook'])($id,$key);return true;}
function update_metadata($type,$id,$key,$v){return update_post_meta($id,$key,$v);}function delete_post_meta($id,$key,...$v){unset($GLOBALS['postMeta'][$id][$key]);return true;}
function get_post_thumbnail_id($id){return (int)get_post_meta($id,'_thumbnail_id',true);}
function get_post($id){return $GLOBALS['posts'][$id]??null;}function get_option($key,$default=false){return $GLOBALS['options'][$key]??$default;}
function add_option($key,$v,...$rest){if(isset($GLOBALS['options'][$key]))return false;$GLOBALS['options'][$key]=$v;return true;}
function home_url($p='/'){return 'https://weact-new.devfor.link'.$p;}function wp_strip_all_tags($s){return strip_tags($s);}
function wp_slash($v){return $v;}function wp_unslash($v){return $v;}function current_time($t,$gmt=false){return '2026-10-11 00:00:00';}
function get_date_from_gmt($s){return $s;}function wp_generate_uuid4(){return sprintf('c1421946-9047-4c01-b648-%012d',$GLOBALS['nextId']);}
function add_filter(...$args){}function remove_filter(...$args){}function add_action(...$args){}function remove_action(...$args){}
function apply_filters($name,$v,...$args){return $v;}function wp_allowed_protocols(){return ['http','https'];}function wp_json_encode($v,$flags=0){return json_encode($v,$flags);}
function wp_insert_post($data,$error=true,$hooks=true){$GLOBALS['inserts']++;$id=$GLOBALS['nextId']++;$row=$data;unset($row['meta_input']);$row['ID']=$id;$row['post_parent']=0;$row['post_modified_gmt']='2026-10-11 00:00:00';$GLOBALS['posts'][$id]=new WP_Post((object)$row);foreach($data['meta_input']??[]as$key=>$v)$GLOBALS['postMeta'][$id][$key]=[$v];if(is_callable($GLOBALS['lateHook']))($GLOBALS['lateHook'])();return $id;}
function wp_update_post($data,$error=true,$hooks=true){$GLOBALS['updates']++;foreach($data as$key=>$v)if(!in_array($key,['ID','edit_date'],true))$GLOBALS['posts'][$data['ID']]->$key=$v;if(is_callable($GLOBALS['lateHook']))($GLOBALS['lateHook'])();return $data['ID'];}
function wp_save_post_revision($id){$p=clone $GLOBALS['posts'][$id];$p->ID=$GLOBALS['nextId']++;$p->post_parent=$id;$p->post_type='revision';$p->post_status='inherit';$GLOBALS['posts'][$p->ID]=$p;$GLOBALS['revisions'][$p->ID]=$p;return $p->ID;}
class DraftDb {
 public string $prefix='weactnew_',$users='weactnew_users',$usermeta='weactnew_usermeta',$posts='weactnew_posts',$postmeta='weactnew_postmeta',$options='weactnew_options',$last_error='';public int $active=0;public array $queries=[];public string $snapshot='';
 function prepare($s,...$args){foreach($args as$a)$s=preg_replace('/%[ds]/',is_int($a)?(string)$a:"'".$a."'",$s,1);return $s;}
 function get_var($s){$this->queries[]=$s;if(str_contains($s,'ENGINE'))return 'InnoDB';if(str_contains($s,'in_transaction'))return $this->active;if(str_contains($s,'FOR UPDATE')&&is_callable($GLOBALS['lockHook']))($GLOBALS['lockHook'])();if(preg_match('/WHERE ID=(\d+) FOR UPDATE/',$s,$m))return isset($GLOBALS[str_contains($s,'users')?'users':'posts'][(int)$m[1]])?(int)$m[1]:null;return null;}
 function get_row($s,$format=null){foreach($GLOBALS['projections']as$uuid=>$r)if(str_contains($s,$uuid))return $r;return null;}
 function query($s){$this->queries[]=$s;if($s==='START TRANSACTION'){$this->snapshot=serialize([$GLOBALS['posts'],$GLOBALS['postMeta'],$GLOBALS['userMeta'],$GLOBALS['options'],$GLOBALS['revisions'],$GLOBALS['projections']]);$this->active=1;}if($s==='ROLLBACK'){[$GLOBALS['posts'],$GLOBALS['postMeta'],$GLOBALS['userMeta'],$GLOBALS['options'],$GLOBALS['revisions'],$GLOBALS['projections']]=unserialize($this->snapshot);$this->active=0;}if($s==='COMMIT')$this->active=0;return 1;}
}
$wpdb=new DraftDb();
$base='/usr/src/wordpress/wp-includes/';foreach(['class-wp-block-parser-block.php','class-wp-block-parser-frame.php','class-wp-block-parser.php','blocks.php','class-wp-token-map.php']as$file)require $base.$file;
foreach(['class-wp-html-attribute-token.php','class-wp-html-text-replacement.php','class-wp-html-span.php','html5-named-character-references.php','class-wp-html-decoder.php','class-wp-html-tag-processor.php']as$file)require $base.'html-api/'.$file;require $base.'kses.php';
}
namespace Weact {
class Cms {const TYPES=['weact_story','weact_page'];static function isPublicPost($p){return false;}static function syncPost($id,$p,$update,$strict=false){$uuid=\get_post_meta($id,'_weact_public_id',true);$GLOBALS['projections'][$uuid]=['public_id'=>$uuid,'title'=>$p->post_title,'body_html'=>$p->post_content,'publication_status'=>'draft','author_ref'=>'wp:'.$p->post_author,'version'=>1];}}
}
namespace {
foreach(['CmsCategory','CmsDemoScope','CmsBridge','CmsMutationInput','CmsCreateInput','CmsMutation','CmsCreate','CmsLifecycle','CmsEditorTable','CmsEditorLinkCard','CmsEditorBody','CmsMedia','BoardLayoutBridge','DomainAnimalMutation','DomainAnimalStateMutation','ClientAccountMutation','CmsUpload']as$name)require __DIR__.'/../../wp-content/plugins/weact-core/src/'.$name.'.php';
if(is_file(__DIR__.'/../../wp-content/plugins/weact-core/src/CmsDraftPilot.php'))require __DIR__.'/../../wp-content/plugins/weact-core/src/CmsDraftPilot.php';
function resetPilot(){
 global $run,$uuid,$users,$posts,$postMeta,$userMeta,$options,$revisions,$projections,$updates,$inserts,$wpdb;
 $GLOBALS['valid']=true;$GLOBALS['actor']=7;$GLOBALS['environment']='staging';$GLOBALS['lateHook']=null;$GLOBALS['metaHook']=null;$GLOBALS['lockHook']=null;$GLOBALS['metadataError']=false;$GLOBALS['userMetaHook']=null;$GLOBALS['nextId']=100;
 $users=[7=>new WP_User()];$posts=[10=>new WP_Post((object)['ID'=>10,'post_author'=>7,'post_parent'=>0,'post_type'=>'weact_story','post_status'=>'draft','post_password'=>'','post_title'=>'원래 초안','post_content'=>'<p>원문</p>','post_excerpt'=>'','post_name'=>'synthetic-draft','post_date'=>'2026-10-11 00:00:00','post_date_gmt'=>'2026-10-11 00:00:00','post_modified_gmt'=>'2026-10-11 00:00:00'])];
 $postMeta=[10=>['_weact_next_cms_fixture_run'=>[$run],'_weact_public_id'=>[$uuid],'_weact_board_tab'=>['rescue'],'_weact_content_kind'=>['story']]];
 $expiry=time()+1800;$userMeta=[7=>['_weact_next_cms_write_pilot_run'=>[$run],'_weact_client_permissions'=>[['version'=>1,'resources'=>['stories.rescue'=>['view'=>true,'create'=>true,'edit'=>true,'publish'=>false,'delete'=>false]]]],'_weact_next_cms_fixture_create_grant'=>[['version'=>1,'run'=>$run,'resources'=>['stories.rescue'],'expiresAt'=>$expiry]],'_weact_next_cms_demo_scope'=>[['version'=>1,'actor'=>7,'run'=>$run,'expiresAt'=>$expiry,'resources'=>['stories.rescue'=>[10=>$uuid]]]]]];
 $options=[];$revisions=[];$projections=[];$updates=0;$inserts=0;$wpdb=new DraftDb();
 putenv('WEACT_NEXT_CMS_BRIDGE_ENABLED=1');putenv('WEACT_NEXT_CMS_WRITE_SCOPE=disabled');putenv('WEACT_DATA_SCOPE=weact-new');putenv('WEACT_WORKER_ENABLED=0');putenv('WEACT_NEXT_CMS_DRAFT_PILOT_ALLOW=1');putenv('WEACT_NEXT_CMS_DRAFT_PILOT_RUN='.$run);
}
function saveInput(){return ['id'=>'wp:10','resource'=>'stories.rescue','version'=>Weact\CmsBridge::version(get_post(10)),'title'=>'수정 초안','html'=>'<p>수정 본문</p>','category'=>'rescue','intent'=>'save','mutationId'=>'b1421946-9047-4c01-b648-994433365967'];}
function createInput(){return ['resource'=>'stories.rescue','title'=>'신규 초안','category'=>'rescue','mutationId'=>'d1421946-9047-4c01-b648-994433365967'];}

function writePilot($mode,$input=null){return $mode==='create'?Weact\CmsCreate::create($input??createInput()):Weact\CmsMutation::save($input??saveInput());}
function nativeState(){return serialize([$GLOBALS['posts'],$GLOBALS['postMeta'],$GLOBALS['options'],$GLOBALS['revisions'],$GLOBALS['projections']]);}
function denied($mode,$label,$input=null){$before=nativeState();$r=writePilot($mode,$input);check($r instanceof WP_Error,$label.' denied');check(nativeState()===$before,$label.' canonical rows unchanged');check($GLOBALS['wpdb']->active===0,$label.' transaction closed');}
resetPilot();$mode=$argv[1]??'save';
check(is_array(Weact\CmsDraftPilot::authority()),'pilot private authority valid');
$session=Weact\CmsBridge::session();check(is_array($session),'pilot session valid');
check(array_keys($session)===['actor','restNonce','expiresAt','draftPilot'],'session only adds public attestation');
check($session['draftPilot']===['version'=>1,'actorId'=>7,'run'=>$run,'resource'=>'stories.rescue','expiresAt'=>$userMeta[7]['_weact_next_cms_fixture_create_grant'][0]['expiresAt']*1000],'exact attestation bound');
$workspace=Weact\CmsBridge::workspace();check(is_array($workspace)&&$workspace['writesEnabled']===true,'content-only workspace pilot flag');
check(count($workspace['resources'])===1&&$workspace['resources'][0]['id']==='stories.rescue'&&$workspace['resources'][0]['operations']['create']===true,'only scoped rescue create advertised');
$input=$mode==='create'?createInput():saveInput();$result=writePilot($mode,$input);
check(is_array($result),'dedicated signed pilot saves/create draft');
check(!Weact\CmsMutation::enabled(),'generic global writer remains disabled');
check($result['status']==='draft'&&$result['resource']==='stories.rescue','result remains an owned rescue draft');
check($result['operations']['edit']===true&&$result['operations']['delete']===false,'edit alone, delete remains off');
$writes=$mode==='create'?$inserts:$updates;$replay=writePilot($mode,$input);
check(is_array($replay),'current mutation receipt replay');check(($mode==='create'?$inserts:$updates)===$writes,'replay performs no content DML');
check($replay['version']===$result['version'],'replay same version');
if($mode==='create'){
 $created=(int)substr($result['id'],3);check(($userMeta[7][Weact\CmsDemoScope::META][0]['resources']['stories.rescue'][$created]??null)===get_post_meta($created,'_weact_public_id',true),'created scope membership appended');
 $next=saveInput();$next['id']=$result['id'];$next['version']=$result['version'];$next['mutationId']='f1421946-9047-4c01-b648-994433365967';check(is_array(Weact\CmsMutation::save($next)),'new owner accepts subsequent text save');
}else{
 resetPilot();$table='<table data-weact-table="1"><tbody><tr><td colspan="1" rowspan="1"><p>표 본문</p></td></tr></tbody></table>';
 $in=saveInput();$in['html']=$table;$r=writePilot('save',$in);check(is_array($r),'validated table saves');check(str_contains(get_post(10)->post_content,'wp:table'),'native table block retained');
 check(Weact\CmsDraftPilot::bodySupported(get_post(10)->post_content),'canonical table remains pilot editable');
 resetPilot();$in=saveInput();$in['html']='<p><a href="https://weact.org/">링크 본문</a></p>';$r=writePilot('save',$in);check(is_array($r)&&get_post(10)->post_content===$in['html'],'existing ordinary safe link contract retained');
}
foreach(['WEACT_NEXT_CMS_DRAFT_PILOT_ALLOW=0','WEACT_NEXT_CMS_DRAFT_PILOT_RUN=bad','WEACT_WORKER_ENABLED=1','WEACT_DATA_SCOPE=other','WEACT_NEXT_CMS_BRIDGE_ENABLED=0']as$env){resetPilot();putenv($env);denied($mode,'environment fence');}
resetPilot();$environment='production';denied($mode,'production denied');resetPilot();$wpdb->prefix='foreign_';denied($mode,'foreign namespace denied');
foreach([
 static function(){unset($GLOBALS['userMeta'][7][Weact\CmsDraftPilot::MARKER]);},
 static function(){$GLOBALS['userMeta'][7][Weact\CmsDraftPilot::MARKER]=[$GLOBALS['run'],$GLOBALS['run']];},
 static function(){$GLOBALS['userMeta'][7][Weact\CmsDraftPilot::MARKER]=['b1421946-9047-4c01-b648-994433365967'];},
 static function(){$GLOBALS['users'][7]->roles=['administrator'];},
 static function(){$GLOBALS['users'][7]->allcaps['manage_options']=true;},
 static function(){$GLOBALS['userMeta'][7]['_weact_client_disabled']=['1'];},
 static function(){$GLOBALS['valid']=false;},
 static function(){$GLOBALS['metadataError']=true;},
 static function(){$GLOBALS['userMeta'][7]['_weact_client_permissions'][0]['resources']['stories.rescue']['edit']=false;},
 static function(){$GLOBALS['userMeta'][7]['_weact_client_permissions'][0]['resources']['stories.rescue']['publish']=true;},
 static function(){$GLOBALS['userMeta'][7]['_weact_client_permissions'][0]['resources']['stories.press']=['view'=>true];},
 static function(){$GLOBALS['userMeta'][7]['_weact_client_permissions'][]=$GLOBALS['userMeta'][7]['_weact_client_permissions'][0];},
 static function(){$GLOBALS['userMeta'][7]['_weact_next_cms_fixture_create_grant'][0]['expiresAt']=time()-1;},
 static function(){$GLOBALS['userMeta'][7]['_weact_next_cms_fixture_create_grant'][0]['resources'][]='stories.press';},
 static function(){$GLOBALS['userMeta'][7][Weact\CmsDemoScope::META][0]['expiresAt']=time()-1;},
 static function(){$GLOBALS['userMeta'][7][Weact\CmsDemoScope::META][0]['actor']=8;},
 static function(){$GLOBALS['userMeta'][7][Weact\CmsDemoScope::META][0]['resources']['stories.press']=[];},
 static function(){$GLOBALS['userMeta'][7][Weact\CmsDemoScope::META][0]['resources']['stories.rescue'][11]=$GLOBALS['uuid'];},
 static function(){$GLOBALS['userMeta'][7][Weact\CmsDemoScope::META][0]['resources']['stories.rescue'][11]='f1421946-9047-4c01-b648-994433365967';},
]as$change){resetPilot();$change();denied($mode,'current authority invalid');}
resetPilot();$in=$mode==='create'?createInput():saveInput();$in['resource']='stories.press';$in['category']='press';denied($mode,'other resource denied',$in);
if($mode==='save'){
 foreach(['publish','private','future','trash','pending']as$status){resetPilot();$posts[10]->post_status=$status;denied('save','non-draft denied');}
 foreach([
 static function(){$GLOBALS['posts'][10]->post_author=8;},
 static function(){$GLOBALS['posts'][10]->post_password='locked';},
 static function(){$GLOBALS['posts'][10]->post_type='weact_page';},
 static function(){$GLOBALS['posts'][10]->post_parent=11;},
 static function(){unset($GLOBALS['postMeta'][10]['_weact_next_cms_fixture_run']);},
 static function(){$GLOBALS['postMeta'][10]['_weact_next_cms_fixture_run'][]=$GLOBALS['run'];},
 static function(){$GLOBALS['postMeta'][10]['_weact_public_id'][]=$GLOBALS['uuid'];},
 static function(){$GLOBALS['postMeta'][10]['_weact_board_tab']=['press'];},
 static function(){$GLOBALS['postMeta'][10]['_thumbnail_id']=[12];},
 static function(){$GLOBALS['posts'][10]->post_content='<img src="https://weact.org/a.webp">';},
 ]as$change){resetPilot();$change();denied('save','foreign/media owner denied');}
 foreach(['publish','unpublish','draft']as$intent){resetPilot();$in=saveInput();$in['intent']=$intent;denied('save','non-save intent denied',$in);}
 resetPilot();$in=saveInput();$in['featuredMedia']=null;denied('save','featured mutation denied',$in);
 foreach(['<img src="https://weact.org/a.webp">','<aside data-weact-link-card="1"><a href="https://weact.org/"><strong>제목</strong><span>weact.org</span></a></aside>','<!-- wp:paragraph --><p>레거시</p><!-- /wp:paragraph -->']as$html){resetPilot();$in=saveInput();$in['html']=$html;denied('save','media/legacy input denied',$in);}
 resetPilot();check(Weact\CmsMutation::restore([]) instanceof WP_Error,'restore stays off');check(Weact\CmsMutation::trash([],'trash') instanceof WP_Error,'trash stays off');check(Weact\CmsMutation::visibility([]) instanceof WP_Error,'visibility stays off');
}
// Revocation after the post lock and after native canonical mutation must roll back.
foreach(['lockHook','lateHook']as$hook)foreach(['marker','policy','cookie','scope','environment']as$kind){
 resetPilot();$GLOBALS[$hook]=static function()use($kind){
  if($kind==='marker')unset($GLOBALS['userMeta'][7][Weact\CmsDraftPilot::MARKER]);
  elseif($kind==='policy')$GLOBALS['userMeta'][7]['_weact_client_permissions'][0]['resources']['stories.rescue']['edit']=false;
  elseif($kind==='cookie')$GLOBALS['valid']=false;
  elseif($kind==='scope')$GLOBALS['userMeta'][7][Weact\CmsDemoScope::META][0]['expiresAt']=time()-1;
  else putenv('WEACT_WORKER_ENABLED=1');
 };
 denied($mode,'online revocation rollback');check(!in_array('COMMIT',$wpdb->queries,true),'revocation never commits');
}

resetPilot();$metaHook=static function($id,$key){if($key==='_weact_next_cms_effect_pending')unset($GLOBALS['userMeta'][7][Weact\CmsDraftPilot::MARKER]);};denied($mode,'late metadata hook revocation');check(!in_array('COMMIT',$wpdb->queries,true),'late metadata revocation no commit');
if($mode==='create'){
 resetPilot();$userMetaHook=static function($id,$key){if($key===Weact\CmsDemoScope::META)unset($GLOBALS['userMeta'][7][$key][0]['resources']['stories.rescue'][10]);};denied('create','scope append CAS revocation');
 resetPilot();$lateHook=static function(){
  $p=clone $GLOBALS['posts'][10];$p->ID=11;$GLOBALS['posts'][11]=$p;$other='f1421946-9047-4c01-b648-994433365967';$GLOBALS['postMeta'][11]=$GLOBALS['postMeta'][10];$GLOBALS['postMeta'][11]['_weact_public_id']=[$other];
  $GLOBALS['userMeta'][7][Weact\CmsDemoScope::META][0]['resources']['stories.rescue']=[11=>$other];
 };denied('create','different owned membership not a create extension');
}
resetPilot();check(!Weact\BoardLayoutBridge::enabled(),'board global gate stays off');check(!Weact\DomainAnimalMutation::enabled(),'animal name gate stays off');check(!Weact\DomainAnimalStateMutation::enabled(),'animal states gate stays off');check(!Weact\ClientAccountMutation::enabled(),'accounts gate stays off');
check((new Weact\CmsUpload())->create([],'image/webp','') instanceof WP_Error,'upload gate remains off');check(Weact\CmsLifecycle::flags(get_post(10))['publish']===false,'publication remains off');
resetPilot();putenv('WEACT_NEXT_CMS_DRAFT_PILOT_ALLOW=0');$session=Weact\CmsBridge::session();check(is_array($session)&&!isset($session['draftPilot']),'flag absent old session shape');check(Weact\CmsBridge::workspace()['writesEnabled']===false,'flag absent read-only workspace');
echo 'Next CMS draft pilot '.$mode.' '.$checks." assertions passed\n";
}
