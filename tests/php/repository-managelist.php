<?php
declare(strict_types=1);
if(!defined('ARRAY_A'))define('ARRAY_A','ARRAY_A');
require __DIR__.'/../../wp-content/plugins/weact-core/src/Animal.php';
require __DIR__.'/../../wp-content/plugins/weact-core/src/Policy.php';
require __DIR__.'/../../wp-content/plugins/weact-core/src/Repository.php';
use Weact\Repository;
$n=0;
function ml_assert($truth,$message){global $n;$n++;if(!$truth)throw new RuntimeException($message);}

/** Query-capturing fake; canned items drive has_more math. */
class CaptureDb {
    public string $prefix='weact_';
    public ?string $last_error=null;
    public array $queries=[];
    public array $items=[];
    public int $total=0;
    public ?string $failOn=null;
    public function prepare(string $sql,...$args): string {
        if(count($args)===1 && is_array($args[0]))$args=$args[0];
        foreach($args as $arg)$sql=preg_replace('/%[dsf]/',is_numeric($arg)?(string)$arg:"'".addslashes((string)$arg)."'",$sql,1);
        return $sql;
    }
    public function esc_like(string $text): string { return addcslashes($text,'_%\\'); }
    public function get_var(string $sql) { $this->queries[]=$sql; if($this->failOn==='count'){ $this->last_error='simulated'; return null; } return $this->total; }
    public function get_results(string $sql,$out=null) { $this->queries[]=$sql; if($this->failOn==='items'){ $this->last_error='simulated'; return null; } return $this->items; }
}
function repo(array $items=[],int $total=0): array { $db=new CaptureDb();$db->items=$items;$db->total=$total;return [$db,new Repository($db)]; }

// Whitelist axes: exact match, prepared value, unknown value rejected
[$db,$repo]=repo();
$out=$repo->manageList('admin',['protection_status'=>'deceased']);
ml_assert(str_contains($db->queries[0],"a.protection_status='deceased'"),'Axis filter applied verbatim');
foreach(['protection_status'=>'bogus','adoption_status'=>'foster','application_status'=>'paused','publication_status'=>'live'] as$key=>$value){
    try{$repo->manageList('admin',[$key=>$value]);throw new RuntimeException('Invalid axis accepted '.$key);}catch(DomainException $expected){$n++;}
}
try{$repo->manageList('admin',['protection_status'=>['deceased']]);throw new RuntimeException('Array axis accepted');}catch(DomainException $expected){$n++;}
// Unknown filter keys are ignored, not applied
$repo->manageList('admin',['species'=>'dog','bogus_axis'=>'x']);
ml_assert(!str_contains($db->queries[0],"'dog'") && !str_contains($db->queries[0],"'x'"),'Unknown filters never reach SQL');

// Operator keeps deceased fenced; admin sees them
[$db,$repo]=repo();
$repo->manageList('operator',[]);
ml_assert(str_contains($db->queries[0],"a.protection_status<>'deceased'"),'Operator deceased fence');
$repo->manageList('admin',[]);
ml_assert(!str_contains($db->queries[2],"a.protection_status<>'deceased'"),'Admin sees deceased');
ml_assert(str_contains($db->queries[0],'a.deleted_at IS NULL'),'Soft delete fence on every list');

// q filter: LIKE with escaped wildcards and 120-char bound
[$db,$repo]=repo();
$repo->manageList('admin',['q'=>'100% 순금']);
ml_assert(str_contains($db->queries[0],'a.name LIKE'),'Name LIKE applied');
ml_assert(str_contains($db->queries[0],'100\\%'),'LIKE wildcards escaped');
$repo->manageList('admin',['q'=>str_repeat('가',300)]);
ml_assert(!str_contains($db->queries[2],str_repeat('가',300)),'Query bound to 120 chars');
ml_assert(str_contains($db->queries[2],str_repeat('가',120)),'Query keeps the first 120 chars');
try{$repo->manageList('admin',['q'=>42]);throw new RuntimeException('Non-string q accepted');}catch(DomainException $expected){$n++;}

