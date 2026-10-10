<?php
declare(strict_types=1);
require __DIR__.'/../../wp-content/plugins/weact-core/src/Policy.php';
require __DIR__.'/../../wp-content/plugins/weact-core/src/Repository.php';
$db = new stdClass();
$db->prefix = 'test_wp_';
$repo = new \Weact\Repository($db);
foreach (['get','save','publicAnimal','publicList'] as $method) {
    if (!method_exists($repo,$method)) { throw new RuntimeException('Missing repository method '.$method); }
}
$db->prefix = 'bad;DROP_';
try { new \Weact\Repository($db); throw new RuntimeException('Unsafe prefix accepted'); }
catch (DomainException $expected) {}
class QueryRecorder {
    public $prefix='test_wp_';public $queries=[];
    public function get_var($sql){$this->queries[]=$sql;return 0;}
    public function get_results($sql,$type){$this->queries[]=$sql;return [];}
    public function prepare($sql,...$args){foreach($args as $arg){$sql=preg_replace('/%[dsf]/',is_numeric($arg)?(string)$arg:"'".$arg."'",$sql,1);}return $sql;}
}
define('ARRAY_A','ARRAY_A');
foreach(['available','preparing','adopted','honorary'] as $tab){
    $db=new QueryRecorder();$repo=new \Weact\Repository($db);$repo->publicList(['tab'=>$tab]);
    $sql=implode(' ',$db->queries);
    foreach(["a.publication_status='published'","a.protection_status='in_care'","a.deleted_at IS NULL",'a.is_hall_of_fame='.($tab==='honorary'?'1':'0')] as $clause){
        if(!str_contains($sql,$clause))throw new RuntimeException('Missing public category predicate: '.$clause);
    }
    if($tab==='honorary' && (str_contains($sql,"a.adoption_status=") || str_contains($sql,"a.application_status=")))throw new RuntimeException('Honorary must not guess state axes');
}
foreach([['q'=>[]],['q'=>str_repeat('a',121)],['sex'=>'invalid'],['sex'=>[]],['species'=>[]],['species'=>'bad code'],['min_weight'=>[]],['min_age'=>true],['offset'=>'no'],['limit'=>-1]] as $filters){
    $repo=new \Weact\Repository(new QueryRecorder());
    try{$repo->publicList($filters);throw new RuntimeException('Invalid filters accepted');}catch(DomainException $expected){}
}
echo "repository contract assertions passed\n";
