<?php
declare(strict_types=1);
namespace { class WP_Post {public int $ID=10,$post_author=7,$post_parent=0;public string $post_type='weact_story',$post_status='draft',$post_password='',$post_name='owner',$post_title='원문',$post_content='<p>원문</p>',$post_excerpt='',$post_date_gmt='0000-00-00 00:00:00',$post_date='2026-10-09 00:00:00',$post_modified='2026-10-09 00:00:00',$post_modified_gmt='2026-10-09 00:00:00';}
class WP_Error {function __construct(public string $code,public string $message,public array $data=[]){}}
function is_wp_error($e){return $e instanceof WP_Error;}
$posts=[10=>new WP_Post()];$meta=[10=>['_thumbnail_id'=>99,'_weact_next_cms_fixture_run'=>'a1421946-9047-4c01-b648-994433365967']];$updates=0;$revisions=[];$actor=7;$allowed=true;$lateRevoke=false;$expired=false;$evicted=[];$effectCalls=[];$effectThrow=false;$legacyEnqueues=0;
function wp_get_environment_type(){return 'staging';}function get_current_user_id(){return $GLOBALS['actor'];}
function get_user_meta($id,$key,$single=true){if(array_key_exists($key,$GLOBALS['visibilityUserMeta']??[]))return $GLOBALS['visibilityUserMeta'][$key];return $key==='_weact_next_cms_fixture_visibility_grant'?($GLOBALS['visibilityGrant']??''):($key==='_weact_next_cms_fixture_trash_grant'?($GLOBALS['trashGrant']??''):($key==='_weact_next_cms_fixture_restore_grant'?($GLOBALS['restoreGrant']??''):($GLOBALS['lifecycleGrant']??'')));}
function get_post_meta($id,$key,$single=true){$value=$GLOBALS['meta'][$id][$key]??null;return $single?($value??''):($value===null?[]:[$value]);}
function wp_is_post_autosave($post){return str_contains($post->post_name,'autosave');}
function update_post_meta($id,$key,$value){if(($GLOBALS['posts'][$id]->post_type??'')==='revision')$id=$GLOBALS['posts'][$id]->post_parent;return update_metadata('post',$id,$key,$value);}
function update_metadata($type,$id,$key,$value){if($GLOBALS['wpdb']->failMeta)return false;$GLOBALS['meta'][$id][$key]=$value;return true;}
function delete_post_meta($id,$key,$value=''){if($value==='' || ($GLOBALS['meta'][$id][$key]??null)===$value)unset($GLOBALS['meta'][$id][$key]);return true;}
function clean_post_cache($id){}function wp_cache_delete($id,$group){$GLOBALS['evicted'][]=[$id,$group];}function wp_cache_flush(){}
function get_post($id){return $GLOBALS['posts'][$id]??null;}
function wp_slash($value){return$value;}function wp_kses($html,$allowed){return strip_tags(str_replace('<script>bad()</script>','',$html),implode('',array_map(fn($tag)=>'<'.$tag.'>',array_keys($allowed))));}
function current_time($type,$gmt=false){return '2026-10-10 00:00:00';}function get_date_from_gmt($s){return$s;}
function wp_update_post($data,$error=true,$hooks=true){$GLOBALS['lastUpdateInput']=$data;$GLOBALS['updates']++;if($GLOBALS['wpdb']->failUpdate)return new WP_Error('db','private sql');foreach($data as$key=>$v)if(!in_array($key,['ID','edit_date'],true))$GLOBALS['posts'][$data['ID']]->$key=$v;if($GLOBALS['lateRevoke'])$GLOBALS['allowed']=false;if(!empty($GLOBALS['lateGrantRevoke']))$GLOBALS['lifecycleGrant']['actions']=[];if(!empty($GLOBALS['lateVisibilityGrantRevoke']))$GLOBALS['visibilityGrant']['actions']=[];if(!empty($GLOBALS['lateTrashGrantRevoke']))$GLOBALS['trashGrant']['actions']=[];if(!empty($GLOBALS['lateRestoreGrantRevoke']))$GLOBALS['restoreGrant']['resources']=[];if(!empty($GLOBALS['tamperRevision']))$GLOBALS['posts'][$GLOBALS['restoreRevision']]->post_title='hook tamper';if(!empty($GLOBALS['tamperUuid']))$GLOBALS['meta'][$data['ID']]['_weact_public_id']='f2421946-9047-4c01-b648-994433365967';return$data['ID'];}
function wp_save_post_revision($id){if(!empty($GLOBALS['failRevision']))return 0;$r=clone$GLOBALS['posts'][$id];$r->ID=100+count($GLOBALS['revisions']);$r->post_parent=$id;$r->post_type='revision';$r->post_status='inherit';$GLOBALS['revisions'][$r->ID]=$r;$GLOBALS['posts'][$r->ID]=$r;return$r->ID;}
function wp_get_post_revisions($id,$args=[]){return array_filter($GLOBALS['revisions'],fn($r)=>$r->post_parent===$id);}
function parse_blocks($s){return [['blockName'=>null,'attrs'=>[],'innerBlocks'=>[]]];}
function post_type_supports($t,$feature){return true;}function wp_revisions_enabled($p){return true;}
function get_option($key,$default=false){return$default;}
class MutationDb {public string $prefix='weactnew_',$posts='weactnew_posts',$postmeta='weactnew_postmeta',$options='weactnew_options',$last_error='';public bool $failCommit=false,$failUpdate=false,$failMeta=false,$failProjection=false;public array $queries=[],$snapshot=[];
 function prepare($sql,...$args){foreach($args as$a)$sql=preg_replace('/%[ds]/',is_int($a)?(string)$a:"'".$a."'",$sql,1);return$sql;}
 function get_var($sql){$this->queries[]=$sql;if(str_contains($sql,'ENGINE'))return'InnoDB';if(preg_match('/WHERE ID=(\d+) FOR UPDATE/',$sql,$m))return isset($GLOBALS['posts'][(int)$m[1]])?(int)$m[1]:null;return null;}
 function get_row($sql,$format=null){$p=$GLOBALS['posts'][10];return ['public_id'=>get_post_meta(10,'_weact_public_id',true),'title'=>$p->post_title,'body_html'=>$p->post_content,'publication_status'=>!empty($GLOBALS['wrongProjection'])?'draft':($p->post_status==='publish'?'published':($p->post_status==='trash'?'archived':'draft')),'source_published_at'=>$p->post_date_gmt.(!empty($GLOBALS['microProjection'])?'.000000':''),'author_ref'=>'wp:'.$p->post_author];}
 function query($sql){$this->queries[]=$sql;if($sql==='START TRANSACTION')$this->snapshot=unserialize(serialize([$GLOBALS['posts'],$GLOBALS['meta'],$GLOBALS['revisions']]));if($sql==='ROLLBACK')[$GLOBALS['posts'],$GLOBALS['meta'],$GLOBALS['revisions']]=$this->snapshot;if($sql==='COMMIT' && $this->failCommit)return false;return 1;}
}
$wpdb=new MutationDb();putenv('WEACT_NEXT_CMS_BRIDGE_ENABLED=1');putenv('WEACT_NEXT_CMS_WRITE_SCOPE=fixture');putenv('WEACT_DATA_SCOPE=weact-new');
$checks=0;function check($v,$label){$GLOBALS['checks']++;if(!$v)throw new RuntimeException($label);}
}
namespace Weact { class CmsBridge {static function visibilityPermission($post,$action){return $GLOBALS['allowed']?true:new \WP_Error('FORBIDDEN','',['status'=>403]);}static function deletionPermission($post){return $GLOBALS['allowed']?true:new \WP_Error('FORBIDDEN','',['status'=>403]);}static function publicationPermission($post,$action){return $GLOBALS['publicationAllowed']??true?true:new \WP_Error('FORBIDDEN','',['status'=>403]);}static function refreshSession(){return $GLOBALS['expired']?new \WP_Error('AUTH_REQUIRED','',['status'=>401]):['actor'=>['id'=>$GLOBALS['actor']]];}static function postFor($resource,$id,$op='view'){return $GLOBALS['allowed'] && $resource==='stories.rescue'?\get_post($id):new \WP_Error('FORBIDDEN','',['status'=>403]);}static function version($p){return 'sha256:'.hash('sha256',serialize([$p,\get_post_meta($p->ID,'_weact_next_cms_version',true),\get_post_meta($p->ID,'_thumbnail_id',true),\get_post_meta($p->ID,'_weact_next_cms_schedule',true)]));}static function detail($q){$p=\get_post((int)$q['id']);return ['id'=>'wp:'.$p->ID,'version'=>self::version($p),'title'=>$p->post_title,'status'=>$p->post_status,'html'=>$p->post_content];}}
class Cms {const TYPES=['weact_story','weact_page'];static function syncPost($id,$p,$update){if($GLOBALS['wpdb']->failProjection)$GLOBALS['wpdb']->last_error='private SQL';}}
class CmsSearch {static function service(){return new self();}function enqueue(...$a){$GLOBALS['legacyEnqueues']++;}}
class CmsEffects {static function enqueue($id){$GLOBALS['effectCalls'][]=[$id,end($GLOBALS['wpdb']->queries)];if($GLOBALS['effectThrow'])throw new \RuntimeException('private scheduler failure');return false;}}
}
namespace {
require __DIR__.'/../../wp-content/plugins/weact-core/src/CmsMutationInput.php';
require __DIR__.'/../../wp-content/plugins/weact-core/src/CmsMutation.php';
use Weact\CmsMutation as M;use Weact\CmsBridge as B;
$input=['id'=>'wp:10','resource'=>'stories.rescue','version'=>B::version($posts[10]),'title'=>'새 본문','html'=>'<p>한글 "따옴표" \\ 경로</p>','category'=>'rescue','intent'=>'draft','mutationId'=>'b1421946-9047-4c01-b648-994433365967'];
$result=M::save($input);check(!is_wp_error($result),'first save commits');check(($GLOBALS['lastUpdateInput']['edit_date']??null)===true,'explicit preserved dates bypass native zero-GMT draft date reset');check($posts[10]->post_content===$input['html'],'exact accepted UTF8 bytes');check($result['version']!==$input['version'],'version advances');check(count($revisions)===2,'before and after native revisions');
check($meta[10]['_weact_next_cms_effect_pending']===$result['version'],'enqueue failure retains exact committed search outbox');
check($effectCalls===[[10,'COMMIT']],'search recovery is enqueued only after canonical commit');
check($legacyEnqueues===0,'controlled writer never hands stale snapshots to destructive legacy enqueue');
check($meta[10]['_weact_next_cms_original_snapshot']['html']==='<p>원문</p>','immutable original snapshot bytes');
$after=$result['version'];$updateCount=$updates;$revisionCount=count($revisions);
$result=M::save($input);check(!is_wp_error($result) && $result['version']===$after,'lost-response retry idempotent');check($updates===$updateCount && count($revisions)===$revisionCount,'no duplicate update/revision');
check(count($effectCalls)===1,'receipt replay does not enqueue another effect');
$stale=$input;$stale['mutationId']='c1421946-9047-4c01-b648-994433365967';check(M::save($stale)->data['status']===409,'stale version rejected');check($updates===$updateCount,'stale never updates');
$changed=$input;$changed['title']='UUID사용변경';check(M::save($changed)->data['status']===409,'same UUID different payload rejected');
$next=$input;$next['mutationId']='d1421946-9047-4c01-b648-994433365967';$next['version']=$after;$next['title']='실패할 저장';
$wpdb->failUpdate=true;check(M::save($next)->data['status']===503,'native update failure sanitized');$wpdb->failUpdate=false;check(B::version($posts[10])===$after && count($revisions)===$revisionCount,'update failure rolls back history');
$wpdb->failCommit=true;check(M::save($next)->data['status']===503,'commit failure rejected');$wpdb->failCommit=false;check(B::version($posts[10])===$after,'commit failure restores version');
$wpdb->failProjection=true;check(M::save($next)->data['status']===503,'projection failure rejected');$wpdb->failProjection=false;$wpdb->last_error='';check(B::version($posts[10])===$after,'projection failure rolls back canonical');
$wpdb->failMeta=true;check(M::save($next)->data['status']===503,'receipt/counter failure rejected');$wpdb->failMeta=false;check(B::version($posts[10])===$after,'meta failure rolls back canonical');
$lateRevoke=true;check(M::save($next)->data['status']===403,'permission revoked after native update');$lateRevoke=false;$allowed=true;check(B::version($posts[10])===$after && count($revisions)===$revisionCount,'late permission failure rolls back history');
$expired=true;check(M::save($next)->data['status']===401,'expired session before commit');$expired=false;check(B::version($posts[10])===$after,'expired session rolls back body');
$allowed=false;check(M::save($next)->data['status']===403,'permission revoked before lock');$allowed=true;
$meta[10]['_weact_next_cms_fixture_run']='';check(M::save($next)->data['status']===403,'real customer post cannot enter fixture writer');$meta[10]['_weact_next_cms_fixture_run']='a1421946-9047-4c01-b648-994433365967';
$actor=9;check(M::save($next)->data['status']===403,'fixture author ownership');$actor=7;
$bad=$next;$bad['html']='<script>bad()</script><p>안전</p>';check(M::save($bad)->data['status']===422,'unsafe HTML not silently rewritten');
$posts[10]->post_content='<figure><figcaption>원래 캡션</figcaption></figure>';$protected=$next;$protected['version']=B::version($posts[10]);check(M::save($protected)->data['status']===422,'protected original cannot be flattened');$posts[10]->post_content=$input['html'];
$posts[10]->post_status='publish';$published=$next;$published['version']=B::version($posts[10]);check(M::save($published)->data['status']===403,'draft intent cannot hide published content');$posts[10]->post_status='draft';
check($meta[10]['_thumbnail_id']===99 && $meta[10]['_weact_next_cms_original_snapshot']['featuredId']===99,'absent featured input preserves native thumbnail and original snapshot');
foreach($revisions as$r)check($meta[$r->ID]['_weact_next_cms_revision_featured']===99,'managed revision preserves featured identity');
$clear=$next;$clear['title']=$posts[10]->post_title;$clear['html']=$posts[10]->post_content;$clear['featuredMedia']=null;$clear['mutationId']='e1421946-9047-4c01-b648-994433365967';$effectThrow=true;$result=M::save($clear);$effectThrow=false;check(!is_wp_error($result) && !isset($meta[10]['_thumbnail_id']),'explicit featured null clears native relationship');
check(count($effectCalls)===2 && $meta[10]['_weact_next_cms_effect_pending']===$result['version'],'postcommit scheduler exception retains marker and successful canonical receipt');
check(count($revisions)===$revisionCount+2,'same-body featured-only save creates distinct before and after revisions');
$pair=array_slice(array_keys($revisions),-2);check($meta[$pair[0]]['_weact_next_cms_revision_featured']===99 && $meta[$pair[1]]['_weact_next_cms_revision_featured']===0,'same-body revisions keep their distinct featured values');
check($meta[10]['_weact_next_cms_original_snapshot']['featuredId']===99,'clear never overwrites original featured snapshot');
check((int)$meta[max(array_keys($revisions))]['_weact_next_cms_revision_featured']===0,'after clear revision records empty relationship');
$next['version']=$result['version'];
$unchanged=B::version($posts[10]);$revisionCount=count($revisions);$failedRevision=$next;$failedRevision['title']=$posts[10]->post_title;$failedRevision['html']=$posts[10]->post_content;$failedRevision['mutationId']='f1421946-9047-4c01-b648-994433365967';
$failRevision=true;check(M::save($failedRevision)->data['status']===503,'missing new revision cannot reuse historical revision');$failRevision=false;
check(B::version($posts[10])===$unchanged && count($revisions)===$revisionCount,'revision creation failure rolls back unchanged owner');
putenv('WEACT_NEXT_CMS_WRITE_SCOPE=disabled');check(M::save($next)->data['status']===503,'writer disabled by default');putenv('WEACT_NEXT_CMS_WRITE_SCOPE=fixture');
check(in_array('SET TRANSACTION ISOLATION LEVEL READ COMMITTED',$wpdb->queries,true),'late external revocation uses read committed');
check(in_array('START TRANSACTION',$wpdb->queries,true) && in_array('COMMIT',$wpdb->queries,true) && in_array('ROLLBACK',$wpdb->queries,true),'transaction lifecycle');
check((bool)array_filter($wpdb->queries,fn($q)=>str_contains($q,'FOR UPDATE')),'canonical row locked before comparison');
echo 'Next CMS mutation '.$checks." assertions passed\n";
}
