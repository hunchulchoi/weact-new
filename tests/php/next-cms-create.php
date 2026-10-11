<?php
declare(strict_types=1);
namespace {
class WP_Error {function __construct(public string $code,public string $message,public array $data=[]){} }
class WP_Post {public int $ID=0,$post_author=0,$post_parent=0;public string $post_type='weact_story',$post_status='draft',$post_title='',$post_content='',$post_excerpt='',$post_name='',$post_password='',$post_date='',$post_date_gmt='';}
function is_wp_error($v){return$v instanceof WP_Error;}
$actor=7;$allowed=true;$expired=false;$lateRevoke=false;$grantExpired=false;$posts=[];$meta=[];$options=[];$revisions=[];$evicted=[];$nextId=100;$effectCalls=[];
$grantRowsOverride=false;$grantRows=[];$grantDuplicateLate=false;
$grant=['version'=>1,'run'=>'a1421946-9047-4c01-b648-994433365967','resources'=>['stories.rescue'],'expiresAt'=>time()+1800];
function get_current_user_id(){return$GLOBALS['actor'];}function wp_get_environment_type(){return'staging';}
function get_user_meta($id,$key,$single){if($key==='_weact_next_cms_demo_scope'){$rows=$GLOBALS['demoScopeRows'][$id]??[];return$single?($rows[0]??''):$rows;}if($key!=='_weact_next_cms_fixture_create_grant')return$single?'':[];$rows=$GLOBALS['grantRowsOverride']?$GLOBALS['grantRows']:[$GLOBALS['grant']];return$single?(is_array($rows)?($rows[array_key_first($rows)]??''):''):$rows;}
function get_post_meta($id,$key,$single=true){$present=array_key_exists($key,$GLOBALS['meta'][$id]??[]);$value=$GLOBALS['meta'][$id][$key]??'';return$single?$value:($present?[$value]:[]);}
function update_post_meta($id,$key,$value){$GLOBALS['meta'][$id][$key]=$value;return true;}
function update_metadata($type,$id,$key,$value){return update_post_meta($id,$key,$value);}
function get_post($id){return$GLOBALS['posts'][$id]??null;}
function get_option($key,$default=false){return$GLOBALS['options'][$key]??$default;}
function add_option($key,$value,$deprecated='',$autoload=false){if($GLOBALS['wpdb']->failReceipt)return false;if(isset($GLOBALS['options'][$key]))return false;$GLOBALS['options'][$key]=$value;return true;}
function wp_cache_delete($key,$group){$GLOBALS['evicted'][]=[$key,$group];}function clean_post_cache($id){}function clean_user_cache($id){}
function wp_set_current_user($id){}function wp_slash($v){return$v;}
function wp_generate_uuid4(){return sprintf('c1421946-9047-4c01-b648-%012d',$GLOBALS['nextId']);}
function current_time($type,$gmt=false){return'2026-10-10 00:00:00';}
function wp_insert_post($data,$errors=true,$hooks=true){if($GLOBALS['wpdb']->failInsert)return new WP_Error('db','private SQL');$id=$GLOBALS['nextId']++;$p=new WP_Post();$p->ID=$id;foreach($data as$k=>$v)if($k!=='meta_input')$p->$k=$v;$GLOBALS['posts'][$id]=$p;$GLOBALS['meta'][$id]=$data['meta_input'];if($GLOBALS['lateRevoke'])$GLOBALS['allowed']=false;if($GLOBALS['grantExpired'])$GLOBALS['grant']['expiresAt']=time()-1;if($GLOBALS['grantDuplicateLate']){$GLOBALS['grantRowsOverride']=true;$GLOBALS['grantRows']=[$GLOBALS['grant'],$GLOBALS['grant']];}return$id;}
function wp_save_post_revision($id){if($GLOBALS['wpdb']->failRevision)return 0;$r=clone$GLOBALS['posts'][$id];$r->ID=$GLOBALS['nextId']++;$r->post_type='revision';$r->post_parent=$id;$GLOBALS['posts'][$r->ID]=$r;$GLOBALS['revisions'][$r->ID]=$r;return$r->ID;}
class CreateDb {public string $prefix='weactnew_',$users='weactnew_users',$usermeta='weactnew_usermeta',$posts='weactnew_posts',$postmeta='weactnew_postmeta',$options='weactnew_options',$last_error='';public array $queries=[],$snapshot=[],$projections=[];public bool $inTransaction=false,$failInsert=false,$failRevision=false,$failReceipt=false,$failCommit=false,$failProjection=false;
function prepare($s,...$a){foreach($a as$v)$s=preg_replace('/%[ds]/',is_int($v)?(string)$v:"'".$v."'",$s,1);return$s;}
function get_var($s){$this->queries[]=$s;return str_contains($s,'in_transaction')?(int)$this->inTransaction:(str_contains($s,'ENGINE')?'InnoDB':(str_contains($s,'FOR UPDATE')?$GLOBALS['actor']:null));}
function get_row($s,$output=null){foreach($this->projections as$r)if(str_contains($s,$r['public_id']))return$r;return null;}
function query($s){$this->queries[]=$s;if($s==='START TRANSACTION'){$this->inTransaction=true;$this->snapshot=unserialize(serialize([$GLOBALS['posts'],$GLOBALS['meta'],$GLOBALS['options'],$GLOBALS['revisions'],$this->projections,$GLOBALS['demoScopeRows']??[]]));}if($s==='ROLLBACK'){[$GLOBALS['posts'],$GLOBALS['meta'],$GLOBALS['options'],$GLOBALS['revisions'],$this->projections,$GLOBALS['demoScopeRows']]=$this->snapshot;$this->inTransaction=false;}if($s==='COMMIT'&&!$this->failCommit)$this->inTransaction=false;return$s==='COMMIT'&&$this->failCommit?false:1;}}
define('ARRAY_A','ARRAY_A');$wpdb=new CreateDb();putenv('WEACT_NEXT_CMS_BRIDGE_ENABLED=1');putenv('WEACT_NEXT_CMS_WRITE_SCOPE=fixture');putenv('WEACT_DATA_SCOPE=weact-new');
$checks=0;function check($v,$label){$GLOBALS['checks']++;if(!$v)throw new RuntimeException($label);}
}
namespace Weact {
class CmsBridge {static function version($p){return 'sha256:'.hash('sha256',serialize([$p,\get_post_meta($p->ID,'_weact_next_cms_version',true)]));}static function creationPermission($r){return$GLOBALS['allowed']?true:new \WP_Error('FORBIDDEN','',['status'=>403]);}static function refreshSession(){return$GLOBALS['expired']?new \WP_Error('AUTH_REQUIRED','',['status'=>401]):['actor'=>['id'=>$GLOBALS['actor']]];}static function detail($q){$p=\get_post($q['id']);if(($GLOBALS['denyCreatedDetail']??false)||(class_exists(CmsDemoScope::class)&&!CmsDemoScope::allowsPost($p,$q['resource'])))return new \WP_Error('NOT_FOUND','',['status'=>404]);return['id'=>'wp:'.$p->ID,'title'=>$p->post_title,'html'=>$p->post_content,'status'=>$p->post_status,'resource'=>$q['resource']];}}
class CmsEffects {static function enqueue($id){$GLOBALS['effectCalls'][]=[$id,end($GLOBALS['wpdb']->queries)];throw new \RuntimeException('private scheduler failure');}}
class Cms {const TYPES=['weact_story','weact_page'];static function syncPost($id,$p,$update,$strict=false){if($GLOBALS['wpdb']->failProjection)throw new \RuntimeException('Private SQL');$uuid=\get_post_meta($id,'_weact_public_id',true);$GLOBALS['wpdb']->projections[$uuid]=['public_id'=>$uuid,'title'=>$p->post_title,'body_html'=>$p->post_content,'publication_status'=>'draft','author_ref'=>'wp:'.$p->post_author,'version'=>1];}}
}
namespace {
require __DIR__.'/../../wp-content/plugins/weact-core/src/CmsMutation.php';
require __DIR__.'/../../wp-content/plugins/weact-core/src/CmsCreateInput.php';
require __DIR__.'/../../wp-content/plugins/weact-core/src/CmsCreate.php';
use Weact\CmsCreate as C;
$input=['resource'=>'stories.rescue','title'=>'새 소식 🐶','category'=>'rescue','mutationId'=>'b1421946-9047-4c01-b648-994433365967'];
check(C::canCreate('stories.rescue'),'scoped creation grant');check(!C::canCreate('about'),'page cannot be duplicated');
$invalidRows=[[$grant,$grant],[$grant,[]],[[],$grant],[],[1=>$grant],['row'=>$grant],false,null,$grant];
foreach($invalidRows as$rows){$grantRowsOverride=true;$grantRows=$rows;$before=serialize([$posts,$meta,$options,$revisions,$wpdb->projections]);$queries=count($wpdb->queries);check(!C::canCreate('stories.rescue'),'ambiguous grant rows deny creation availability');$denied=C::create($input);check($denied instanceof WP_Error && $denied->data['status']===403,'ambiguous grant rows deny creation');check(count($wpdb->queries)===$queries && serialize([$posts,$meta,$options,$revisions,$wpdb->projections])===$before,'invalid grant rows have no allocation or transaction effects');}
$grantRowsOverride=false;check(C::canCreate('stories.rescue'),'one native grant row remains usable');
$result=C::create($input);check(is_array($result) && $result['html']==='<p></p>' && $result['status']==='draft','native blank draft allocated');
$id=(int)substr($result['id'],3);check($posts[$id]->post_author===7 && $meta[$id]['_weact_board_tab']==='rescue','owner/category assigned on server');
check($meta[$id]['_weact_next_cms_effect_pending']===Weact\CmsBridge::version($posts[$id]),'creation keeps committed outbox when scheduler throws');
check($effectCalls===[[$id,'COMMIT']],'creation enqueues recovery only after commit');
check($meta[$id]['_weact_next_cms_version']===1 && count($revisions)===1,'initial counter and native revision');
check($meta[$id]['_weact_next_cms_original_snapshot']['html']==='<p></p>' && $meta[$id]['_weact_next_cms_original_snapshot']['featuredId']===0,'initial immutable snapshot');
$count=count($posts);check(C::create(array_reverse($input,true))['id']===$result['id'] && count($posts)===$count,'same UUID creates once with stable key order');
check(count($effectCalls)===1,'creation receipt replay does not enqueue duplicate effect');
$posts[$id]->post_title='나중에 수정';check(C::create($input)['title']==='나중에 수정','replay returns current existing draft');
$conflict=$input;$conflict['title']='다른 요청';check(C::create($conflict)->data['status']===409 && count($posts)===$count,'same UUID different request conflicts');
$next=$input;$next['mutationId']='d1421946-9047-4c01-b648-994433365967';
foreach(['failInsert','failRevision','failProjection','failReceipt','failCommit']as$flag){$before=serialize([$posts,$meta,$options,$revisions,$wpdb->projections]);$wpdb->$flag=true;check(C::create($next)->data['status']===503,'failure sanitized');$wpdb->$flag=false;check(serialize([$posts,$meta,$options,$revisions,$wpdb->projections])===$before,'failed create leaves no partial records');}
$lateRevoke=true;check(C::create($next)->data['status']===403,'late policy denies commit');$lateRevoke=false;$allowed=true;check(count($posts)===$count,'late policy rolls back new owner');
$expired=true;check(C::create($next)->data['status']===401,'session expiration rejected');$expired=false;
$grantExpired=true;check(C::create($next)->data['status']===403,'grant expires before commit');$grantExpired=false;$grant['expiresAt']=time()+1800;check(count($posts)===$count,'expired grant rolls back new owner');
$before=serialize([$posts,$meta,$options,$revisions,$wpdb->projections]);$grantDuplicateLate=true;$denied=C::create($next);check($denied instanceof WP_Error && $denied->data['status']===403,'duplicate grant introduced before commit denied');check(serialize([$posts,$meta,$options,$revisions,$wpdb->projections])===$before && end($wpdb->queries)==='ROLLBACK','late duplicate grant rolls back complete allocation');$grantDuplicateLate=false;$grantRowsOverride=false;
$original=$grant;foreach([[],array_replace($grant,['expiresAt'=>time()-1]),array_replace($grant,['expiresAt'=>time()+7200]),array_replace($grant,['resources'=>['stories.press']]),array_replace($grant,['resources'=>['stories.rescue','stories.rescue']]),array_replace($grant,['actor'=>7])]as$bad){$grant=$bad;check(C::create($next)->data['status']===403,'invalid or missing grant denied');}$grant=$original;
$allowed=false;check(C::create($input)->data['status']===403,'permission still required on replay');$allowed=true;
putenv('WEACT_NEXT_CMS_WRITE_SCOPE=disabled');check(C::create($next)->data['status']===503 && !C::canCreate('stories.rescue'),'disabled writer closed');putenv('WEACT_NEXT_CMS_WRITE_SCOPE=fixture');
check(in_array('SET TRANSACTION ISOLATION LEVEL READ COMMITTED',$wpdb->queries,true),'fresh policy isolation');check((bool)array_filter($wpdb->queries,fn($s)=>str_contains($s,'users')&&str_contains($s,'FOR UPDATE')),'actor row serializes allocation');
echo 'Next CMS create '.$checks." assertions passed\n";
}
