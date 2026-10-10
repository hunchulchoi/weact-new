<?php
declare(strict_types=1);
namespace {
class WP_Post {public int $ID=10,$post_author=7;public string $post_type='weact_story',$post_status='draft',$post_password='',$post_date='2020-01-01 09:00:00',$post_date_gmt='2020-01-01 00:00:00';}
class WP_Error {function __construct(public string $code,public string $message,public array $data=[]){}}
$actor=7;$enabled=true;$allowed=true;$grant=[];$meta=['_weact_next_cms_fixture_run'=>'a1421946-9047-4c01-b648-994433365967','_weact_public_id'=>'b1421946-9047-4c01-b648-994433365967'];
function get_current_user_id(){return $GLOBALS['actor'];}function get_user_meta($id,$key,$single){return $GLOBALS['grant'];}function get_post_meta($id,$key,$single=true){return $GLOBALS['meta'][$key]??'';}
function current_time($type,$gmt=false){return '2026-10-10 00:00:00';}function get_date_from_gmt($date){return '2026-10-10 09:00:00';}
$checks=0;function check($value,$label){$GLOBALS['checks']++;if(!$value)throw new \RuntimeException($label);}
}
namespace Weact {
class CmsMutation {static function enabled(){return $GLOBALS['enabled'];}static function error($code,$status){return new \WP_Error($code,'',['status'=>$status]);}}
class CmsBridge {static function publicationPermission($post,$action){return $GLOBALS['allowed']?true:new \WP_Error('FORBIDDEN','',['status'=>403]);}}
class CmsCategory {static function category($post){return 'rescue';}}
}
namespace {
require __DIR__.'/../../wp-content/plugins/weact-core/src/CmsLifecycle.php';
use Weact\CmsLifecycle as L;
$post=new WP_Post();
$grant=['version'=>1,'run'=>$meta['_weact_next_cms_fixture_run'],'resources'=>['stories.rescue'],'actions'=>['publish','unpublish','editPublished'],'expiresAt'=>time()+300];
$good=$grant;check(L::authorize($post,'publish')===$good,'strict server grant allows action');
check(L::flags($post)===['publish'=>true,'unpublish'=>false],'draft exposes publish only');
$target=L::target($post,'publish');check($target===['status'=>'publish','date'=>'2026-10-10 09:00:00','dateGmt'=>'2026-10-10 00:00:00'],'publish dates chosen by server in site timezone');
check(L::target($post,'unpublish')->data['status']===422,'unpublish requires existing publication');
check(L::target($post,'save')===['status'=>'draft','date'=>$post->post_date,'dateGmt'=>$post->post_date_gmt],'ordinary save preserves draft');
$post->post_status='publish';
check(L::flags($post)===['publish'=>false,'unpublish'=>true],'published exposes withdrawal only');
check(L::target($post,'save')===['status'=>'publish','date'=>$post->post_date,'dateGmt'=>$post->post_date_gmt],'published save does not hide or redates');
check(L::target($post,'unpublish')===['status'=>'draft','date'=>$post->post_date,'dateGmt'=>$post->post_date_gmt],'withdrawal retains prior dates');
check(L::target($post,'draft')->data['status']===422,'implicit draft save cannot withdraw');
check(L::target($post,'publish')->data['status']===422,'new UUID cannot repeat transition');
check(L::state($post)===['version'=>1,'status'=>'publish','date'=>$post->post_date,'dateGmt'=>$post->post_date_gmt],'revision lifecycle includes explicit state and dates');
foreach(['expiresAt'=>time()-1,'extra'=>true,'run'=>'f1421946-9047-4c01-b648-994433365967','version'=>2,'resources'=>['stories.press'],'actions'=>['publish','publish']]as$key=>$value){$grant=$good;$grant[$key]=$value;check(L::authorize($post,'publish')->data['status']===403,'invalid server scope refused '.$key);}
$grant=$good;$grant['actions']=['editPublished'];check(L::authorize($post,'publish')->data['status']===403,'edit permission cannot imply publish');check(L::authorize($post,'editPublished')===$grant,'edit action remains separate');
$grant=$good;$grant['actions']=['publish'];check(L::flags($post)===['publish'=>false,'unpublish'=>false],'publication without published edit scope is not advertised');
$grant=$good;$allowed=false;check(L::authorize($post,'publish')->data['status']===403,'personal/native permission required');$allowed=true;
$actor=9;check(L::authorize($post,'publish')->data['status']===403,'ownership required');$actor=7;
foreach(['post_password'=>'secret','post_type'=>'weact_page','post_status'=>'future']as$key=>$value){$bad=clone$post;$bad->$key=$value;check(L::authorize($bad,'publish')->data['status']===403,'unsupported owner refused');}
$enabled=false;check(L::flags($post)===['publish'=>false,'unpublish'=>false],'disabled write source masks lifecycle');$enabled=true;
$grant=$good;$post->post_date_gmt='2999-01-01 00:00:00';check(L::target($post,'save')->data['status']===422,'future-dated published owner cannot enter ordinary write');
check(L::projectionDateMatches('2026-10-10 00:00:00.000000','2026-10-10 00:00:00'),'SQL DATETIME(6) zero fraction matches exact native seconds');
check(L::projectionDateMatches('2026-10-10 00:00:00','2026-10-10 00:00:00'),'second precision representation remains exact');
foreach(['2026-10-10 00:00:00.000001','2026-10-10 00:00:01.000000','2026-10-10 00:00:00.0',null]as$date)check(!L::projectionDateMatches($date,'2026-10-10 00:00:00'),'changed date/fraction rejected');
echo 'Next CMS lifecycle '.$checks." assertions passed\n";
}
