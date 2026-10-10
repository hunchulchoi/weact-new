<?php
declare(strict_types=1);
require __DIR__.'/next-cms-client-management.php';
require __DIR__.'/../../wp-content/plugins/weact-core/src/ClientPermissionChangeInput.php';
seed();$page=Weact\ClientManagementBridge::snapshot('permissions');
$ids=['about','volunteer','donate','stories.intro','stories.rescue','stories.animal_updates','stories.press','stories.notice','stories.report','adopt','popups','schedules'];
check(array_column($page['resources'],'id')===$ids);
foreach(['adopt'=>['개체 관리','animals'],'popups'=>['팝업 관리','management'],'schedules'=>['일정 관리','management']]as$id=>[$label,$type]){
 $rows=array_column($page['resources'],null,'id');check($rows[$id]['label']===$label && $rows[$id]['type']===$type);check($rows[$id]['operations']===['view'=>'unset','create'=>'unset','edit'=>'unset','delete'=>'unset']);
 foreach(['view','create','edit','delete']as$op){seed();$meta[2]['_weact_client_permissions'][0]['resources'][$id]=[$op=>true];$p=Weact\ClientManagementBridge::snapshot('permissions');$r=array_column($p['clients'][0]['resources'],null,'id');check($r[$id]['operations'][$op]==='allow');}
}
seed();$resources=array_fill_keys($ids,['view'=>false,'create'=>false,'edit'=>false,'delete'=>false]);$input=['version'=>Weact\ClientManagementBridge::snapshot('permissions')['version'],'targetId'=>2,'policyVersion'=>1,'resources'=>$resources,'accounts'=>['create'=>false,'delete'=>false],'mutationId'=>'12345678-1234-4234-8234-123456789abc','reauthPassword'=>'SYNTHETIC_TEST'];
check(is_array(Weact\ClientPermissionChangeInput::validate($input)));
foreach(['adopt','popups','schedules']as$id){foreach(['create','edit','delete']as$op){$v=$input;$v['resources'][$id][$op]=true;check(is_array(Weact\ClientPermissionChangeInput::validate($v)));$patch=Weact\ClientPermissionChangeInput::patch(array_diff_key($v,['reauthPassword'=>true]));$raw=['version'=>1,'resources'=>['home'=>['edit'=>true]],'opaque'=>['preserve'=>true]];$merged=Weact\ClientPermissionChangeInput::merge($raw,$patch);check(is_array($merged) && $merged['policy']['resources'][$id][$op]===true && $merged['policy']['resources']['home']===['edit'=>true] && $merged['policy']['opaque']===$raw['opaque']);}}
$v=$input;foreach(['adopt','popups','schedules']as$id)unset($v['resources'][$id]);check(Weact\ClientPermissionChangeInput::validate($v) instanceof WP_Error);
echo 'Client management permission catalog assertions passed'.PHP_EOL;
