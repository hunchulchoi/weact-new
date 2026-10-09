<?php
declare(strict_types=1);
require __DIR__.'/../../wp-content/plugins/weact-core/src/Animal.php';
require __DIR__.'/../../wp-content/plugins/weact-core/src/CollectionPlan.php';
$root=__DIR__.'/../..';
$records=Weact\CollectionPlan::validate(json_decode(file_get_contents($root.'/collection/prepared-animals.json'),true,64,JSON_THROW_ON_ERROR));
if(count($records)!==155)throw new RuntimeException('155 canonical animals required');
$counts=['available'=>0,'preparing'=>0,'adopted'=>0,'honorary'=>0];
foreach($records as$r){$a=$r['animal'];$tab=$a['is_hall_of_fame']?'honorary':($a['adoption_status']==='adopted'?'adopted':($a['application_status']==='open'?'available':'preparing'));$counts[$tab]++;}
if($counts!==['available'=>43,'preparing'=>29,'adopted'=>77,'honorary'=>6])throw new RuntimeException('Unexpected canonical states');
echo "collection real observation 155 validation passed\n";
