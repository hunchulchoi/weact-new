<?php
declare(strict_types=1);
require __DIR__.'/next-cms-mutation.php';
// Register this mock after the imported writer regressions so their hook environment stays identical.
if(true){function add_filter($name,$callback,$priority=10,$args=1){$GLOBALS['guardFilters'][$name]=$callback;}}
putenv('WEACT_NEXT_CMS_WRITE_SCOPE=disabled');\Weact\CmsMutation::register();
$guard=$guardFilters['wp_insert_post_empty_content']??null;check(is_callable($guard),'native mutation guard installed with writes disabled');
$posts[10]->post_status='trash';check($guard(false,['ID'=>10,'post_status'=>'publish'])===true,'disabled native publish cannot bypass controlled trash');
check($guard(false,['ID'=>10,'post_content'=>'unsafe update'])===true,'disabled native editor cannot bypass revision CAS');
$marker=$meta[10]['_weact_next_cms_fixture_run'];$meta[10]['_weact_next_cms_fixture_run']='';check($guard(false,['ID'=>10])===false,'ordinary customer native writer unaffected');$meta[10]['_weact_next_cms_fixture_run']=$marker;
$posts[10]->post_type='post';check($guard(false,['ID'=>10])===false,'unrelated native post unaffected');
echo 'Next CMS disabled native guard '.$checks." total assertions passed\n";
