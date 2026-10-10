<?php
declare(strict_types=1);
namespace Weact {
    final class DomainAnimalMutation {
        public static array $calls=[];
        public static ?string $blocked=null;
        public static function guard(string $uuid): void {
            self::$calls[]=$uuid;
            if($uuid!==strtolower($uuid))throw new \DomainException('Canonical guard identity required');
            if(self::$blocked===$uuid)throw new \DomainException('Controlled writer required');
        }
    }
}
namespace {
ob_start();require __DIR__.'/repository-receipt.php';ob_end_clean();
$hookCount=0;
function hookCheck(bool $ok): void {global $hookCount;$hookCount++;if(!$ok)throw new RuntimeException('Trusted hook assertion failed');}
function hookThrows(callable $call,string $class): void {$caught=null;try{$call();}catch(Throwable $error){$caught=$error;}hookCheck($caught!==null && get_class($caught)===$class);}
$params=(new ReflectionMethod(Weact\Repository::class,'save'))->getParameters();
hookCheck(count($params)===8 && $params[5]->getName()==='beforeCommit' && $params[6]->getName()==='beforeWrite' && $params[7]->getName()==='transactionGuard');
final class HookWpdb extends MockWpdb {
    public array $trace=[];
    public bool $failRollback=false;
    public bool $lostConnection=false;
    public bool $loseAfterUpdate=false;
    public bool $loseAfterCommit=false;
    public bool $errorAfterUpdate=false;
    public bool $errorAfterRead=false;
    public function query(string $sql){$this->trace[]=$sql;if($sql==='ROLLBACK' && $this->failRollback)return false;$value=parent::query($sql);if($sql==='COMMIT' && $this->loseAfterCommit)$this->lostConnection=true;return$value;}
    public function get_row(string $sql,string $output_type=ARRAY_A){$locked=str_ends_with($sql,' FOR UPDATE');$this->trace[]=$locked?'LOCK':'READ';$value=parent::get_row($sql,$output_type);if(!$locked && $this->errorAfterRead)$this->last_error='PRIVATE_SQL_SENTINEL';return$value;}
    public function insert(string $table,array $data){$this->trace[]='INSERT';return parent::insert($table,$data);}
    public function update(string $table,array $data,array $where){$this->trace[]='UPDATE';$value=parent::update($table,$data,$where);if($this->loseAfterUpdate)$this->lostConnection=true;if($this->errorAfterUpdate)$this->last_error='PRIVATE_SQL_SENTINEL';return$value;}
    public function delete(string $table,array $where){$this->trace[]='DELETE';return parent::delete($table,$where);}
}
function hookFixture(): array {
    $db=new HookWpdb();$repo=new Weact\Repository($db);$old=$repo->save(['name'=>'합성 개체','species_code'=>'dog'],'operator','fixture',null);
    $db->trace=[];$db->txLog=[];Weact\DomainAnimalMutation::$calls=[];
    return[$db,$repo,$old];
}
function hookGuard(HookWpdb $db): Closure {return function()use($db){$db->trace[]='GUARD';if(!$db->inTransaction || $db->lostConnection)throw new RuntimeException('Transaction guard failed');};}
[$db,$repo,$old]=hookFixture();$before=$db->tables;$commitCalled=false;$writeCalled=false;
$replay=$repo->save(['public_id'=>$old['public_id'],'name'=>'not stored'],'operator','fixture',999,'',function()use(&$commitCalled){$commitCalled=true;},function($locked)use(&$writeCalled,$old){$writeCalled=true;hookCheck($locked===$old);return$locked;},hookGuard($db));
hookCheck($replay===$old && $writeCalled && !$commitCalled && $db->tables===$before);
hookCheck($db->txLog===['START TRANSACTION','ROLLBACK'] && !$db->inTransaction);
hookCheck(Weact\DomainAnimalMutation::$calls===[$old['public_id']]);
foreach(['changed','reordered','empty','missing','scalar']as$case){
    [$db,$repo,$old]=hookFixture();$before=$db->tables;$input=['public_id'=>$old['public_id'],'name'=>'replacement'];
    if($case==='missing')$input['public_id']='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    hookThrows(fn()=>$repo->save($input,'operator','fixture',1,'',null,fn($locked)=>match($case){'changed'=>array_replace($locked,['name'=>'forged']),'reordered'=>array_reverse($locked,true),'empty'=>[],'scalar'=>false,default=>$old},hookGuard($db)),RuntimeException::class);
    hookCheck($db->tables===$before && $db->txLog===['START TRANSACTION','ROLLBACK']);
}
[$db,$repo,$old]=hookFixture();$before=$db->tables;
hookThrows(fn()=>$repo->save(['public_id'=>$old['public_id'],'name'=>'new'],'operator','fixture',1,'',null,function(){throw new LogicException('Trusted refusal');},hookGuard($db)),LogicException::class);
hookCheck($db->tables===$before && $db->txLog===['START TRANSACTION','ROLLBACK']);
[$db,$repo,$old]=hookFixture();$before=$db->tables;$db->failRollback=true;
hookThrows(fn()=>$repo->save(['public_id'=>$old['public_id']],'operator','fixture',1,'',null,fn($locked)=>$locked,hookGuard($db)),RuntimeException::class);
hookCheck($db->tables===$before && !in_array('COMMIT',$db->txLog,true));
[$db,$repo,$old]=hookFixture();$before=$db->tables;$db->loseAfterUpdate=true;
hookThrows(fn()=>$repo->save(['public_id'=>$old['public_id'],'name'=>'new'],'operator','fixture',1,'',null,fn()=>null,hookGuard($db)),RuntimeException::class);
hookCheck($db->tables===$before && !$db->inTransaction && !in_array('COMMIT',$db->txLog,true));
[$db,$repo,$old]=hookFixture();$db->loseAfterCommit=true;
$saved=$repo->save(['public_id'=>$old['public_id'],'name'=>'updated','adoption_status'=>'adopted','videos'=>[]],'operator','fixture',1,'합성 전환',function()use($db){$db->trace[]='BEFORE_COMMIT';},function($locked)use($db){$db->trace[]='BEFORE_WRITE';return null;},hookGuard($db));
hookCheck($saved['name']==='updated' && $saved['version']===2 && $db->lostConnection && !$db->inTransaction);
hookCheck(end($db->trace)==='COMMIT');
foreach($db->trace as$index=>$step){
    if(in_array($step,['INSERT','UPDATE','DELETE','READ','BEFORE_WRITE','BEFORE_COMMIT'],true))hookCheck($db->trace[$index-1]==='GUARD' && $db->trace[$index+1]==='GUARD');
    if(in_array($step,['START TRANSACTION','LOCK'],true))hookCheck($db->trace[$index+1]==='GUARD');
    if($step==='COMMIT')hookCheck($db->trace[$index-1]==='GUARD');
}
// Every trusted checkpoint can reject. Even late receipt writes roll back with
// the owner/events; no guard runs against a successfully committed transaction.
$guardPoints=count(array_filter($db->trace,fn($step)=>$step==='GUARD'));
for($rejectAt=0;$rejectAt<$guardPoints;$rejectAt++){
    [$db,$repo,$old]=hookFixture();$before=$db->tables;$calls=0;
    $guard=function()use($db,$rejectAt,&$calls){if($calls++===$rejectAt)throw new LogicException('Scoped authority revoked');hookCheck($db->inTransaction);};
    $receipt=function()use($db){$db->insert('test_wp_fixture_receipts',['owner'=>'synthetic']);};
    hookThrows(fn()=>$repo->save(['public_id'=>$old['public_id'],'name'=>'updated','adoption_status'=>'adopted','videos'=>[]],'operator','fixture',1,'합성 전환',$receipt,fn()=>null,$guard),LogicException::class);
    hookCheck($db->tables===$before && !$db->inTransaction && !in_array('COMMIT',$db->txLog,true));
}
// Creation uses the same trusted checkpoints and preserves a null locked owner.
$db=new HookWpdb();$repo=new Weact\Repository($db);$seen=false;
$created=$repo->save(['name'=>'합성 신규','species_code'=>'dog'],'operator','fixture',null,'',null,function($locked)use(&$seen){$seen=$locked===null;return null;},hookGuard($db));
hookCheck($seen && $created['version']===1 && !$db->inTransaction);
// Guard failures immediately after START must still roll back.
[$db,$repo,$old]=hookFixture();$before=$db->tables;
hookThrows(fn()=>$repo->save(['public_id'=>$old['public_id']],'operator','fixture',1,'',null,null,function(){throw new LogicException('After start refusal');}),LogicException::class);
hookCheck($db->tables===$before && $db->txLog===['START TRANSACTION','ROLLBACK']);
// Native controlled-owner protection applies to locked writes, never plain reads.
[$db,$repo,$old]=hookFixture();$before=$db->tables;Weact\DomainAnimalMutation::$blocked=$old['public_id'];
hookCheck($repo->get($old['public_id'])===$old && Weact\DomainAnimalMutation::$calls===[]);
hookThrows(fn()=>$repo->save(['public_id'=>$old['public_id'],'name'=>'bypass'],'operator','fixture',1),DomainException::class);
hookCheck($db->tables===$before && $db->txLog===['START TRANSACTION','ROLLBACK']);
Weact\DomainAnimalMutation::$blocked=null;
// The guard uses canonical ledger identity without changing legacy SQL identity.
$upper='ABCDEFAB-1234-4234-8234-123456789ABC';$db=new HookWpdb();$repo=new Weact\Repository($db);Weact\DomainAnimalMutation::$calls=[];
$created=$repo->save(['public_id'=>$upper,'slug'=>'synthetic-upper-uuid','name'=>'합성 대문자 UUID','species_code'=>'dog'],'operator','fixture',null);
hookCheck($created['public_id']===$upper && Weact\DomainAnimalMutation::$calls===[strtolower($upper)]);
$updated=$repo->save(['public_id'=>$upper,'name'=>'합성 대문자 수정'],'operator','fixture',1);
hookCheck($updated['public_id']===$upper && $updated['version']===2 && Weact\DomainAnimalMutation::$calls===[strtolower($upper),strtolower($upper)]);
// The real guard issues SQL and can reset last_error: inspect originating read
// and DML errors BEFORE invoking it, even with a plausible result value.
foreach(['update','read']as$kind){
    [$db,$repo,$old]=hookFixture();$before=$db->tables;
    $db->errorAfterUpdate=$kind==='update';$db->errorAfterRead=$kind==='read';
    $guard=function()use($db){$db->last_error=null;if(!$db->inTransaction)throw new RuntimeException('Missing transaction');};
    hookThrows(fn()=>$repo->save(['public_id'=>$old['public_id'],'name'=>'must rollback'],'operator','fixture',1,'',null,null,$guard),RuntimeException::class);
    hookCheck($db->tables===$before && !$db->inTransaction && !in_array('COMMIT',$db->txLog,true));
}
echo "$hookCount repository trusted hook assertions passed\n";
}
