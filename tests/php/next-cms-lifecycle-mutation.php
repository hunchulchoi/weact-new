<?php
declare(strict_types=1);
namespace Weact {class CmsCategory {static function category($p){return 'rescue';}}}
namespace {
define('ARRAY_A','ARRAY_A');
require __DIR__.'/next-cms-mutation.php';
require __DIR__.'/../../wp-content/plugins/weact-core/src/CmsLifecycle.php';
use Weact\CmsMutation as M;use Weact\CmsBridge as B;
$publicationAllowed=true;$lifecycleGrant=['version'=>1,'run'=>$meta[10]['_weact_next_cms_fixture_run'],'resources'=>['stories.rescue'],'actions'=>['publish','unpublish','editPublished'],'expiresAt'=>time()+300];
$meta[10]['_weact_public_id']='a2421946-9047-4c01-b648-994433365967';
$pub=$next;$pub['version']=B::version($posts[10]);$pub['intent']='publish';$pub['mutationId']='a2421946-9047-4c01-b648-994433365967';
$beforePublish=Weact\CmsLifecycle::state($posts[10]);$oldRevisions=count($revisions);
$tamperUuid=true;check(M::save($pub)->data['status']===503,'native hook cannot rewrite public identity during publication');$tamperUuid=false;check($meta[10]['_weact_public_id']==='a2421946-9047-4c01-b648-994433365967' && $posts[10]->post_status==='draft','identity failure rolls back original owner');
$microProjection=true;
$r=M::save($pub);check(!is_wp_error($r) && $r['status']==='publish','publication commits native state');
$microProjection=false;
check($posts[10]->post_date_gmt===current_time('mysql',true) && $posts[10]->post_date===get_date_from_gmt($posts[10]->post_date_gmt),'server publication dates');
check($meta[10]['_weact_next_cms_original_lifecycle']===$beforePublish,'immutable original state/dates');
$pair=array_slice(array_keys($revisions),-2);check($meta[$pair[0]]['_weact_next_cms_revision_lifecycle']===$beforePublish,'pre-publication state history');
check($meta[$pair[1]]['_weact_next_cms_revision_lifecycle']['status']==='publish','post-publication state history');
$nativeUpdates=$updates;$version=$r['version'];check(M::save($pub)['version']===$version,'published response replay allowed');check($updates===$nativeUpdates && count($revisions)===$oldRevisions+2,'replay adds no publication or revisions');
$fresh=$pub;$fresh['version']=$version;$fresh['mutationId']='b2421946-9047-4c01-b648-994433365967';$fresh['intent']='save';$fresh['title']='공개 후 수정';
$stablePublished=B::version($posts[10]);$wrongProjection=true;check(M::save($fresh)->data['status']===503,'state-divergent projection rejected');$wrongProjection=false;check(B::version($posts[10])===$stablePublished,'projection proof failure restores native owner');
$r=M::save($fresh);check(!is_wp_error($r) && $r['status']==='publish','published editing retains publication');check($posts[10]->post_date_gmt===current_time('mysql',true),'published editing preserves date');
$implicit=$fresh;$implicit['version']=$r['version'];$implicit['intent']='draft';$implicit['mutationId']='c2421946-9047-4c01-b648-994433365967';check(M::save($implicit)->data['status']===422,'draft intent cannot implicitly withdraw publication');
$withdraw=$implicit;$withdraw['intent']='unpublish';$withdraw['mutationId']='d2421946-9047-4c01-b648-994433365967';$stable=B::version($posts[10]);$n=count($revisions);
$publicationAllowed=false;check(M::save($withdraw)->data['status']===403,'withdraw permission separately required');$publicationAllowed=true;
$wpdb->failCommit=true;check(M::save($withdraw)->data['status']===503,'withdraw commit failure');$wpdb->failCommit=false;
check($posts[10]->post_status==='publish' && B::version($posts[10])===$stable && count($revisions)===$n,'failed withdrawal rolls back native history/state');
$goodGrant=$lifecycleGrant;$lateGrantRevoke=true;check(M::save($withdraw)->data['status']===403,'lifecycle grant withdrawn after native update');$lateGrantRevoke=false;$lifecycleGrant=$goodGrant;
check($posts[10]->post_status==='publish' && B::version($posts[10])===$stable && count($revisions)===$n,'late grant revoke rolls back state and revisions');
$r=M::save($withdraw);check(!is_wp_error($r) && $r['status']==='draft','explicit withdrawal commits');check($posts[10]->post_date_gmt===current_time('mysql',true),'withdraw retains last publication date');
check(M::save($withdraw)['version']===$r['version'],'withdraw replay has no state change');
check(M::save($pub)->data['status']===409,'old publication replay after withdrawal cannot republish');
check($meta[10]['_weact_next_cms_original_lifecycle']===$beforePublish,'subsequent writes never overwrite original state');
$lifecycleGrant['actions']=['editPublished'];$new=$pub;$new['version']=$r['version'];$new['mutationId']='e2421946-9047-4c01-b648-994433365967';check(M::save($new)->data['status']===403,'edit grant does not imply publication');
echo 'Next CMS lifecycle mutation '.$checks." total assertions passed\n";
}
