<?php
declare(strict_types=1);
define('WEACT_CONTENTS_SEARCH_DRY_RUN_LIBRARY_ONLY',true);
require __DIR__.'/../../scripts/search/contents-source-dry-run.php';
$checks=0;function ok($v){global $checks;++$checks;if(!$v)throw new RuntimeException('Safe PDO assertion failed');}
function bad(callable $f){global $checks;++$checks;try{$f();}catch(RuntimeException|DomainException $e){ok(!str_contains($e->getMessage(),'PRIVATE'));return;}throw new RuntimeException('Unsafe operation accepted');}
class FakeStatement extends PDOStatement {
 public array $bound=[];public bool $closed=false;public int $fetches=0;
 public function __construct(public array $rows,public string $fault=''){}
 public function bindValue(string|int $param,mixed $value,int $type=PDO::PARAM_STR):bool {$this->bound[$param]=[$value,$type];if($this->fault==='bind')return false;return true;}
 public function execute(?array $params=null):bool {if($this->fault==='execute')throw new RuntimeException('PRIVATE SQL ERROR');return true;}
 public function fetch(int $mode=PDO::FETCH_DEFAULT,int $orientation=PDO::FETCH_ORI_NEXT,int $offset=0):mixed {++$this->fetches;if($this->fault==='fetch')throw new RuntimeException('PRIVATE FETCH ERROR');if($this->fault==='fetchSilent')return false;return array_shift($this->rows)??false;}
 public function errorCode():?string {return $this->fault==='fetchSilent'?'HY000':'00000';}
 public function closeCursor():bool {$this->closed=true;if($this->fault==='close')throw new RuntimeException('PRIVATE CLOSE ERROR');return true;}
}
class FakePDO extends PDO {
 public array $attrs=[],$prepared=[],$commands=[];public array $rows=[];public string $fault='';public bool $active=false;public int $rollbacks=0;public ?FakeStatement $statement=null;public string $driver='mysql';public mixed $emulateReport=false;
 public function __construct(){}
 public function getAttribute(int $attribute):mixed {if($attribute===PDO::ATTR_DRIVER_NAME)return $this->driver;if($attribute===PDO::ATTR_EMULATE_PREPARES)return$this->emulateReport;return $this->attrs[$attribute]??null;}
 public function setAttribute(int $attribute,mixed $value):bool {if($this->fault==='attribute')return false;$this->attrs[$attribute]=$value;return true;}
 public function prepare(string $sql,array $options=[]):PDOStatement|false {$this->prepared[]=$sql;if($this->fault==='prepare')return false;return $this->statement=new FakeStatement($this->rows,$this->fault);}
 public function exec(string $sql):int|false {$this->commands[]=$sql;return $this->fault==='session'?false:0;}
 public function query(string $sql,?int $fetchMode=null,mixed ...$args):PDOStatement|false {$this->commands[]=$sql;return new FakeStatement([['active'=>$this->active?'1':'0','read_only'=>$this->fault==='readonly'?'0':'1','isolation'=>'READ-COMMITTED']]);}
 public function inTransaction():bool {return $this->active;}
 public function beginTransaction():bool {if($this->fault==='beginFalse')return false;$this->active=true;if($this->fault==='beginActiveThrow')throw new RuntimeException('PRIVATE BEGIN');return $this->fault!=='beginActiveFalse';}
 public function rollBack():bool {++$this->rollbacks;if($this->fault==='rollback')return false;$this->active=false;return true;}
}
$db=new FakePDO;$db->rows=[['id'=>'1']];$read=new Weact\PdoContentsSearchReader($db);$rows=$read('SELECT id FROM domain_contents WHERE id>:after LIMIT :limit',['after'=>0,'limit'=>1]);
ok($rows===[['id'=>'1']]);ok($db->attrs[PDO::ATTR_ERRMODE]===PDO::ERRMODE_EXCEPTION);ok($db->attrs[PDO::ATTR_EMULATE_PREPARES]===false);ok($db->attrs[1000]===false);
// pdo_mysql may return native-prepares false as integer zero. No loose coercion.
foreach([false,0]as$value){$native=new FakePDO;$native->emulateReport=$value;$native->rows=[['id'=>'1']];$reader=new Weact\PdoContentsSearchReader($native);ok($reader('SELECT id FROM domain_contents LIMIT :limit',['limit'=>1])===[['id'=>'1']]);ok($native->attrs[PDO::ATTR_EMULATE_PREPARES]===false);}
foreach([true,1,'0','1',0.0,null,[],new stdClass]as$value){$native=new FakePDO;$native->emulateReport=$value;bad(fn()=>new Weact\PdoContentsSearchReader($native));ok($native->prepared===[]);}
ok($db->statement->bound===[':after'=>[0,PDO::PARAM_INT],':limit'=>[1,PDO::PARAM_INT]]);ok($db->statement->closed);
$db->rows=[['title'=>'한글']];$read('SELECT title FROM domain_contents WHERE title=:title LIMIT :limit',['title'=>'한글','limit'=>1]);ok($db->statement->bound[':title']===['한글',PDO::PARAM_STR]);
foreach(['DELETE FROM t','SELECT x FROM t; DELETE FROM t','SELECT x INTO OUTFILE :path FROM t LIMIT :limit','SELECT LOAD_FILE(:x) LIMIT :limit','SELECT GET_LOCK(:x,1) LIMIT :limit','SELECT SLEEP(1) LIMIT :limit','SELECT x FROM t FOR UPDATE LIMIT :limit','SELECT x FROM t LOCK IN SHARE MODE LIMIT :limit','SELECT x FROM t -- comment\n LIMIT :limit','SELECT x FROM t /*comment*/ LIMIT :limit','SELECT @secret FROM t LIMIT :limit','SELECT x FROM t UNION SELECT x FROM t LIMIT :limit','SELECT x FROM t LIMIT 1','SELECT x FROM t WHERE x=:x OR y=:x LIMIT :limit']as$sql){$n=count($db->prepared);bad(fn()=>$read($sql,['limit'=>1]));ok(count($db->prepared)===$n);}
foreach([[],['limit'=>0],['limit'=>101],['limit'=>'1'],['limit'=>true],['limit'=>1,'extra'=>'PRIVATE'],['limit'=>1,'title'=>null],['limit'=>1,'title'=>1.0],['limit'=>1,'title'=>"\xFF"],['limit'=>1,'title'=>"\x00"]]as$params)bad(fn()=>$read('SELECT title FROM domain_contents WHERE title=:title LIMIT :limit',$params));
foreach(['attribute','prepare','bind','execute','fetch','fetchSilent','close']as$fault){$db=new FakePDO;$db->fault=$fault;bad(function()use($db){$r=new Weact\PdoContentsSearchReader($db);$r('SELECT id FROM domain_contents LIMIT :limit',['limit'=>1]);});}
$db=new FakePDO;$db->rows=[['id'=>'1'],['id'=>'2']];$r=new Weact\PdoContentsSearchReader($db);bad(fn()=>$r('SELECT id FROM domain_contents LIMIT :limit',['limit'=>1]));ok($db->statement->closed);
$db=new FakePDO;$db->rows=[['body'=>str_repeat('a',8388609)]];$r=new Weact\PdoContentsSearchReader($db);bad(fn()=>$r('SELECT body FROM domain_contents LIMIT :limit',['limit'=>1]));
$db=new FakePDO;$db->driver='sqlite';bad(fn()=>new Weact\PdoContentsSearchReader($db));
$env=['WEACT_SEARCH_SOURCE_DRY_RUN_ALLOW'=>'1','WEACT_SEARCH_SOURCE_REMOTE_ALLOW'=>'1','WEACT_SEARCH_SOURCE_INTERNAL_ALLOW'=>'0','WEACT_SEARCH_SOURCE_ENVIRONMENT'=>'staging','WEACT_DATA_SCOPE'=>'weact-new','WEACT_SEARCH_SOURCE_TABLE_PREFIX'=>'weactnew_weact_',
 'WEACT_SEARCH_SOURCE_DB_HOST'=>'stage.devfor.link','WEACT_SEARCH_SOURCE_DB_PORT'=>'3306','WEACT_SEARCH_SOURCE_DB_NAME'=>'synthetic_db','WEACT_SEARCH_SOURCE_DB_USER'=>'synthetic_user','WEACT_SEARCH_SOURCE_DB_PASSWORD'=>'PRIVATE_PASSWORD'];
