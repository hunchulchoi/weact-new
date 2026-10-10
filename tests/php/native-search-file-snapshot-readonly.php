<?php
declare(strict_types=1);
require_once __DIR__.'/../../wp-content/plugins/weact-core/src/NativeSearchFileSnapshotStore.php';
$store=new Weact\NativeSearchFileSnapshotStore('/fixture');
if(($argv[1]??null)==='prepare'){
    $snapshot=(new Weact\NativeSearchIndexSnapshot())->replace([]);
    if($store->save($snapshot,null)!==$snapshot)throw new RuntimeException('Preparation failed');
    echo "Prepared private empty snapshot\n";
}elseif(($argv[1]??null)==='load'){
    $before=file_get_contents('/fixture/native-search-snapshot.json');
    $value=$store->load();
    if($value!==(new Weact\NativeSearchIndexSnapshot())->replace([])||file_get_contents('/fixture/native-search-snapshot.json')!==$before)throw new RuntimeException('Readonly load failed');
    echo "Readonly snapshot load passed\n";
}elseif(($argv[1]??null)==='missing-lock'){
    // Remove the synthetic provisioned lock within the same filesystem view.
    if(!unlink('/fixture/.native-search-snapshot.lock'))throw new LogicException('Test lock removal failed');
    clearstatcache(true,'/fixture/.native-search-snapshot.lock');
    try{$store->load();throw new LogicException('Missing lock accepted');}
    catch(RuntimeException$e){if($e->getMessage()!=='Search file snapshot unavailable'||$e->getPrevious()!==null)throw new LogicException('Unexpected lock refusal');}
    if(file_exists('/fixture/.native-search-snapshot.lock'))throw new LogicException('Read created a lock');
    echo "Missing lock refusal without creation passed\n";
}else throw new LogicException('Invalid test mode');
