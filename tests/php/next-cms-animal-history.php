<?php
declare(strict_types=1);
require __DIR__.'/next-cms-animals.php';
use Weact\DomainAnimalBridge as B;
use Weact\Repository as R;
reset_actor();R::$rows=[$row];
$event=['axis'=>'publication','old_value'=>'draft','new_value'=>'published','reason'=>"공개\n검토\t완료\r",'actor_ref'=>'private-actor','occurred_at'=>'2026-10-10 01:02:03.123456','id'=>42];
R::$events=[$event,array_replace($event,['occurred_at'=>'2026-10-10 01:02:03.123455'])];
$start=$count;$h=B::history($uuid,'3');check(array_keys($h)===['id','version','items']);check($h['id']===$uuid && $h['version']===3 && count($h['items'])===2);
check(array_keys($h['items'][0])===['axis','from','to','reason','occurredAt']);check($h['items'][0]['occurredAt']==='2026-10-10T01:02:03.123456Z' && $h['items'][0]['reason']===$event['reason']);
R::$events=[];check(B::history($uuid,3)['items']===[]);R::$events=[$event];
foreach(['0','01','-1','3.0','9007199254740992',[],null,3.0]as$v)status(B::history($uuid,$v),400);
status(B::history('bad',3),400);status(B::history('22345678-1234-4234-8234-123456789abc',3),404);status(B::history($uuid,2),409);
foreach(['valid','disabled','manage','role','changed']as$kind){reset_actor();R::$afterHistory=function()use($kind){$GLOBALS['state'][$kind]=match($kind){'valid','manage'=>false,'disabled','changed'=>true,'role'=>'admin'};};status(B::history($uuid,3),in_array($kind,['valid','disabled'])?401:403);}
reset_actor();R::$afterHistory=function(){R::$rows[0]['version']=4;};status(B::history($uuid,3),409);
reset_actor();R::$rows=[$row];R::$afterHistory=function(){R::$rows[0]['deleted_at']='2026-10-10 01:02:03';};status(B::history($uuid,3),404);
reset_actor();R::$rows=[$row];R::$afterHistory=function(){R::$rows[0]['protection_status']='deceased';};status(B::history($uuid,3),404);
reset_actor();R::$afterHistory=null;R::$rows=[$row];
foreach([['axis'=>'other'],['old_value'=>'unknown'],['new_value'=>'draft'],['reason'=>str_repeat('가',501)],['reason'=>"bad\0"],['reason'=>''],['occurred_at'=>'2026-02-30 01:02:03.123456'],['occurred_at'=>'2026-10-10 01:02:03']]as$bad){R::$events=[array_replace($event,$bad)];status(B::history($uuid,3),503);}
R::$events=array_fill(0,51,$event);status(B::history($uuid,3),503);R::$events=[$event,array_replace($event,['occurred_at'=>'2026-10-10 01:02:03.123457'])];status(B::history($uuid,3),503);
R::$events=[$event,$event];check(count(B::history($uuid,3)['items'])===2);
R::$events=[$event];$GLOBALS['wpdb']->last_error='private database failure';status(B::history($uuid,3),503);$GLOBALS['wpdb']->last_error='';
reset_actor();$GLOBALS['state']['manage']=false;status(B::history($uuid,3),403);reset_actor();$GLOBALS['state']['disabled']=true;status(B::history($uuid,3),401);reset_actor();

// Recheck credentials after the final owner read too.
$reads=0;R::$after=function()use(&$reads){if(++$reads===2)$GLOBALS['state']['valid']=false;};status(B::history($uuid,3),401);
reset_actor();R::$afterHistory=null;R::$rows=[$row];R::$events=[$event];
$route=$routes['/next-cms/animals/(?P<uuid>[a-f0-9-]{36})/history'];
$request=new class($uuid){public function __construct(private $id){}public function get_query_params(){return ['version'=>'3'];}public function get_url_params(){return ['uuid'=>$this->id];}};
$response=($route['callback'])($request);check($response->status===200 && $response->headers['Cache-Control']==='private, no-store');
$bad=new class($uuid){public function __construct(private $id){}public function get_query_params(){return ['version'=>'3','extra'=>'x'];}public function get_url_params(){return ['uuid'=>$this->id];}};check(($route['callback'])($bad)->status===400);
echo 'Next CMS animal history '.($count-$start).' assertions passed'.PHP_EOL;
