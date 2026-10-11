<?php
declare(strict_types=1);
namespace { const ARRAY_A='ARRAY_A'; class WP_Post {public int $ID=10,$post_author=7,$post_parent=0;public string $post_type='weact_story',$post_status='draft',$post_password='',$post_name='owner',$post_title='원문',$post_content='<p>원문</p>',$post_excerpt='',$post_date_gmt='0000-00-00 00:00:00',$post_date='2026-10-09 00:00:00',$post_modified='2026-10-09 00:00:00',$post_modified_gmt='2026-10-09 00:00:00';}
class WP_Error {function __construct(public string $code,public string $message,public array $data=[]){}}
function is_wp_error($e){return $e instanceof WP_Error;}
$posts=[10=>new WP_Post()];$meta=[10=>['_thumbnail_id'=>99,'_weact_next_cms_fixture_run'=>'a1421946-9047-4c01-b648-994433365967']];$updates=0;$revisions=[];$actor=7;$allowed=true;$lateRevoke=false;$expired=false;$evicted=[];$effectCalls=[];$effectThrow=false;$legacyEnqueues=0;
function wp_get_environment_type(){return 'staging';}function get_current_user_id(){return $GLOBALS['actor'];}
function scopeRows(){if(!$GLOBALS['scopeCacheValid']){$GLOBALS['scopeCache']=$GLOBALS['scopeRows'];$GLOBALS['scopeCacheValid']=true;}return$GLOBALS['scopeCache'];}
function metadata_exists($type,$id,$key){return$key===Weact\CmsDemoScope::META && count(scopeRows())>0;}
function get_user_meta($id,$key,$single=true){if($key===Weact\CmsDemoScope::META){if(!empty($GLOBALS['scopeReadError']))$GLOBALS['wpdb']->last_error='fixture read failed';$rows=scopeRows();return$single?($rows[0]??''):$rows;}if(array_key_exists($key,$GLOBALS['visibilityUserMeta']??[]))return $GLOBALS['visibilityUserMeta'][$key];return $key==='_weact_next_cms_fixture_visibility_grant'?($GLOBALS['visibilityGrant']??''):($key==='_weact_next_cms_fixture_trash_grant'?($GLOBALS['trashGrant']??''):($key==='_weact_next_cms_fixture_restore_grant'?($GLOBALS['restoreGrant']??''):($GLOBALS['lifecycleGrant']??'')));}
function get_post_meta($id,$key,$single=true){if(!empty($GLOBALS['lateGateRead']) && $GLOBALS['sessionRefreshes']>0 && $key==='_weact_next_cms_original_snapshot'){$GLOBALS['lateGateRead']=false;putenv('WEACT_NEXT_CMS_CONTENT_WRITE_ENABLED=0');}if($key==='_thumbnail_id' && !empty($GLOBALS['lateScopeRead']) && $GLOBALS['sessionRefreshes']>0){$GLOBALS['lateScopeRead']=false;$GLOBALS['scopeRows']=[];}if(isset($GLOBALS['rawPostRows'][$id][$key])){$rows=$GLOBALS['rawPostRows'][$id][$key];return$single?($rows[0]??''):$rows;}$value=$GLOBALS['meta'][$id][$key]??null;return $single?($value??''):($value===null?[]:[$value]);}
function wp_is_post_autosave($post){return str_contains($post->post_name,'autosave');}
function update_post_meta($id,$key,$value){if(($GLOBALS['posts'][$id]->post_type??'')==='revision')$id=$GLOBALS['posts'][$id]->post_parent;return update_metadata('post',$id,$key,$value);}
function update_metadata($type,$id,$key,$value){if($GLOBALS['wpdb']->failMeta)return false;$GLOBALS['meta'][$id][$key]=$value;return true;}
function delete_post_meta($id,$key,$value=''){if($value==='' || ($GLOBALS['meta'][$id][$key]??null)===$value)unset($GLOBALS['meta'][$id][$key]);return true;}
function clean_post_cache($id){}function wp_cache_delete($id,$group){$GLOBALS['evicted'][]=[$id,$group];if($group==='user_meta')$GLOBALS['scopeCacheValid']=false;}function wp_cache_flush(){}
function get_post($id){return $GLOBALS['posts'][$id]??null;}
function wp_slash($value){return$value;}
function current_time($type,$gmt=false){return '2026-10-10 00:00:00';}function get_date_from_gmt($s){return$s;}
function wp_update_post($data,$error=true,$hooks=true){$GLOBALS['lastUpdateInput']=$data;$GLOBALS['updates']++;if($GLOBALS['wpdb']->failUpdate)return new WP_Error('db','private sql');foreach($data as$key=>$v)if(!in_array($key,['ID','edit_date'],true))$GLOBALS['posts'][$data['ID']]->$key=$v;if(is_callable($GLOBALS['lateScopeHook']??null))($GLOBALS['lateScopeHook'])();if($GLOBALS['lateRevoke'])$GLOBALS['allowed']=false;if(!empty($GLOBALS['lateGrantRevoke']))$GLOBALS['lifecycleGrant']['actions']=[];if(!empty($GLOBALS['lateVisibilityGrantRevoke']))$GLOBALS['visibilityGrant']['actions']=[];if(!empty($GLOBALS['lateTrashGrantRevoke']))$GLOBALS['trashGrant']['actions']=[];if(!empty($GLOBALS['lateRestoreGrantRevoke']))$GLOBALS['restoreGrant']['resources']=[];if(!empty($GLOBALS['tamperRevision']))$GLOBALS['posts'][$GLOBALS['restoreRevision']]->post_title='hook tamper';if(!empty($GLOBALS['tamperUuid']))$GLOBALS['meta'][$data['ID']]['_weact_public_id']='f2421946-9047-4c01-b648-994433365967';return$data['ID'];}
function wp_save_post_revision($id){if(!empty($GLOBALS['failRevision']))return 0;$r=clone$GLOBALS['posts'][$id];$r->ID=100+count($GLOBALS['revisions']);$r->post_parent=$id;$r->post_type='revision';$r->post_status='inherit';$GLOBALS['revisions'][$r->ID]=$r;$GLOBALS['posts'][$r->ID]=$r;return$r->ID;}
function wp_get_post_revisions($id,$args=[]){return array_filter($GLOBALS['revisions'],fn($r)=>$r->post_parent===$id);}

function post_type_supports($t,$feature){return true;}function wp_revisions_enabled($p){return true;}
function get_option($key,$default=false){return$default;}
class MutationDb {public string $prefix='weactnew_',$posts='weactnew_posts',$postmeta='weactnew_postmeta',$options='weactnew_options',$last_error='';public bool $failCommit=false,$failUpdate=false,$failMeta=false,$failProjection=false;public array $queries=[],$snapshot=[];
 function prepare($sql,...$args){foreach($args as$a)$sql=preg_replace('/%[ds]/',is_int($a)?(string)$a:"'".$a."'",$sql,1);return$sql;}
 function get_var($sql){$this->queries[]=$sql;if(str_contains($sql,'ENGINE'))return'InnoDB';if(str_contains($sql,'FOR UPDATE') && is_callable($GLOBALS['lockScopeHook']??null))($GLOBALS['lockScopeHook'])();if(preg_match('/WHERE ID=(\d+) FOR UPDATE/',$sql,$m))return isset($GLOBALS['posts'][(int)$m[1]])?(int)$m[1]:null;return null;}
 function get_row($sql,$format=null){$p=$GLOBALS['posts'][10];if($p->post_type!=='weact_story')return null;return ['public_id'=>get_post_meta(10,'_weact_public_id',true),'title'=>$p->post_title,'body_html'=>$p->post_content,'publication_status'=>!empty($GLOBALS['wrongProjection'])?'draft':($p->post_status==='publish'?'published':($p->post_status==='trash'?'archived':'draft')),'source_published_at'=>get_post_meta(10,'_weact_cms_imported',true)?(get_post_meta(10,'_weact_source_published_at',true)?:null):($p->post_date_gmt==='0000-00-00 00:00:00'?null:$p->post_date_gmt),'author_ref'=>'wp:'.$p->post_author];}
 function query($sql){$this->queries[]=$sql;if($sql==='START TRANSACTION')$this->snapshot=unserialize(serialize([$GLOBALS['posts'],$GLOBALS['meta'],$GLOBALS['revisions']]));if($sql==='ROLLBACK')[$GLOBALS['posts'],$GLOBALS['meta'],$GLOBALS['revisions']]=$this->snapshot;if($sql==='COMMIT' && $this->failCommit)return false;return 1;}
}
$wpdb=new MutationDb();putenv('WEACT_NEXT_CMS_BRIDGE_ENABLED=1');putenv('WEACT_NEXT_CMS_WRITE_SCOPE=fixture');putenv('WEACT_DATA_SCOPE=weact-new');
$checks=0;function check($v,$label){$GLOBALS['checks']++;if(!$v)throw new RuntimeException($label);}
function apply_filters($name,$value,...$args){return$value;}function wp_json_encode($v,$options=0){return json_encode($v,$options);}function wp_allowed_protocols(){return ['http','https'];}
$base='/usr/src/wordpress/wp-includes/';
foreach(['class-wp-block-parser-block.php','class-wp-block-parser-frame.php','class-wp-block-parser.php','blocks.php','class-wp-token-map.php']as$file)require $base.$file;
foreach(['class-wp-html-attribute-token.php','class-wp-html-text-replacement.php','class-wp-html-span.php','html5-named-character-references.php','class-wp-html-decoder.php','class-wp-html-tag-processor.php']as$file)require $base.'html-api/'.$file;require $base.'kses.php';
}
namespace Weact { class CmsBridge {static function visibilityPermission($post,$action){return $GLOBALS['allowed']?true:new \WP_Error('FORBIDDEN','',['status'=>403]);}static function deletionPermission($post){return $GLOBALS['allowed']?true:new \WP_Error('FORBIDDEN','',['status'=>403]);}static function publicationPermission($post,$action){return $GLOBALS['publicationAllowed']??true?true:new \WP_Error('FORBIDDEN','',['status'=>403]);}static function refreshSession(){$GLOBALS['sessionRefreshes']++;return $GLOBALS['expired']?new \WP_Error('AUTH_REQUIRED','',['status'=>401]):['actor'=>['id'=>$GLOBALS['actor']]];}static function postFor($resource,$id,$op='view'){if(!$GLOBALS['allowed'] || $resource!==($GLOBALS['posts'][$id]->post_type==='weact_story'?'stories.'.(\get_post_meta($id,'_weact_board_tab',true)?:'rescue'):($GLOBALS['posts'][$id]->post_name==='stories'?'stories.intro':$GLOBALS['posts'][$id]->post_name)))return new \WP_Error('FORBIDDEN','',['status'=>403]);$p=\get_post($id);return CmsDemoScope::allowsPost($p,$resource)?$p:new \WP_Error('NOT_FOUND','',['status'=>404]);}static function version($p){return 'sha256:'.hash('sha256',serialize([$p,\get_post_meta($p->ID,'_weact_next_cms_version',true),\get_post_meta($p->ID,'_thumbnail_id',true),\get_post_meta($p->ID,'_weact_next_cms_schedule',true)]));}static function detail($q){$p=\get_post((int)$q['id']);return ['id'=>'wp:'.$p->ID,'version'=>self::version($p),'title'=>$p->post_title,'status'=>$p->post_status,'html'=>$p->post_content];}}
class Cms {const TYPES=['weact_story','weact_page'];static function syncPost($id,$p,$update){if($GLOBALS['wpdb']->failProjection)$GLOBALS['wpdb']->last_error='private SQL';}}
class CmsSearch {static function service(){return new self();}function enqueue(...$a){$GLOBALS['legacyEnqueues']++;}}
class CmsEffects {static function enqueue($id){$GLOBALS['effectCalls'][]=[$id,end($GLOBALS['wpdb']->queries)];if($GLOBALS['effectThrow'])throw new \RuntimeException('private scheduler failure');return false;}}
}
namespace {
require __DIR__.'/../../wp-content/plugins/weact-core/src/CmsCategory.php';
require __DIR__.'/../../wp-content/plugins/weact-core/src/CmsDemoScope.php';
require __DIR__.'/../../wp-content/plugins/weact-core/src/CmsMutationInput.php';
require __DIR__.'/../../wp-content/plugins/weact-core/src/CmsMutation.php';
use Weact\CmsMutation as M;use Weact\CmsBridge as B;
require __DIR__.'/../../wp-content/plugins/weact-core/src/CmsEditorBody.php';
require __DIR__.'/../../wp-content/plugins/weact-core/src/CmsMedia.php';
require __DIR__.'/../../wp-content/plugins/weact-core/src/CmsImport.php';


require __DIR__.'/../../wp-content/plugins/weact-core/src/CmsLifecycle.php';
$scopeRows=[];$scopeCache=[];$scopeCacheValid=false;$rawPostRows=[];$lateScopeHook=null;$lockScopeHook=null;$scopeReadError=false;$lateScopeRead=false;$sessionRefreshes=0;
putenv('WEACT_NEXT_CMS_WRITE_SCOPE=disabled');putenv('WEACT_NEXT_CMS_CONTENT_WRITE_ENABLED=1');putenv('WEACT_NEXT_CMS_CONTENT_WRITE_SCOPE=cms');putenv('WEACT_WORKER_ENABLED=0');
function resetOrdinary(){
 $GLOBALS['posts']=[10=>new WP_Post()];$GLOBALS['posts'][10]->post_author=42;
 $GLOBALS['meta']=[10=>['_weact_public_id'=>'e1421946-9047-4c01-b648-994433365967','_weact_board_tab'=>'rescue','_weact_cms_imported'=>1,'_weact_source_url'=>'https://weactkorea.org/?com_board_id=18&com_board_idx=7','_thumbnail_id'=>99]];
 $GLOBALS['lateGateRead']=false;$GLOBALS['lateScopeHook']=null;$GLOBALS['updates']=0;$GLOBALS['revisions']=[];$GLOBALS['effectCalls']=[];$GLOBALS['allowed']=true;$GLOBALS['expired']=false;$GLOBALS['lateRevoke']=false;$GLOBALS['sessionRefreshes']=0;$GLOBALS['wpdb']->queries=[];$GLOBALS['wpdb']->last_error='';$GLOBALS['rawPostRows']=[];$GLOBALS['scopeRows']=[];$GLOBALS['scopeCacheValid']=false;
}
function ordinaryInput(){return ['id'=>'wp:10','resource'=>'stories.rescue','version'=>B::version($GLOBALS['posts'][10]),'title'=>'일반 글 수정','html'=>'<p>일반 글 수정</p>','category'=>'rescue','intent'=>'save','mutationId'=>'b1421946-9047-4c01-b648-994433365967'];}
function ordinaryState(){return serialize([$GLOBALS['posts'],$GLOBALS['meta'],$GLOBALS['revisions']]);}
$failures=[];$count=0;
function assertion($ok,$label){$GLOBALS['count']++;if(!$ok)$GLOBALS['failures'][]=$label;}
$source='<p>기존 &amp; 본문 <strong>강조</strong><br>다음 줄</p>';
$imported=\Weact\CmsImport::blocks($source);
assertion(str_starts_with($imported,'<!-- wp:paragraph -->'),'actual importer emits paragraph');
foreach([$imported," \n".$imported."\n ",$imported.\Weact\CmsImport::blocks('<p>두 번째 문단 &#x1F436;</p>'),'<p>일반 문단</p>'.$imported,$imported.'<p>뒤 문단</p>',"<!-- wp:paragraph -->\n<p>줄 간격 &nbsp; 그대로</p>\n<!-- /wp:paragraph -->",\Weact\CmsImport::blocks('<p>사진 없는 &lt;원문&gt; &amp; &#x1F436;</p>')]as$valid){
 resetOrdinary();$posts[10]->post_content=$valid;assertion(M::supported($valid,$posts[10]),'import paragraph supported');
}
foreach(['draft','publish']as$status){
 resetOrdinary();$posts[10]->post_status=$status;$posts[10]->post_content=$imported;if($status==='publish')$posts[10]->post_date_gmt='2021-01-02 00:00:00';
 $before=clone$posts[10];$metadata=$meta[10];$input=ordinaryInput();$input['html']='<p>수정 &amp; 본문 <strong>강조</strong><br>다음 줄</p>';
 $result=M::save($input);assertion(!is_wp_error($result),'actual ordinary imported save succeeds');
 if(!is_wp_error($result)){
  assertion($posts[10]->post_content===$input['html'],'submitted canonical prose exact');
  foreach(['post_author','post_name','post_status','post_date','post_date_gmt','post_excerpt']as$key)assertion($posts[10]->$key===$before->$key,'native identity preserved');
  foreach($metadata as$key=>$value)assertion($meta[10][$key]===$value,'original metadata preserved');
  assertion(count($revisions)===2 && end($wpdb->queries)==='COMMIT','one commit two preserved revisions');
  assertion(reset($revisions)->post_content===$imported && end($revisions)->post_content===$input['html'],'before and after exact bodies');
  assertion($meta[10]['_weact_next_cms_original_snapshot']['html']===$imported,'original import snapshot exact');
  $updated=$updates;$retried=M::save($input);assertion(!is_wp_error($retried) && $updates===$updated,'same mutation replay saves once');
 }
}
$bad=[
 '<!-- wp:paragraph {"align":"left"} --><p>본문</p><!-- /wp:paragraph -->',
 '<!-- wp:paragraph {"x":1,"x":1} --><p>본문</p><!-- /wp:paragraph -->',
 '<!-- wp:paragraph -->본문<!-- /wp:paragraph -->',
 '<!-- wp:paragraph --><p class="legacy">본문</p><!-- /wp:paragraph -->',
 '<!-- wp:paragraph --><p><img src="https://weact.org/x.webp"></p><!-- /wp:paragraph -->',
 '<!-- wp:paragraph --><p>본문</p><p>추가</p><!-- /wp:paragraph -->',
 '<!-- wp:paragraph --><p><h2>제목</h2></p><!-- /wp:paragraph -->',
 '<!-- wp:paragraph --><p>[gallery]</p><!-- /wp:paragraph -->',
 '<!-- wp:paragraph --><p>본문<script>bad()</script></p><!-- /wp:paragraph -->',
 '<!-- wp:paragraph --><p><!-- private -->본문</p><!-- /wp:paragraph -->',
 '<!-- wp:paragraph --><!-- wp:paragraph --><p>본문</p><!-- /wp:paragraph --><!-- /wp:paragraph -->',
 '<!-- wp:paragraph --><p>본문</p><!-- /wp:heading -->',
 '<!-- wp:unknown --><p>본문</p><!-- /wp:unknown -->',
 '<!-- wp:image {"id":3,"sizeSlug":"large","linkDestination":"none"} --><figure class="wp-block-image size-large"><img src="https://weact.org/x.webp" class="wp-image-3"/></figure><!-- /wp:image -->',
 '<!-- wp:gallery {"linkTo":"none"} --><figure class="wp-block-gallery has-nested-images columns-default is-cropped"></figure><!-- /wp:gallery -->'
];
foreach($bad as$raw){resetOrdinary();$posts[10]->post_content=$raw;assertion(!M::supported($raw,$posts[10]),'unsupported import remains protected');$state=ordinaryState();$result=M::save(ordinaryInput());assertion(is_wp_error($result) && $result->data['status']===422 && $updates===0 && ordinaryState()===$state,'unsafe original never rewritten');}
foreach(['permission','fixture','demo','gate','latePermission']as$deny){
 resetOrdinary();$posts[10]->post_content=$imported;
 if($deny==='permission')$allowed=false;
 if($deny==='fixture')$meta[10]['_weact_next_cms_fixture_run']='a1421946-9047-4c01-b648-994433365967';
 if($deny==='demo')$scopeRows=[['version'=>1,'actor'=>7,'run'=>'a1421946-9047-4c01-b648-994433365967','expiresAt'=>time()+300,'resources'=>['stories.rescue'=>[10=>$meta[10]['_weact_public_id']]]]];
 if($deny==='gate')putenv('WEACT_NEXT_CMS_CONTENT_WRITE_ENABLED=0');
 if($deny==='latePermission')$lateRevoke=true;
 $state=ordinaryState();$result=M::save(ordinaryInput());assertion(is_wp_error($result) && $result->data['status']===($deny==='gate'?503:($deny==='demo'?404:403)) && ordinaryState()===$state,'existing authority and rollback preserved '.$deny.' status '.(is_wp_error($result)?$result->data['status']:200));
 putenv('WEACT_NEXT_CMS_CONTENT_WRITE_ENABLED=1');
}
if($failures){echo 'Imported paragraph '.count($failures).' failed of '.$count." assertions\n";foreach(array_unique($failures)as$label)echo $label."\n";exit(1);}
echo 'Next CMS imported paragraph '.$count." assertions passed\n";
}