foreach(['WEACT_SEARCH_SOURCE_DRY_RUN_ALLOW'=>'0','WEACT_SEARCH_SOURCE_INTERNAL_ALLOW'=>'1','WEACT_SEARCH_SOURCE_ENVIRONMENT'=>'production','WEACT_DATA_SCOPE'=>'customer','WEACT_SEARCH_SOURCE_DB_HOST'=>'localhost','WEACT_SEARCH_SOURCE_DB_PORT'=>'03306','WEACT_SEARCH_SOURCE_DB_NAME'=>'db;host=evil','WEACT_SEARCH_SOURCE_TABLE_PREFIX'=>'other_', 'WEACT_SEARCH_SOURCE_DB_USER'=>'','WEACT_SEARCH_SOURCE_DB_PASSWORD'=>'','WEACT_SEARCH_SOURCE_LIMIT'=>'101']as$key=>$value){$changed=array_replace($env,[$key=>$value]);bad(fn()=>ContentsSourceDryRun::config($changed));}
$internal=array_replace($env,['WEACT_SEARCH_SOURCE_REMOTE_ALLOW'=>'0','WEACT_SEARCH_SOURCE_INTERNAL_ALLOW'=>'1','WEACT_SEARCH_SOURCE_DB_HOST'=>'mariadb']);ok(ContentsSourceDryRun::config($internal)['host']==='mariadb');bad(fn()=>ContentsSourceDryRun::config(array_replace($internal,['WEACT_SEARCH_SOURCE_DB_PORT'=>'3307'])));
$db=new FakePDO;$calls=0;ob_start();$summary=ContentsSourceDryRun::execute($env,static function($dsn,$user,$password,$options)use($db,&$calls){++$calls;ok($dsn==='mysql:host=stage.devfor.link;port=3306;dbname=synthetic_db;charset=utf8mb4');ok($password==='PRIVATE_PASSWORD');return$db;});$stdout=ob_get_clean();
ok($calls===1&&$stdout==='');ok($summary['documentCount']===0&&$summary['unknownPublishedAtCount']===0&&$summary['transactionClosed']===true);ok($summary['aggregateDigest']===hash('sha256',''));
ok($db->rollbacks===1&&!$db->active);ok(in_array('SET SESSION TRANSACTION ISOLATION LEVEL READ COMMITTED',$db->commands,true));ok(in_array('SET SESSION TRANSACTION READ ONLY',$db->commands,true));ok(!str_contains(json_encode($summary),'PRIVATE'));
foreach(['readonly','session','prepare','rollback']as$fault){$db=new FakePDO;$db->fault=$fault;bad(fn()=>ContentsSourceDryRun::execute($env,fn()=>$db));if($fault==='prepare')ok($db->rollbacks===1);}
$doc=['id'=>'1','public_id'=>'12345678-1234-5234-8234-123456789abc','version'=>'1','kind'=>'story','title'=>'SYNTHETIC_PRIVATE_TITLE','summary'=>'SYNTHETIC_PRIVATE_SUMMARY','body_html'=>'<p>SYNTHETIC_PRIVATE_BODY</p>','publication_status'=>'published','author_ref'=>null,'source_published_at'=>null,'created_at'=>'2020-01-01 00:00:00','updated_at'=>'2020-01-01 00:00:00','deleted_at'=>null,'source_count'=>'0','source_system'=>null,'source_key'=>null,'source_url'=>null,'source_observed_at'=>null,'source_mapping_status'=>null,'source_entity_kind'=>null,'source_animal_id'=>null];
$second=$doc;$second['id']='2';$second['public_id']='22345678-1234-5234-8234-123456789abc';$second['source_published_at']='2021-01-01 00:00:00';$db=new FakePDO;$db->rows=[$doc,$second];
ob_start();$summary=ContentsSourceDryRun::execute($env,fn()=>$db);$stdout=ob_get_clean();ok($stdout==='');ok($summary['documentCount']===2&&$summary['unknownPublishedAtCount']===1&&$summary['sourceIdentityCount']===0);ok(preg_match('/^[a-f0-9]{64}$/D',$summary['aggregateDigest'])===1);ok(!str_contains(json_encode($summary),'SYNTHETIC_PRIVATE'));ok(count($db->prepared)===2);
foreach([['WEACT_SEARCH_SOURCE_MAX_DOCUMENTS'=>'1'],['WEACT_SEARCH_SOURCE_LIMIT'=>'1','WEACT_SEARCH_SOURCE_MAX_BATCHES'=>'1']]as$limits){$db=new FakePDO;$db->rows=isset($limits['WEACT_SEARCH_SOURCE_LIMIT'])?[$doc]:[$doc,$second];bad(fn()=>ContentsSourceDryRun::execute(array_replace($env,$limits),fn()=>$db));ok($db->rollbacks===1&&!$db->active);}
$db=new FakePDO;$db->active=true;bad(fn()=>ContentsSourceDryRun::execute($env,fn()=>$db));ok($db->commands===[]&&$db->rollbacks===0);
foreach(['beginActiveFalse','beginActiveThrow']as$fault){$db=new FakePDO;$db->fault=$fault;bad(fn()=>ContentsSourceDryRun::execute($env,fn()=>$db));ok($db->rollbacks===1&&!$db->active&&$db->prepared===[]);}
$db=new FakePDO;$db->fault='beginFalse';bad(fn()=>ContentsSourceDryRun::execute($env,fn()=>$db));ok($db->rollbacks===0&&!$db->active&&$db->prepared===[]);
ok(!defined('ABSPATH')&&!class_exists('WP_Post'));echo 'Contents PDO '.$checks." assertions passed\n";
