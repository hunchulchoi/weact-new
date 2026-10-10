<?php
declare(strict_types=1);
namespace {
class WP_Post {public int $ID=10,$post_parent=0,$post_author=7;public string $post_type='weact_story',$post_status='draft',$post_password='',$post_name='owner',$post_title='제목',$post_content='<p>원문</p>',$post_excerpt='요약',$post_date='2026-10-10 09:00:00',$post_date_gmt='2026-10-10 00:00:00',$post_modified='2026-10-10 09:00:00',$post_modified_gmt='2026-10-10 00:00:00';}
class WP_Error {function __construct(public string $code,public string $message,public array $data=[]){}}
$actor=7;$allowed=true;$editable=true;$posts=[10=>new WP_Post()];$run='a1421946-9047-4c01-b648-994433365967';
$meta=[10=>['_weact_next_cms_fixture_run'=>$run,'_weact_public_id'=>$run]];$grant=['version'=>1,'run'=>$run,'resources'=>['stories.rescue'],'expiresAt'=>time()+300];
function get_current_user_id(){return $GLOBALS['actor'];}function get_user_meta($id,$key,$single=true){return $key==='_weact_next_cms_fixture_restore_grant'?$GLOBALS['grant']:'';}
function get_post_meta($id,$key,$single=true){if(isset($GLOBALS['metaHook']))($GLOBALS['metaHook'])($id,$key,$single);$v=$GLOBALS['meta'][$id][$key]??null;return $single?($v??''):($v===null?[]:(!empty($GLOBALS['duplicateMeta'])?[$v,$v]:[$v]));}
function get_post($id){return $GLOBALS['posts'][$id]??null;}function wp_is_post_autosave($post){return str_contains($post->post_name,'autosave');}
function clean_post_cache($id){}function wp_cache_delete($id,$group){}function parse_blocks($html){return $GLOBALS['parsedBlocks']??[];}
function check($ok,$label){$GLOBALS['checks']++;if(!$ok)throw new \RuntimeException($label);}$checks=0;
}
namespace Weact {
class CmsMutation {static function enabled(){return true;}static function editable($p){return $GLOBALS['editable'];}static function supported($html,$p){return !str_contains($html,'<!-- legacy');}static function error($code,$status){return new \WP_Error($code,'',['status'=>$status]);}}
class CmsBridge {static function postFor($r,$id,$op='view'){return $GLOBALS['allowed'] && $r==='stories.rescue'?\get_post($id):CmsMutation::error('FORBIDDEN',403);}static function version($p){return 'sha256:'.hash('sha256',serialize($p));}static function refreshSession(){return !empty($GLOBALS['expired'])?CmsMutation::error('AUTH_REQUIRED',401):['actor'=>['id'=>7]];}}
class CmsCategory {static function category($p){return 'rescue';}}
class CmsEditorLinkCard {static function thumbnail($block,$owner){return ($block['attrs']['thumbnail']['owner']??null)===$owner->ID?['id'=>3]:null;}}
}
namespace {
require __DIR__.'/../../wp-content/plugins/weact-core/src/CmsRevision.php';
use Weact\CmsRevision as R;
$input=['id'=>'wp:10','resource'=>'stories.rescue','version'=>'sha256:'.str_repeat('a',64),'revisionId'=>100,'revisionVersion'=>'sha256:'.str_repeat('b',64),'mutationId'=>'b1421946-9047-4c01-b648-994433365967'];
check(R::input($input)===$input,'exact restore fields accepted');
foreach(['html','title','status','featuredMedia','actor','category']as$key)check(R::input($input+[$key=>'claim']) instanceof WP_Error,'extra input rejected');
foreach([['id','wp:01'],['resource','about'],['revisionId','100'],['revisionId',0],['revisionId',9007199254740992],['version','a'],['revisionVersion','b'],['mutationId','bad']]as[$key,$value]){$bad=$input;$bad[$key]=$value;check(R::input($bad)->data['status']===400,'invalid restore identity refused');}
check(R::authorize($posts[10])===$grant,'separate owned restore grant');
$good=$grant;foreach([[], $good+['action'=>'claim'],array_replace($good,['expiresAt'=>time()-1]),array_replace($good,['expiresAt'=>time()+7200]),array_replace($good,['resources'=>['stories.rescue','stories.rescue']]),array_replace($good,['resources'=>['about']]),array_replace($good,['run'=>'b1421946-9047-4c01-b648-994433365967'])]as$bad){$grant=$bad;check(R::authorize($posts[10])->data['status']===403,'malformed/revoked grant denied');}$grant=$good;
$actor=8;check(R::authorize($posts[10])->data['status']===403,'other actor denied');$actor=7;$allowed=false;check(R::authorize($posts[10])->data['status']===403,'edit permission required');$allowed=true;$editable=false;check(R::authorize($posts[10])->data['status']===403,'current published editing gate required');$editable=true;
$revision=clone$posts[10];$revision->ID=100;$revision->post_parent=10;$revision->post_type='revision';$revision->post_status='inherit';$revision->post_name='10-revision-v1';$posts[100]=$revision;
$meta[100]=['_weact_next_cms_revision_featured'=>'0','_weact_next_cms_revision_lifecycle'=>['version'=>1,'status'=>'draft','date'=>$revision->post_date,'dateGmt'=>$revision->post_date_gmt]];
$record=R::record($posts[10],100);check(is_array($record) && $record['featuredId']===0 && preg_match('/^sha256:[a-f0-9]{64}$/D',$record['version']),'managed revision fingerprint');
$fingerprint=$record['version'];$revision->post_title='다른 제목';check(R::record($posts[10],100)['version']!==$fingerprint,'title tamper changes fingerprint');$revision->post_title='제목';
$meta[100]['_weact_next_cms_revision_featured']='01';check(R::record($posts[10],100)->data['status']===422,'ambiguous featured metadata refused');$meta[100]['_weact_next_cms_revision_featured']='0';
$revision->post_parent=11;check(R::record($posts[10],100)->data['status']===404,'wrong parent not found');$revision->post_parent=10;
$revision->post_name='10-autosave-v1';check(R::record($posts[10],100)->data['status']===422,'autosave excluded');$revision->post_name='10-revision-v1';
$revision->post_author=8;check(R::record($posts[10],100)->data['status']===422,'other author revision excluded');$revision->post_author=7;
$meta[100]['_weact_next_cms_revision_lifecycle']['dateGmt']='2026-02-31 00:00:00';check(R::record($posts[10],100)->data['status']===422,'impossible historical date refused');$meta[100]['_weact_next_cms_revision_lifecycle']['dateGmt']=$revision->post_date_gmt;
$revision->post_content='<!-- legacy --><p>보호</p>';check(R::record($posts[10],100)->data['status']===422,'legacy body cannot flatten');
check(R::record($posts[10],999)->data['status']===404,'unknown revision');
$revision->post_content='<p>원문</p>';$duplicateMeta=true;check(R::record($posts[10],100)->data['status']===422,'duplicate history metadata refused');$duplicateMeta=false;
$query=['resource'=>'stories.rescue','id'=>'10','revisionId'=>'100'];$detail=R::detail($query);check(is_array($detail) && $detail['html']==='<p>원문</p>' && $detail['contentId']==='wp:10','private managed revision body returned');
check(R::detail($query+['actor'=>'7'])->data['status']===400,'private revision unknown query refused');
$parsedBlocks=[['blockName'=>'core/image'],['blockName'=>'core/html','attrs'=>['weactLinkCard'=>3,'thumbnail'=>['owner'=>10]]],['blockName'=>'core/html','attrs'=>['weactLinkCard'=>2]],['blockName'=>'core/gallery','innerBlocks'=>[['blockName'=>'core/image']]]];
check(R::detail($query)['photoCount']===3,'revision photo count includes validated owned card thumbnail');
$parsedBlocks[1]['attrs']['thumbnail']['owner']=11;check(R::detail($query)['photoCount']===2,'unvalidated foreign card thumbnail not counted');unset($parsedBlocks);

foreach(['policy','token','grant','owner','revision']as$mode){$calls=0;$goodTitle=$posts[10]->post_title;$goodRevision=$revision->post_title;$goodGrant=$grant;
 $metaHook=static function($id,$key,$single)use(&$calls,$mode){if($id!==100 || $key!=='_weact_next_cms_revision_lifecycle' || $single)return;if(++$calls!==2)return;
   if($mode==='policy')$GLOBALS['allowed']=false;if($mode==='token')$GLOBALS['expired']=true;if($mode==='grant')$GLOBALS['grant']['resources']=[];
   if($mode==='owner')$GLOBALS['posts'][10]->post_title='동시 수정';if($mode==='revision')$GLOBALS['posts'][100]->post_title='이력 동시 수정';};
 $result=R::detail($query);check($result instanceof WP_Error && $result->data['status']===match($mode){'token'=>401,'policy','grant'=>403,default=>409},'second private scan closes authority and versions');
 unset($metaHook);$allowed=true;$expired=false;$grant=$goodGrant;$posts[10]->post_title=$goodTitle;$revision->post_title=$goodRevision;
}
echo 'Next CMS revisions '.$checks." assertions passed\n";
}
