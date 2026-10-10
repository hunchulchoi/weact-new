<?php
declare(strict_types=1);
namespace {
require __DIR__.'/next-cms-lifecycle-mutation.php';
require __DIR__.'/../../wp-content/plugins/weact-core/src/CmsRevision.php';
use Weact\CmsMutation as M;use Weact\CmsRevision as R;use Weact\CmsBridge as B;
$restoreGrant=['version'=>1,'run'=>$meta[10]['_weact_next_cms_fixture_run'],'resources'=>['stories.rescue'],'expiresAt'=>time()+300];
$lifecycleGrant['actions']=['publish','unpublish','editPublished'];
$historical=clone$posts[10];$historical->ID=900;$historical->post_type='revision';$historical->post_parent=10;$historical->post_status='inherit';$historical->post_name='10-revision-v1';$historical->post_title='과거 제목';$historical->post_content='<p>과거 본문</p>';$posts[900]=$historical;$revisions[900]=$historical;
$meta[900]=['_weact_next_cms_revision_featured'=>0,'_weact_next_cms_revision_lifecycle'=>['version'=>1,'status'=>'draft','date'=>'2026-10-09 00:00:00','dateGmt'=>'2026-10-09 00:00:00']];
$restoreRevision=900;$request=['id'=>'wp:10','resource'=>'stories.rescue','version'=>B::version($posts[10]),'revisionId'=>900,'revisionVersion'=>R::record($posts[10],900)['version'],'mutationId'=>'f3421946-9047-4c01-b648-994433365967'];
$dates=[$posts[10]->post_date,$posts[10]->post_date_gmt];$original=$meta[10]['_weact_next_cms_original_snapshot'];$originalLife=$meta[10]['_weact_next_cms_original_lifecycle'];
$before=B::version($posts[10]);$n=count($revisions);$good=$restoreGrant;$lateRestoreGrantRevoke=true;check(M::restore($request)->data['status']===403,'restore grant revoked after native write');$lateRestoreGrantRevoke=false;$restoreGrant=$good;
check(B::version($posts[10])===$before && count($revisions)===$n,'late restore grant rolls back body/history');
$tamperRevision=true;check(M::restore($request)->data['status']===409,'selected revision mutation during save rejected');$tamperRevision=false;check(B::version($posts[10])===$before && $posts[900]->post_title==='과거 제목','selected revision and owner restored after failure');
$wrong=$request;$wrong['revisionId']=899;check(M::restore($wrong)->data['status']===404,'unknown restore revision refused');
$wrong=$request;$wrong['revisionVersion']='sha256:'.str_repeat('f',64);check(M::restore($wrong)->data['status']===409,'revision fingerprint conflict');
$result=M::restore($request);check(!is_wp_error($result) && $result['title']==='과거 제목' && $result['html']==='<p>과거 본문</p>','restore selects exact native title/body');
check($result['status']==='draft' && [$posts[10]->post_date,$posts[10]->post_date_gmt]===$dates,'historical lifecycle is display metadata only');
check($meta[10]['_weact_next_cms_original_snapshot']===$original && $meta[10]['_weact_next_cms_original_lifecycle']===$originalLife,'immutable originals preserved');
$u=$updates;$n=count($revisions);check(M::restore($request)['version']===$result['version'] && $updates===$u && count($revisions)===$n,'restore replay adds no writes');
$changed=$request;$changed['revisionId']=100;check(M::restore($changed)->data['status']===409,'same UUID changed source refused');
$next=$request;$next['mutationId']='a4421946-9047-4c01-b648-994433365967';check(M::restore($next)->data['status']===409,'stale owner version refused');
$publish=$pub;$publish['version']=$result['version'];$publish['mutationId']='b4421946-9047-4c01-b648-994433365967';$published=M::save($publish);check(!is_wp_error($published),'publish before restore');
$next['version']=$published['version'];$next['mutationId']='c4421946-9047-4c01-b648-994433365967';$publishedDates=[$posts[10]->post_date,$posts[10]->post_date_gmt];$result=M::restore($next);
check(!is_wp_error($result) && $result['status']==='publish' && [$posts[10]->post_date,$posts[10]->post_date_gmt]===$publishedDates,'restoring draft history never unpublishes current published post');
$restoreGrant=[];$next['version']=$result['version'];$next['mutationId']='d4421946-9047-4c01-b648-994433365967';check(M::restore($next)->data['status']===403,'editPublished does not imply restore authority');
echo 'Next CMS restore '.$checks." total assertions passed\n";
}
