<?php
declare(strict_types=1);
require __DIR__.'/../../wp-content/plugins/weact-core/src/CollectionGuard.php';
use Weact\CollectionGuard;

$assertions=0;
function guard_pass(callable $call):void {global $assertions;$call();$assertions++;}
function guard_deny(callable $call):void {
    global $assertions;
    try {$call();} catch (RuntimeException $e) {
        if(!str_starts_with($e->getMessage(),'Collection guard refused:') || str_contains($e->getMessage(),'private-example') || $e->getPrevious()!==null)throw new LogicException('Unsafe guard error message');
        $assertions++;return;
    }
    throw new LogicException('Collection guard accepted drift');
}
$current=['version'=>7,'deleted_at'=>null];
guard_pass(fn()=>CollectionGuard::assertVersion($current,7));
guard_pass(fn()=>CollectionGuard::assertVersion(['version'=>'7','deleted_at'=>null],7));
foreach([[],['version'=>7],['version'=>8,'deleted_at'=>null],['version'=>7,'deleted_at'=>'2026-10-09 00:00:00'],['version'=>'07','deleted_at'=>null],['version'=>true,'deleted_at'=>null],['version'=>7.0,'deleted_at'=>null]]as$bad)guard_deny(fn()=>CollectionGuard::assertVersion($bad,7));
guard_deny(fn()=>CollectionGuard::assertVersion(['version'=>0,'deleted_at'=>null],0));

$receipt=['id'=>'10','source_url'=>'https://weactkorea.org/private-example','raw_fields'=>'{"a":1,"b":2}','mapping_status'=>'mapped','deleted_at'=>null];
$before=$receipt;
guard_pass(fn()=>CollectionGuard::assertReceipt(array_reverse($receipt,true),$receipt));
if($receipt!==$before)throw new LogicException('Guard mutated receipt');
foreach(['source_url'=>'https://weactkorea.org/changed','mapping_status'=>'excluded','id'=>10,'raw_fields'=>'{"b":2,"a":1}']as$key=>$value){$bad=array_replace($receipt,[$key=>$value]);guard_deny(fn()=>CollectionGuard::assertReceipt($bad,$receipt));}
$bad=$receipt;unset($bad['deleted_at']);guard_deny(fn()=>CollectionGuard::assertReceipt($bad,$receipt));
$bad=$receipt;$bad['extra']='value';guard_deny(fn()=>CollectionGuard::assertReceipt($bad,$receipt));
guard_deny(fn()=>CollectionGuard::assertReceipt([],[]));
guard_pass(fn()=>CollectionGuard::assertReceipt(['nested'=>['a'=>1,'b'=>2],'list'=>['first','second']],['list'=>['first','second'],'nested'=>['b'=>2,'a'=>1]]));
guard_deny(fn()=>CollectionGuard::assertReceipt(['list'=>['second','first']],['list'=>['first','second']]));

$record=['source_system'=>'weact_public','source_key'=>'board:11:596','source_url'=>'https://weactkorea.org/base/adopt/adoptable.php?com_board_idx=596','observed_at'=>'2026-10-09 01:00:00.000000','animal_id'=>42,'observation'=>['source_url'=>'https://weactkorea.org/base/adopt/adoptable.php?com_board_idx=596']];
$source=['id'=>'10','source_system'=>'weact_public','source_key'=>$record['source_key'],'source_url'=>$record['observation']['source_url'],'observed_at'=>$record['observed_at'],'entity_kind'=>'animal','animal_id'=>'42','content_id'=>null,'batch_id'=>'5','mapping_status'=>'mapped','raw_fields'=>'private-example'];
guard_pass(fn()=>CollectionGuard::assertSource($source,$record,5,'mapped'));
guard_pass(fn()=>CollectionGuard::assertSource(array_replace($source,['animal_id'=>42,'batch_id'=>5]),$record,5,'mapped'));
foreach(['source_system'=>'other','source_key'=>'board:11:597','source_url'=>'https://weactkorea.org/changed','observed_at'=>'2026-10-09 02:00:00.000000','entity_kind'=>'content','animal_id'=>'43','batch_id'=>'6','mapping_status'=>'excluded','content_id'=>'99']as$key=>$value){$bad=array_replace($source,[$key=>$value]);guard_deny(fn()=>CollectionGuard::assertSource($bad,$record,5,'mapped'));}
foreach(['source_system','source_key','source_url','observed_at','entity_kind','animal_id','content_id','batch_id','mapping_status']as$key){$bad=$source;unset($bad[$key]);guard_deny(fn()=>CollectionGuard::assertSource($bad,$record,5,'mapped'));}
foreach(['042',42.0,true,null,'92233720368547758080']as$id){$bad=array_replace($source,['animal_id'=>$id]);guard_deny(fn()=>CollectionGuard::assertSource($bad,$record,5,'mapped'));}
$bad=$record;unset($bad['animal_id']);guard_deny(fn()=>CollectionGuard::assertSource($source,$bad,5,'mapped'));
$bad=$record;$bad['animal_id']=0;guard_deny(fn()=>CollectionGuard::assertSource($source,$bad,5,'mapped'));
$bad=$record;$bad['source_url']='https://weactkorea.org/changed';guard_deny(fn()=>CollectionGuard::assertSource($source,$bad,5,'mapped'));
guard_deny(fn()=>CollectionGuard::assertSource($source,$record,0,'mapped'));
guard_deny(fn()=>CollectionGuard::assertSource($source,$record,5,'invalid'));

$optionKey='weact_collection_live';$optionValue=['manifest_sha256'=>str_repeat('a',64),'animals'=>155];
foreach([false,true]as$result){
    $writes=0;$reads=0;
    guard_pass(function()use($optionKey,$optionValue,$result,&$writes,&$reads){
        CollectionGuard::persistedOption($optionKey,$optionValue,
            function($key,$value)use($optionKey,$optionValue,$result,&$writes){if($key!==$optionKey || $value!==$optionValue)throw new LogicException('Incorrect option write arguments');$writes++;return $result;},
            function($key)use($optionKey,$optionValue,&$reads){if($key!==$optionKey)throw new LogicException('Incorrect option read arguments');$reads++;return $optionValue;});
    });
    if($writes!==1 || $reads!==1)throw new LogicException('Option must be written and read once');
}
foreach([false,true]as$result)guard_deny(fn()=>CollectionGuard::persistedOption($optionKey,$optionValue,fn()=> $result,fn()=> ['animals'=>154]));
guard_deny(fn()=>CollectionGuard::persistedOption($optionKey,$optionValue,fn()=>true,fn()=>array_reverse($optionValue,true)));
$readAfterFailure=false;
guard_deny(function()use($optionKey,$optionValue,&$readAfterFailure){CollectionGuard::persistedOption($optionKey,$optionValue,
    function(){throw new RuntimeException('private-example write failure');},
    function()use(&$readAfterFailure){$readAfterFailure=true;return [];});});
if($readAfterFailure)throw new LogicException('Read must not follow a thrown write');
guard_deny(fn()=>CollectionGuard::persistedOption($optionKey,$optionValue,fn()=>true,function(){throw new RuntimeException('private-example read failure');}));
guard_deny(fn()=>CollectionGuard::persistedOption($optionKey,$optionValue,function(){throw new Error('private-example callback failure');},fn()=>[]));
echo "collection guard $assertions assertions passed\n";
