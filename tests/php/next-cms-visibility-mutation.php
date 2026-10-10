<?php
declare(strict_types=1);
require __DIR__.'/next-cms-lifecycle-mutation.php';
require __DIR__.'/../../wp-content/plugins/weact-core/src/CmsVisibility.php';
use Weact\CmsVisibility as V;use Weact\CmsMutation as M;use Weact\CmsBridge as B;
$visibilityGrant=['version'=>1,'run'=>$meta[10]['_weact_next_cms_fixture_run'],'resources'=>['stories.rescue'],'actions'=>['private','draft','schedule','cancelSchedule','editPrivate','editScheduled','runSchedule'],'expiresAt'=>time()+900];
class WP_User {public int $ID=7;public string $display_name='Fixture';public array $roles=['weact_client'];}
function get_userdata($id){return $id===7?new WP_User():false;}
function user_can($u,$cap,...$args){return true;}
// Bridge's test double represents the authenticated cookie after cache eviction.
function wp_set_current_user($id){if($id>0)$GLOBALS['actor']=$id;}
function clean_user_cache($id){}
$jobs=[];$failCron=false;
function wp_next_scheduled($hook,$args){return $GLOBALS['jobs'][serialize([$hook,$args])]??false;}
function wp_schedule_single_event($at,$hook,$args,$error=false){if($GLOBALS['failCron'])return false;$GLOBALS['jobs'][serialize([$hook,$args])]=$at;return true;}
function wp_clear_scheduled_hook($hook,$args,$error=false){unset($GLOBALS['jobs'][serialize([$hook,$args])]);return 1;}
class WP_Query {public int $found_posts;function __construct($q){$this->found_posts=$GLOBALS['visibilityInventoryCount']??1;}}
function get_posts($q){$GLOBALS['visibilityOffset']=$q['offset']??0;return array_filter($GLOBALS['posts'],fn($p)=>$p->post_type==='weact_story' && $p->post_status==='future');}
function wp_generate_uuid4(){return 'f4421946-9047-4c01-b648-994433365967';}
$posts[10]->post_status='draft';$posts[10]->post_date_gmt=gmdate('Y-m-d H:i:s',time()-200);$posts[10]->post_date=$posts[10]->post_date_gmt;
$i=['id'=>'wp:10','resource'=>'stories.rescue','version'=>B::version($posts[10]),'intent'=>'private','mutationId'=>'a4421946-9047-4c01-b648-994433365967'];
$bytes=serialize([$posts[10]->post_title,$posts[10]->post_content,$posts[10]->post_excerpt,$posts[10]->post_date,$posts[10]->post_date_gmt,$meta[10]['_weact_public_id']]);$n=count($revisions);
$r=V::change($i);check(!is_wp_error($r) && $r['status']==='private','private atomic transition');check(count($revisions)===$n+2,'private before/after revisions');
check(serialize([$posts[10]->post_title,$posts[10]->post_content,$posts[10]->post_excerpt,$posts[10]->post_date,$posts[10]->post_date_gmt,$meta[10]['_weact_public_id']])===$bytes,'status-only preserves all native bytes');
$n=count($revisions);check(V::change($i)['version']===$r['version'] && count($revisions)===$n,'visibility replay no duplicate');
$new=$i;$new['version']=$r['version'];$new['mutationId']='b4421946-9047-4c01-b648-994433365967';check(V::change($new)->data['status']===422,'new repeated state forbidden');
$save=$next;$save['version']=$r['version'];$save['intent']='save';$save['mutationId']='c4421946-9047-4c01-b648-994433365967';$r=M::save($save);check(!is_wp_error($r) && $r['status']==='private','private ordinary save retains state');
$d=$new;$d['version']=$r['version'];$d['intent']='draft';$d['mutationId']='d4421946-9047-4c01-b648-994433365967';$stable=B::version($posts[10]);$n=count($revisions);
$wpdb->failCommit=true;check(V::change($d)->data['status']===503,'private transition commit failure');$wpdb->failCommit=false;check(B::version($posts[10])===$stable && count($revisions)===$n,'private failure fully rolled back');
$lateVisibilityGrantRevoke=true;$good=$visibilityGrant;check(V::change($d)->data['status']===403,'late visibility grant revoke');$lateVisibilityGrantRevoke=false;$visibilityGrant=$good;check(B::version($posts[10])===$stable && count($revisions)===$n,'late visibility authority fully rolls back');
$r=V::change($d);check(!is_wp_error($r) && $r['status']==='draft','private to draft');check(V::change($i)->data['status']===409,'old receipt cannot re-private');
$s=$d;$s['version']=$r['version'];$s['intent']='schedule';$s['mutationId']='e4421946-9047-4c01-b648-994433365967';$s['scheduledAt']=gmdate('Y-m-d\TH:i:s\Z',time()+180);$stable=B::version($posts[10]);$n=count($revisions);
$lateVisibilityGrantRevoke=true;check(V::change($s)->data['status']===403,'schedule late authority rolls back');$lateVisibilityGrantRevoke=false;$visibilityGrant=$good;check(B::version($posts[10])===$stable && count($revisions)===$n && !isset($meta[10][V::PLAN]),'schedule rollback removes plan/revisions');
$failCron=true;$r=V::change($s);$failCron=false;check(!is_wp_error($r) && $r['status']==='future','schedule commits even scheduler deferred');$plan=$meta[10][V::PLAN];check(V::plan($posts[10])===$plan && $plan['scheduledAt']===$s['scheduledAt'],'durable exact plan');
$n=count($revisions);check(V::change($s)['version']===$r['version'] && count($revisions)===$n && $meta[10][V::PLAN]===$plan,'schedule replay retains job');
$save['version']=$r['version'];$save['mutationId']='14421946-9047-4c01-b648-994433365967';$r=M::save($save);check(!is_wp_error($r) && $r['status']==='future' && $meta[10][V::PLAN]===$plan,'ordinary scheduled edit retains date/job');
check(V::runDue(10,$plan['job'])===false,'early worker no-op');check(V::runDue(10,'24421946-9047-4c01-b648-994433365967')===false,'unknown worker no-op');
$c=$d;$c['version']=$r['version'];$c['intent']='cancelSchedule';$c['mutationId']='34421946-9047-4c01-b648-994433365967';$r=V::change($c);check(!is_wp_error($r) && $r['status']==='draft' && !isset($meta[10][V::PLAN]),'cancel clears exact plan and returns draft');
check(V::runDue(10,$plan['job'])===false,'cancelled job no-op');check(V::change($s)->data['status']===409,'old schedule receipt cannot re-schedule');
$posts[10]->post_status='future';$posts[10]->post_date_gmt=gmdate('Y-m-d H:i:s',time()-10);$posts[10]->post_date=$posts[10]->post_date_gmt;$plan['scheduledAt']=str_replace(' ','T',$posts[10]->post_date_gmt).'Z';$meta[10][V::PLAN]=$plan;
$save['version']=B::version($posts[10]);$save['mutationId']='44421946-9047-4c01-b648-994433365967';check(M::save($save)->data['status']===422,'due ordinary save cannot auto-publish');
$bad=$i;$bad['intent']='runSchedule';check(V::input($bad)->data['status']===400,'browser cannot request worker intent');
$visibilityUserMeta=['_weact_client_permissions'=>['version'=>1,'resources'=>['stories.rescue'=>['view'=>true,'edit'=>true,'publish'=>true]]],'_weact_client_disabled'=>''];
$jobs=[];$visibilityInventoryCount=301;V::reconcile();check($visibilityOffset===(intdiv(time(),30)%4)*100,'bounded reconciliation rotates across inventory pages');check(count($jobs)===1 && current($jobs)>time(),'missing committed job recovered with live authority');
$stable=B::version($posts[10]);$n=count($revisions);$visibilityUserMeta['_weact_client_permissions']['resources']['stories.rescue']['publish']=false;
check(V::runDue(10,$plan['job'])->data['status']===403,'due worker current policy denial');check(B::version($posts[10])===$stable && count($revisions)===$n,'worker denial preserves plan/body');$visibilityUserMeta['_weact_client_permissions']['resources']['stories.rescue']['publish']=true;
$visibilityUserMeta['_weact_client_disabled']='1';check(V::runDue(10,$plan['job'])->data['status']===401,'disabled delegated actor denied');$visibilityUserMeta['_weact_client_disabled']='';
$good=$visibilityGrant;$visibilityGrant['expiresAt']=time()-1;check(V::runDue(10,$plan['job'])->data['status']===403,'expired schedule grant denied');$visibilityGrant=$good;
$wpdb->failCommit=true;$jobs=[];check(V::runDue(10,$plan['job'])->data['status']===503,'transient worker commit failure');$wpdb->failCommit=false;
check(B::version($posts[10])===$stable && count($revisions)===$n && isset($meta[10][V::PLAN]),'worker failure fully rolls back');check(count($jobs)===1 && current($jobs)>time(),'consumed failed job retries from durable plan');
$r=V::runDue(10,$plan['job']);check(!is_wp_error($r) && $r['status']==='publish','due server worker publishes once');check(!isset($meta[10][V::PLAN]) && count($jobs)===0,'published worker removes plan/job');
check($posts[10]->post_date_gmt===str_replace(['T','Z'],[' ',''],$plan['scheduledAt']),'worker preserves planned date');$n=count($revisions);check(V::runDue(10,$plan['job'])===false && count($revisions)===$n,'second worker no-op');check(!V::workerActive() && $actor===7,'scoped worker actor restored');
// Simulate a second server worker holding the same pre-lock snapshot after the first commit.
$context=new ReflectionProperty(V::class,'worker');$context->setValue(null,$plan);
try{check(M::visibility(['id'=>'wp:10','resource'=>'stories.rescue','version'=>$stable,'intent'=>'runSchedule','mutationId'=>$plan['job']])->data['status']===409,'concurrent committed worker receipt is no second published result');}finally{$context->setValue(null,null);}

echo 'Next CMS visibility mutation '.$checks." total assertions passed\n";
