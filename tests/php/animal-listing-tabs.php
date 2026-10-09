<?php
require __DIR__.'/../../wp-content/plugins/weact-core/src/Policy.php';
use Weact\Policy;
$n=0;
function ok($v,$m){global$n;$n++;if(!$v)throw new RuntimeException($m);}
$a=['publication_status'=>'published','protection_status'=>'in_care','deleted_at'=>null,'is_hall_of_fame'=>false,'adoption_status'=>'available','application_status'=>'open'];
ok(Policy::publicTab($a)==='available','Waiting family requires open applications');
foreach(['closed','under_review']as$status)ok(Policy::publicTab(array_replace($a,['application_status'=>$status]))==='preparing','Not open is preparing');
ok(Policy::publicTab(array_replace($a,['adoption_status'=>'adopted']))==='adopted','Adopted own tab');
ok(Policy::publicTab(array_replace($a,['is_hall_of_fame'=>true]))==='honorary','Hall precedence');
foreach([['publication_status'=>'draft'],['publication_status'=>'hidden'],['protection_status'=>'deceased'],['deleted_at'=>'2026-10-09']]as$change)ok(Policy::publicTab(array_replace($a,$change))===null,'Private/deleted not publicly listed');
foreach(['admin','operator','guest']as$role)ok(!Policy::canRead($role,array_replace($a,['deleted_at'=>'2026-10-09'])),'Deleted records unavailable by direct UUID');
foreach(['available','preparing','adopted','honorary']as$tab){$sql=Policy::publicTabWhere($tab);foreach(["a.publication_status='published'","a.protection_status='in_care'",'a.deleted_at IS NULL']as$fence)ok(str_contains($sql,$fence),'All public tabs fenced');}
ok(str_contains(Policy::publicTabWhere('available'),"a.application_status='open'"),'Available has open only');
ok(str_contains(Policy::publicTabWhere('available'),'a.is_hall_of_fame=0'),'Available excludes honorary');
ok(str_contains(Policy::publicTabWhere('preparing'),"a.application_status<>'open'"),'Preparation nonopen');
ok(!str_contains(Policy::publicTabWhere('honorary'),'adoption_status='),'Honorary does not filter adopted');
foreach([['all','a'],['unknown','a'],['available','a; DROP TABLE'] ,['available','a.b']]as$args){try{Policy::publicTabWhere(...$args);throw new RuntimeException('Invalid tab or alias allowed');}catch(DomainException $e){$n++;}}
echo "Public animal tab assertions passed: $n\n";
