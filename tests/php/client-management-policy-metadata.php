<?php
declare(strict_types=1);
require __DIR__.'/next-cms-client-management.php';
final class ManagementSerializeProbe {public function __serialize():array{$GLOBALS['serializationCalls']++;return ['probe'=>true];}}
$metadataAssertions=0;
function metadataCheck($value):void{if(!$value)throw new RuntimeException('Management metadata assertion '.(++$GLOBALS['metadataAssertions']));$GLOBALS['metadataAssertions']++;}
foreach([1,2]as$id){seed();$GLOBALS['serializationCalls']=0;$meta[$id]['_weact_client_permissions']=[['version'=>1,'resources'=>[],'accounts'=>[],'unknown'=>new ManagementSerializeProbe]];
 $p=Weact\ClientManagementBridge::snapshot('permissions');metadataCheck($GLOBALS['serializationCalls']===0);metadataCheck($p instanceof WP_Error && $p->data['status']===503);}
foreach([1,2]as$id)foreach(['object','reference','deep','nonfinite','utf8','knownBoolean','knownRow','accountBoolean']as$case){
 seed();$v=['version'=>1,'resources'=>[],'accounts'=>[]];
 if($case==='object')$v['future']=(object)['x'=>true];
 elseif($case==='reference'){$alias=true;$v['future']=['x'=>&$alias];}
 elseif($case==='deep'){$deep=true;for($i=0;$i<17;++$i)$deep=['x'=>$deep];$v['future']=$deep;}
 elseif($case==='nonfinite')$v['future']=INF;
 elseif($case==='utf8')$v['future']="\xff";
 elseif($case==='knownBoolean')$v['resources']['popups']=['publish'=>'true'];
 elseif($case==='knownRow')$v['resources']['adopt']='bad';
 else$v['accounts']=['create'=>1];
 $meta[$id]['_weact_client_permissions']=[$v];$p=Weact\ClientManagementBridge::snapshot('accounts');metadataCheck($p instanceof WP_Error && $p->data['status']===503);
}
seed();$v=['version'=>1,'resources'=>['popups'=>['edit'=>true,'future'=>['x'=>false]],'future.scope'=>['opaque'=>true]],'accounts'=>[],'unknown'=>['plain'=>[null,false,1,1.5,'한글']]];$meta[2]['_weact_client_permissions']=[$v];$p=Weact\ClientManagementBridge::snapshot('permissions');metadataCheck(is_array($p));metadataCheck($meta[2]['_weact_client_permissions'][0]===$v);
foreach(['caps','roles']as$case){seed();$GLOBALS['serializationCalls']=0;if($case==='caps')$users[1]->allcaps['future']=new ManagementSerializeProbe;else$users[1]->roles[]=new ManagementSerializeProbe;$p=Weact\ClientManagementBridge::snapshot('accounts');metadataCheck($GLOBALS['serializationCalls']===0);metadataCheck($p instanceof WP_Error && $p->data['status']===503);}
echo "Client management metadata $metadataAssertions assertions passed\n";
