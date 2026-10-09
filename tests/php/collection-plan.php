<?php
declare(strict_types=1);
require __DIR__.'/../../wp-content/plugins/weact-core/src/Animal.php';
require __DIR__.'/../../wp-content/plugins/weact-core/src/CollectionPlan.php';
use Weact\CollectionPlan;
$animal=['public_id'=>'723f1a9e-40c2-5378-90bf-28a19e6d6e53','slug'=>'source-11-596','name'=>'푸치','species_code'=>'dog','sex'=>'male','birth_date'=>'2022-10-04','birth_precision'=>'exact','weight_kg'=>15.4,'protection_status'=>'in_care','adoption_status'=>'available','application_status'=>'open','publication_status'=>'published','is_hall_of_fame'=>false,'adoption_application_url'=>'https://forms.gle/example'];
$r=['source_key'=>'board:11:596','animal'=>$animal,'observation'=>['source_system'=>'weact_public','source_key'=>'board:11:596','page_kind'=>'animal','status'=>'ok','source_url'=>'https://weactkorea.org/base/adopt/adoptable.php?com_board_basic=read_form&com_board_idx=596&com_board_id=11','fetched_at'=>'2026-10-09T01:00:00+00:00','fields'=>['raw_name'=>'푸치']], 'gallery_urls'=>['https://weactkorea.org/base/img/adopt/Puchi_00.jpg'],'mapping_notes'=>['in_care is operational import default, not observed fact']];
$doc=['records'=>[$r]];
$plan=CollectionPlan::validate($doc);
if(count($plan)!==1 || $plan[0]['animal']['name']!=='푸치')throw new RuntimeException('Plan projection lost');
$draft=CollectionPlan::draft($animal);
if($draft['publication_status']!=='draft' || $draft['application_status']!=='closed' || $draft['adoption_status']!=='available')throw new RuntimeException('Unsafe initial state');
if(!CollectionPlan::matches($plan[0]['animal'],$animal))throw new RuntimeException('Normalized comparison failed');
$edited=$animal;$edited['name']='운영자 수정';
if(CollectionPlan::matches($edited,$animal))throw new RuntimeException('Operator mutation accepted');
$unknown=$doc;$unknown['records'][0]['animal']['species_code']='unknown';
if(CollectionPlan::validate($unknown)[0]['animal']['species_code']!=='unknown')throw new RuntimeException('Unknown species must not become dog');
$tests=5;
function denied(array $doc):void {global $tests;try{CollectionPlan::validate($doc);}catch(Throwable $e){$tests++;return;}throw new RuntimeException('Unsafe plan accepted');}
$bad=$doc;$bad['records'][]=$r;denied($bad);
$bad=$doc;$bad['records'][0]['observation']['source_system']='unknown';denied($bad);
$bad=$doc;$bad['records'][0]['observation']['source_key']='board:11:1';denied($bad);
$bad=$doc;$bad['records'][0]['observation']['source_url']='https://evil.example/';denied($bad);
$bad=$doc;$bad['records'][0]['observation']['source_url']='https://user@weactkorea.org/base/adopt/adoptable.php?com_board_basic=read_form&com_board_idx=596&com_board_id=11';denied($bad);
$bad=$doc;$bad['records'][0]['animal']['weight_kg']=-1;denied($bad);
$bad=$doc;$bad['records'][0]['gallery_urls']=['https://weactkorea.org/base/img/Burger.svg'];denied($bad);
$bad=$doc;$bad['records'][0]['gallery_urls']=['https://weactkorea.org/base/img/adopt/../secret.jpg'];denied($bad);
$bad=$doc;$bad['records'][0]['animal']['id']=123;denied($bad);
$bad=$doc;$bad['records'][0]['observation']['fetched_at']='tomorrow';denied($bad);
$bad=$doc;$bad['records'][0]['animal']['publication_status']='hidden';denied($bad);
$bad=$doc;$bad['records'][0]['animal']['adoption_status']='adopted';denied($bad);
$entry=['source_key'=>$r['source_key'],'public_id'=>$animal['public_id'],'photos'=>[['url'=>$r['gallery_urls'][0],'sha256'=>str_repeat('a',64),'mime'=>'image/jpeg','bytes'=>4,'path'=>'artifacts/collection-media/'.str_repeat('b',64).'.jpg']], 'errors'=>[]];
if(count(CollectionPlan::mediaEntries($r,$entry)['photos'])!==1)throw new RuntimeException('Media manifest rejected');$tests++;
$entry['photos']=[];$entry['errors']=[['url'=>$r['gallery_urls'][0],'error'=>'HTTP Error 404: Not Found']];
if(count(CollectionPlan::mediaEntries($r,$entry)['unavailable'])!==1)throw new RuntimeException('Source missing photo should be explicit');$tests++;
foreach(['HTTP Error 403: Forbidden','Timed out']as$error){$entry['errors'][0]['error']=$error;try{CollectionPlan::mediaEntries($r,$entry);}catch(DomainException $e){$tests++;continue;}throw new RuntimeException('Incomplete media silently accepted');}
$entry['errors']=[];try{CollectionPlan::mediaEntries($r,$entry);}catch(DomainException $e){$tests++;}
echo "collection plan $tests assertions passed\n";