// Ordering: updated_at DESC with stable id tiebreak; page size 24; species_code joined; updated_at projected
[$db,$repo]=repo();
$repo->manageList('admin',['offset'=>48]);
ml_assert(str_contains($db->queries[1],'ORDER BY a.updated_at DESC,a.id DESC'),'Stable updated_at ordering');
ml_assert(str_contains($db->queries[1],'LIMIT 24 OFFSET 48'),'Fixed 24 page with offset');
ml_assert(str_contains($db->queries[1],'s.code species_code'),'Species code joined');
ml_assert(str_contains($db->queries[1],'a.updated_at'),'updated_at projected');
ml_assert(str_contains($db->queries[1],'JOIN'),'Species join present');
[$db,$repo]=repo();
$repo->manageList('admin',['offset'=>'-5']);
ml_assert(str_contains($db->queries[1],'OFFSET 0'),'Negative offset clamped');

// has_more math
[$db,$repo]=repo(array_fill(0,24,['public_id'=>'x']),25);
ml_assert($repo->manageList('admin',[])['has_more']===true,'More pages reported');
[$db,$repo]=repo(array_fill(0,1,['public_id'=>'x']),25);
ml_assert($repo->manageList('admin',['offset'=>24])['has_more']===false,'Last page boundary exact');

// public_tab: manage-all vs public-tab scope (Policy::publicTabWhere contract)
[$db,$repo]=repo();
$repo->manageList('admin',[]);
ml_assert(str_contains($db->queries[1],'a.updated_at'),'updated_at projected for manage list');
ml_assert(str_contains($db->queries[1],'a.is_hall_of_fame'),'is_hall_of_fame projected');
ml_assert(!str_contains($db->queries[0],"publication_status='published'"),'Manage-all scope has no public fence');
$repo->manageList('admin',['public_tab'=>'all']);
ml_assert(!str_contains($db->queries[2],"publication_status='published'"),'public_tab=all keeps manage scope');
foreach([['bogus'],[['available']]] as$bad){
    try{$repo->manageList('admin',['public_tab'=>$bad[0]]);throw new RuntimeException('Invalid public_tab accepted');}catch(DomainException $expected){$n++;}
}
// public tab applies the public-screen WHERE and switches to name ordering
foreach(['available'=>['a.application_status=\'open\'',"a.adoption_status='available'","a.is_hall_of_fame=0"],
          'preparing'=>["a.application_status<>'open'","a.adoption_status='available'"],
          'adopted'=>["a.adoption_status='adopted'"],
          'honorary'=>['a.is_hall_of_fame=1']] as$tab=>$fragments){
    [$db,$repo]=repo();
    $repo->manageList('admin',['public_tab'=>$tab]);
    foreach($fragments as$fragment)ml_assert(str_contains($db->queries[0],$fragment),"public_tab=$tab missing $fragment");
    ml_assert(str_contains($db->queries[0],"publication_status='published'"),"public_tab=$tab keeps public fence");
    ml_assert(str_contains($db->queries[1],'ORDER BY a.name,a.id'),"public_tab=$tab orders by name like public list");
    ml_assert(!str_contains($db->queries[1],'updated_at DESC'),"public_tab=$tab drops manage ordering");
}
// unknown public_tab must not reach SQL
[$db,$repo]=repo();
try{$repo->manageList('admin',['public_tab'=>"x' OR 1=1 --"]);throw new RuntimeException('Injected tab accepted');}catch(DomainException $expected){$n++;}

// Unknown role denied
try{(new Repository(new CaptureDb()))->manageList('client',[]);throw new RuntimeException('Unknown role listed');}catch(DomainException $expected){$n++;}

// Query failure throws without leaking SQL details
[$db,$repo]=repo();$db->failOn='count';
try{$repo->manageList('admin',[]);throw new RuntimeException('Count failure swallowed');}catch(RuntimeException $e){ml_assert($e->getMessage()==='Manage list query failed','Count failure generic');}
$db->failOn='items';
try{$repo->manageList('admin',[]);throw new RuntimeException('Items failure swallowed');}catch(RuntimeException $e){ml_assert($e->getMessage()==='Manage list query failed','Items failure generic');}

echo "$n manageList assertions passed\n";
