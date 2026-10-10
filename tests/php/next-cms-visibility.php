<?php
declare(strict_types=1);
namespace {
class WP_Post {public int $ID=10,$post_author=7;public string $post_type='weact_story',$post_status='draft',$post_password='',$post_date='2026-10-10 09:00:00',$post_date_gmt='2026-10-10 00:00:00';}
class WP_Error {function __construct(public string $code,public string $message,public array $data=[]) {}}
$actor=7;$enabled=true;$allowed=true;$meta=['_weact_public_id'=>'b1421946-9047-4c01-b648-994433365967','_weact_next_cms_fixture_run'=>'a1421946-9047-4c01-b648-994433365967'];
$grant=['version'=>1,'run'=>$meta['_weact_next_cms_fixture_run'],'resources'=>['stories.rescue'],'actions'=>['private','draft','schedule','cancelSchedule','editPrivate','editScheduled','runSchedule'],'expiresAt'=>time()+900];
function get_current_user_id(){return $GLOBALS['actor'];}function get_post_meta($id,$key,$single=true){$v=$GLOBALS['meta'][$key]??null;return $single?($v??''):($v===null?[]:[$v]);}function get_user_meta($id,$key,$single=true){return $GLOBALS['grant'];}
function get_date_from_gmt($d){return $d;}function wp_generate_uuid4(){return 'd1421946-9047-4c01-b648-994433365967';}
$checks=0;function check($v,$label){$GLOBALS['checks']++;if(!$v)throw new \RuntimeException($label);}
}
namespace Weact {class CmsCategory {static function category($p){return 'rescue';}}class CmsMutation {static function enabled(){return $GLOBALS['enabled'];}static function error($c,$s){return new \WP_Error($c,'',['status'=>$s]);}}class CmsBridge {static function visibilityPermission($p,$a){return $GLOBALS['allowed']?true:new \WP_Error('FORBIDDEN','',['status'=>403]);}}}
namespace {
require __DIR__.'/../../wp-content/plugins/weact-core/src/CmsVisibility.php';use Weact\CmsVisibility as V;
$post=new WP_Post();$good=$grant;$input=['id'=>'wp:10','resource'=>'stories.rescue','version'=>'sha256:'.str_repeat('a',64),'intent'=>'private','mutationId'=>'c1421946-9047-4c01-b648-994433365967'];
check(V::input($input)===$input,'exact normalized visibility input');
foreach(['id'=>'wp:01','resource'=>'about','version'=>'bad','intent'=>'runSchedule','mutationId'=>'bad','html'=>'<p>client</p>']as$key=>$value){$i=$input;$i[$key]=$value;check(V::input($i)->data['status']===400,'invalid '.$key);}
$schedule=$input;$schedule['intent']='schedule';check(V::input($schedule)->data['status']===400,'scheduled time required');$schedule['scheduledAt']=gmdate('Y-m-d\TH:i:s\Z',time()+120);check(V::input($schedule)===$schedule,'canonical UTC schedule');
foreach(['2026-02-30T09:00:00Z','2026-10-10T09:00:00+09:00','2026-10-10T09:00:00.000Z','2026-10-10T09:00Z']as$date){$i=$schedule;$i['scheduledAt']=$date;check(V::input($i)->data['status']===400,'noncanonical date');}
$i=$input;$i['scheduledAt']=$schedule['scheduledAt'];check(V::input($i)->data['status']===400,'no date outside schedule');
check(V::authorize($post,'private')===$good,'separate visibility authority');check(V::flags($post)===['private'=>true,'draft'=>false,'schedule'=>true,'cancelSchedule'=>false],'draft actions');
check(V::target($post,$input,$grant)===['status'=>'private','date'=>$post->post_date,'dateGmt'=>$post->post_date_gmt],'private preserves date');
$post->post_status='private';check(V::flags($post)===['private'=>false,'draft'=>true,'schedule'=>false,'cancelSchedule'=>false],'private draft recovery');
$i=$input;$i['intent']='draft';check(V::target($post,$i,$grant)['status']==='draft','private returns draft');check(V::target($post,$schedule,$grant)->data['status']===422,'private cannot schedule implicitly');
$post->post_status='draft';$target=V::target($post,$schedule,$grant);check($target['status']==='future' && $target['dateGmt']===str_replace(['T','Z'],[' ',''],$schedule['scheduledAt']),'schedule date server assignment');
foreach([time()-10,time()+10,time()+1000,time()+366*86400]as$t){$i=$schedule;$i['scheduledAt']=gmdate('Y-m-d\TH:i:s\Z',$t);check(V::target($post,$i,$grant)->data['status']===422,'time/grant boundary');}
foreach(['version'=>2,'expiresAt'=>time()-1,'resources'=>['stories.press'],'actions'=>['schedule','schedule'],'extra'=>true]as$key=>$value){$grant=$good;$grant[$key]=$value;check(V::authorize($post,'schedule')->data['status']===403,'invalid grant '.$key);}$grant=$good;
$grant['actions']=['schedule','editScheduled'];check(V::authorize($post,'schedule')->data['status']===403,'execution authority required to schedule');$grant=$good;
$grant['actions']=['private'];check(V::authorize($post,'private')->data['status']===403,'editable private authority required');$grant=$good;
$allowed=false;check(V::authorize($post,'private')->data['status']===403,'publish policy required');$allowed=true;$actor=8;check(V::authorize($post,'private')->data['status']===403,'owner actor');$actor=7;
$enabled=false;check(V::flags($post)===['private'=>false,'draft'=>false,'schedule'=>false,'cancelSchedule'=>false],'disabled closed');
echo 'Next CMS visibility '.$checks." assertions passed\n";
}
