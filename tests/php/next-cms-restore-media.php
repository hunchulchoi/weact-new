<?php
declare(strict_types=1);
namespace Weact {class Cms {const TYPES=['weact_story','weact_page'];}class CmsUpload {const PENDING='_weact_next_cms_pending_media';}}
namespace {
class WP_Post {function __construct(public int $ID,public string $post_type,public string $post_status='draft',public int $post_parent=0,public int $post_author=7){}}
$posts=[10=>new WP_Post(10,'weact_story'),3=>new WP_Post(3,'attachment','inherit',10)];$meta=[];$actor=7;$checks=0;
function get_post($id){return $GLOBALS['posts'][$id]??null;}function get_post_meta($id,$key,$single=true){return $GLOBALS['meta'][$id][$key]??'';}function get_current_user_id(){return $GLOBALS['actor'];}
function clean_post_cache($id){}function wp_cache_delete($id,$group){}function check($ok,$label){$GLOBALS['checks']++;if(!$ok)throw new RuntimeException($label);}
require __DIR__.'/../../wp-content/plugins/weact-core/src/ImageProcessor.php';require __DIR__.'/../../wp-content/plugins/weact-core/src/CmsMedia.php';
$uuid='a1421946-9047-4c01-b648-994433365967';$run='b1421946-9047-4c01-b648-994433365967';$sha=str_repeat('a',64);$variants=[];
foreach(['card_320','card_640','detail_960','detail_1600']as$v)$variants[$v]=['key'=>"cms/derivatives/$uuid/v1/".\Weact\ImageProcessor::VERSION."/$v.webp",'sha256'=>$sha,'width'=>4,'height'=>4,'bytes'=>40,'mime'=>'image/webp'];
$manifest=['uuid'=>$uuid,'version'=>1,'variants'=>$variants];$meta[3][\Weact\CmsMedia::META]=$manifest;$meta[3]['_wp_attached_file']='weact-cms-private/'.$uuid.'/v1/detail_1600.webp';$meta[10]['_weact_next_cms_fixture_run']=$run;
$pending=['version'=>1,'owner'=>10,'resource'=>'stories.rescue','actor'=>7,'fixtureRun'=>$run,'expiresAt'=>1,'mutationId'=>$uuid,'requestHash'=>str_repeat('b',64),'state'=>'saved'];$meta[3][\Weact\CmsUpload::PENDING]=$pending;
$media=new \Weact\CmsMedia();$identity=['attachment'=>3,'uuid'=>$uuid,'version'=>1,'sha'=>$sha];
check($media->photoForRestore($posts[10],'stories.rescue',$identity)===['manifest'=>$manifest,'pending'=>$pending],'saved owned photo can restore after pending expiry and reference removal');
foreach([['state','pending'],['owner',11],['actor',8],['fixtureRun',$uuid],['resource','stories.press'],['version',2],['requestHash','bad'],['expiresAt','1']]as[$key,$value]){$meta[3][\Weact\CmsUpload::PENDING]=array_replace($pending,[$key=>$value]);check($media->photoForRestore($posts[10],'stories.rescue',$identity)===null,'saved binding enforced');}$meta[3][\Weact\CmsUpload::PENDING]=$pending;
$posts[3]->post_parent=11;check($media->photoForRestore($posts[10],'stories.rescue',$identity)===null,'foreign parent refused');$posts[3]->post_parent=10;
$posts[3]->post_author=8;check($media->photoForRestore($posts[10],'stories.rescue',$identity)===null,'foreign attachment author refused');$posts[3]->post_author=7;
$meta[3]['_weact_cms_media_fenced']='1';check($media->photoForRestore($posts[10],'stories.rescue',$identity)===null,'fenced photo refused');unset($meta[3]['_weact_cms_media_fenced']);
$posts[3]->post_status='trash';check($media->photoForRestore($posts[10],'stories.rescue',$identity)===null,'trashed photo refused');$posts[3]->post_status='inherit';
$actor=8;check($media->photoForRestore($posts[10],'stories.rescue',$identity)===null,'different actor cannot restore owner photo');$actor=7;
check($media->photoForRestore($posts[10],'stories.rescue',array_replace($identity,['sha'=>str_repeat('c',64)]))===null,'different derivative refused');
echo 'Next CMS restore media '.$checks." assertions passed\n";
}
