<?php
declare(strict_types=1);
$kind=$argv[1];
function wp_get_environment_type():string {global $kind;return $kind==='production'?'production':'staging';}
$wpdb=(object)['prefix'=>$kind==='foreign-prefix'?'other_':'weactnew_'];
putenv('WEACT_DATA_SCOPE='.($kind==='foreign-scope'?'other':'weact-new'));
putenv('WEACT_COLLECTION_APPLY='.($kind==='missing-opt-in'?'':'1'));
try{require __DIR__.'/../../scripts/migration/apply-collection.php';}catch(RuntimeException $e){
    if($e->getMessage()==='Explicit scoped staging import only'){echo "collection gate denied before file/database access\n";exit(0);}throw $e;
}
throw new RuntimeException('Unsafe import gate accepted');
