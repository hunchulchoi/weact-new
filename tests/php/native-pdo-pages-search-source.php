<?php
declare(strict_types=1);
$file=__DIR__.'/../../wp-content/plugins/weact-core/src/NativePdoPagesSearchSource.php';
if(!is_file($file))throw new RuntimeException('Native PDO page search source missing');require_once $file;
use Weact\NativePdoPagesSearchSource as S;
$checks=0;
function ok(bool $value):void{++$GLOBALS['checks'];if(!$value)throw new RuntimeException('Native PDO contract failed');}
function denied(callable $call,string $class=RuntimeException::class):void{
 ++$GLOBALS['checks'];try{$call();}catch(Throwable $error){ok($error instanceof $class);ok(!preg_match('/PRIVATE|SELECT|password|dsn|host=|secret/', $error->getMessage()));ok($error->getPrevious()===null);return;}throw new RuntimeException('Missing safe PDO refusal');
}
class PagesPdoStatement extends PDOStatement {
 public array $bound=[];public int $fetches=0,$closes=0;public bool $executed=false;
 public function __construct(public array $rows,public string $fault=''){}
 public function bindValue(string|int $param,mixed $value,int $type=PDO::PARAM_STR):bool {if($this->fault==='bindThrow')throw new RuntimeException('PRIVATE bind password');$this->bound[$param]=[$value,$type];return $this->fault!=='bindFalse';}
 public function execute(?array $params=null):bool {ok($params===null);$this->executed=true;if($this->fault==='executeThrow')throw new RuntimeException('PRIVATE SQL host=secret');return $this->fault!=='executeFalse';}
 public function fetch(int $mode=PDO::FETCH_DEFAULT,int $orientation=PDO::FETCH_ORI_NEXT,int $offset=0):mixed {ok($mode===PDO::FETCH_ASSOC);++$this->fetches;if($this->fault==='fetchThrow')throw new RuntimeException('PRIVATE row');if($this->fault==='fetchSilent')return false;return array_shift($this->rows)??false;}
 public function errorCode():?string {if($this->fault==='errorThrow')throw new RuntimeException('PRIVATE code');return match($this->fault){'fetchSilent','errorFailure'=>'HY000','errorNull'=>null,default=>'00000'};}
 public function closeCursor():bool {++$this->closes;if($this->fault==='closeThrow')throw new RuntimeException('PRIVATE cursor');return $this->fault!=='closeFalse';}
}
class PagesPdoDatabase extends PDO {
 public array $attrs=[],$sets=[],$prepared=[],$statements=[],$commands=[],$reports=[];public ?array $faults=null;public string $driver='mysql',$fault='';
 public function __construct(public array $batches=[]){}
 public function getAttribute(int $attribute):mixed {if($this->fault==='getAttribute')throw new RuntimeException('PRIVATE credentials');if($attribute===PDO::ATTR_DRIVER_NAME)return $this->driver;return array_key_exists($attribute,$this->reports)?$this->reports[$attribute]:($this->attrs[$attribute]??null);}
 public function setAttribute(int $attribute,mixed $value):bool {$this->sets[]=[$attribute,$value];if($this->fault==='setThrow')throw new RuntimeException('PRIVATE configure');if($this->fault==='setFalse')return false;$this->attrs[$attribute]=$value;return true;}
 public function prepare(string $sql,array $options=[]):PDOStatement|false {ok($options===[]);$index=count($this->prepared);foreach($this->statements as$previous)ok($previous->closes===1);$this->prepared[]=$sql;if($this->fault==='prepareThrow')throw new RuntimeException('PRIVATE SELECT');if($this->fault==='prepareFalse')return false;return $this->statements[]=new PagesPdoStatement($this->batches[$index]??[],is_array($this->faults??null)?($this->faults[$index]??''):$this->fault);}
 public function exec(string $statement):int|false {$this->commands[]='exec';throw new RuntimeException('Unexpected session operation');}
 public function query(string $query,?int $fetchMode=null,mixed ...$fetchModeArgs):PDOStatement|false {$this->commands[]='query';throw new RuntimeException('Unexpected arbitrary SQL');}
 public function beginTransaction():bool {$this->commands[]='begin';throw new RuntimeException('Unexpected transaction ownership');}
 public function commit():bool {$this->commands[]='commit';throw new RuntimeException('Unexpected commit');}
 public function rollBack():bool {$this->commands[]='rollback';throw new RuntimeException('Unexpected rollback');}
}

function pageMetadata(array $values=[]):array{
 $out=[];foreach($values as$key=>$value)$out[]=['id'=>(string)(count($out)+1),'key'=>$key,'value'=>$value];return$out;
}
function pageRow(string $page='about',int $id=12,array $meta=[]):array{
 $bytes=0;$largest=0;foreach($meta as$item){$bytes+=strlen($item['key'])+strlen($item['value']);$largest=max($largest,strlen($item['value']));}
 return['ID'=>(string)$id,'post_type'=>'weact_page','post_status'=>'publish','post_password'=>'','post_author'=>'0','post_date'=>'2026-10-10 09:00:00','post_date_gmt'=>'2026-10-10 00:00:00','post_modified_gmt'=>'2026-10-10 01:00:00','post_name'=>$page,'post_title'=>'한국어 안내','post_excerpt'=>'<p>소개 &amp; 안내</p>','post_content'=>'<p>원문 내용</p><table><tr><td>구조</td><td>입양</td></tr></table><script>PRIVATE_SCRIPT</script>[gallery ids="PRIVATE_ID"]','text_oversized'=>'0','owner_count'=>'1','metadata_count'=>(string)count($meta),'metadata_bytes'=>(string)$bytes,'metadata_largest'=>(string)$largest,'metadata_json'=>json_encode($meta,JSON_THROW_ON_ERROR),'metadata_oversized'=>'0','batch_oversized'=>'0'];
}
$now=new DateTimeImmutable('2026-10-11T00:00:00Z');$r=pageRow();
$reflection=new ReflectionClass(S::class);ok($reflection->isFinal());$methods=array_map(static fn($method)=>$method->getName(),$reflection->getMethods(ReflectionMethod::IS_PUBLIC));sort($methods);ok($methods===['__construct','documents']);foreach($reflection->getProperties()as$property)ok($property->isPrivate());
$buffered=defined('PDO::MYSQL_ATTR_USE_BUFFERED_QUERY')?constant('PDO::MYSQL_ATTR_USE_BUFFERED_QUERY'):1000;
$empty=new PagesPdoDatabase([[],[]]);$source=new S($empty,'weactnew_');ok($source->documents($now)===[]);ok($empty->attrs[PDO::ATTR_ERRMODE]===PDO::ERRMODE_EXCEPTION&&$empty->attrs[PDO::ATTR_EMULATE_PREPARES]===false&&$empty->attrs[$buffered]===false);ok($empty->commands===[]);foreach($empty->statements as$stmt)ok($stmt->closes===1&&$stmt->executed);
foreach(['','bad;DROP_','../',str_repeat('a',41).'_']as$prefix){$invalid=new PagesPdoDatabase;denied(fn()=>new S($invalid,$prefix),DomainException::class);ok($invalid->prepared===[]&&$invalid->commands===[]);}
foreach(['sqlite','pgsql','MYSQL']as$driver){$invalid=new PagesPdoDatabase;$invalid->driver=$driver;denied(fn()=>new S($invalid,'weactnew_'));ok($invalid->prepared===[]);}
foreach(['getAttribute','setThrow','setFalse']as$fault){$invalid=new PagesPdoDatabase;$invalid->fault=$fault;denied(fn()=>new S($invalid,'weactnew_'));ok($invalid->prepared===[]);}
foreach([PDO::ATTR_EMULATE_PREPARES,$buffered]as$attribute){foreach([false,0]as$value){$configured=new PagesPdoDatabase([[],[]]);$configured->reports[$attribute]=$value;ok((new S($configured,'weactnew_'))->documents($now)===[]);}foreach([true,1,'0','1',0.0,null,[],new stdClass]as$value){$invalid=new PagesPdoDatabase;$invalid->reports[$attribute]=$value;denied(fn()=>new S($invalid,'weactnew_'));ok($invalid->prepared===[]);}}
foreach([PDO::ERRMODE_SILENT,'2',null]as$value){$invalid=new PagesPdoDatabase;$invalid->reports[PDO::ATTR_ERRMODE]=$value;denied(fn()=>new S($invalid,'weactnew_'));ok($invalid->prepared===[]);}
$invalid=new PagesPdoDatabase;$s=new S($invalid,'weactnew_');denied(fn()=>$s->documents('SELECT PRIVATE'),TypeError::class);ok($invalid->prepared===[]);
// Run the actual generated source through typed PDO statements, not a SQL stub.
$one=new PagesPdoDatabase([[$r],[$r]]);$docs=(new S($one,'weactnew_'))->documents($now);
ok(count($docs)===1&&$docs[0]['id']==='page:about'&&$docs[0]['url']==='/?view=about');
ok(array_keys($docs[0])===['id','page','label','title','summary','bodyText','url','publishedAt','modifiedAt','snapshotDigest','digest']);
ok($docs[0]['title']==='한국어 안내'&&$docs[0]['summary']==='소개 & 안내'&&str_contains($docs[0]['bodyText'],'구조 입양'));
ok(!preg_match('/PRIVATE|UUID|native|post_|author|version/',json_encode($docs)));
ok(count($one->prepared)===2&&$one->commands===[]);
foreach($one->statements as$i=>$stmt){
 ok($stmt->executed&&$stmt->closes===1&&$stmt->fetches===2);
 ok($stmt->bound[':limit']===[($i===0?4:1),PDO::PARAM_INT]);
 ok($stmt->bound[':nativeType']===['weact_page',PDO::PARAM_STR]);
 ok($stmt->bound[':nativeStatus']===['publish',PDO::PARAM_STR]&&$stmt->bound[':emptyPassword']===['',PDO::PARAM_STR]);
 ok($stmt->bound[':nativeAsOf']===['2026-10-11 00:00:00',PDO::PARAM_STR]&&$stmt->bound[':duplicateAsOf']===$stmt->bound[':nativeAsOf']);
 foreach(['about','volunteer','donate','stories']as$j=>$slug){ok($stmt->bound[':slug'.$j]===[$slug,PDO::PARAM_STR]);ok($stmt->bound[':exactSlug'.$j]===[$slug,PDO::PARAM_STR]);}
 if($i===1)ok($stmt->bound[':owner0']===[12,PDO::PARAM_INT]);
 preg_match_all('/:([a-zA-Z_][a-zA-Z0-9_]*)/',$one->prepared[$i],$matches);$names=$matches[1];ok(count($names)===count(array_unique($names))&&count($names)===count($stmt->bound));
 ok(str_contains($one->prepared[$i],'weactnew_posts')&&str_contains($one->prepared[$i],'weactnew_postmeta'));
 ok(!preg_match('/\b(?:INSERT|UPDATE|DELETE|ALTER|CREATE|DROP|FOR UPDATE|LOCK)\b/i',$one->prepared[$i]));
}
$four=[];foreach(['about','volunteer','donate','stories']as$i=>$slug)$four[]=pageRow($slug,99-$i);
$many=new PagesPdoDatabase([$four,$four]);$manyDocs=(new S($many,'weactnew_'))->documents($now);
ok(array_column($manyDocs,'page')===['about','volunteer','donate','stories']);ok(count($many->prepared)===2&&count($many->statements[0]->bound)===14&&count($many->statements[1]->bound)===18);
foreach($four as$i=>$row)ok($many->statements[1]->bound[':owner'.$i]===[(int)$row['ID'],PDO::PARAM_INT]);
ok($many->statements[1]->bound[':limit']===[4,PDO::PARAM_INT]&&$many->commands===[]);
$subset=[$four[1],$four[3]];$subsetDb=new PagesPdoDatabase([$subset,$subset]);ok(array_column((new S($subsetDb,'weactnew_'))->documents($now),'page')===['volunteer','stories']);ok($subsetDb->statements[1]->bound[':limit']===[2,PDO::PARAM_INT]);
ok(count($empty->prepared)===1&&$empty->statements[0]->fetches===1);
$import=pageRow('about',12,pageMetadata(['_weact_cms_imported'=>'1','_weact_source_published_at'=>'']));$importDb=new PagesPdoDatabase([[$import],[$import]]);ok((new S($importDb,'weactnew_'))->documents($now)[0]['publishedAt']===null);
$timezone=new PagesPdoDatabase([[]]);(new S($timezone,'weactnew_'))->documents(new DateTimeImmutable('2026-10-11T09:00:00.123456+09:00'));ok($timezone->statements[0]->bound[':nativeAsOf']===['2026-10-11 00:00:00',PDO::PARAM_STR]);
foreach(['prepareThrow','prepareFalse','bindThrow','bindFalse','executeThrow','executeFalse','fetchThrow','fetchSilent','errorThrow','errorFailure','errorNull','closeThrow','closeFalse']as$fault){$broken=new PagesPdoDatabase([[$r],[$r]]);$broken->fault=$fault;denied(fn()=>(new S($broken,'weactnew_'))->documents($now));foreach($broken->statements as$stmt)ok($stmt->closes===1);ok($broken->commands===[]);}
foreach(['bindFalse','executeFalse','fetchThrow','errorFailure','closeFalse']as$fault){$broken=new PagesPdoDatabase([[$r],[$r]]);$broken->faults=['',$fault];denied(fn()=>(new S($broken,'weactnew_'))->documents($now));ok(count($broken->statements)===2);foreach($broken->statements as$stmt)ok($stmt->closes===1);}
foreach([true,1.5,[],new stdClass,"\xff"]as$value){$bad=$r;$bad['post_name']=$value;$broken=new PagesPdoDatabase([[$bad]]);denied(fn()=>(new S($broken,'weactnew_'))->documents($now));ok($broken->statements[0]->closes===1&&count($broken->prepared)===1);}
$broken=new PagesPdoDatabase([array_fill(0,5,$r)]);denied(fn()=>(new S($broken,'weactnew_'))->documents($now));ok($broken->statements[0]->fetches===5&&$broken->statements[0]->closes===1);
$broken=new PagesPdoDatabase([[$r],[$r,$r]]);denied(fn()=>(new S($broken,'weactnew_'))->documents($now));ok($broken->statements[1]->fetches===2&&$broken->statements[1]->closes===1);
foreach(['post_title','metadata_json']as$key){$bad=$r;$bad[$key]=str_repeat('x',8388609);$broken=new PagesPdoDatabase([[$bad]]);denied(fn()=>(new S($broken,'weactnew_'))->documents($now));ok($broken->statements[0]->fetches===1&&$broken->statements[0]->closes===1);}
// JSON escaping, not only raw UTF-8 bytes, participates in the 8 MiB cap.
$bad=$r;$bad['post_title']=str_repeat('동',1400000);$broken=new PagesPdoDatabase([[$bad]]);denied(fn()=>(new S($broken,'weactnew_'))->documents($now));ok($broken->statements[0]->fetches===1&&$broken->statements[0]->closes===1);
$large=$four;foreach($large as&$row)$row['post_title']=str_repeat('동',350000);unset($row);$broken=new PagesPdoDatabase([$large]);denied(fn()=>(new S($broken,'weactnew_'))->documents($now));ok($broken->statements[0]->fetches===4&&$broken->statements[0]->closes===1);
foreach(['not-an-array',[0=>'not-a-string-key']]as$bad){$broken=new PagesPdoDatabase([[$bad]]);denied(fn()=>(new S($broken,'weactnew_'))->documents($now));ok($broken->statements[0]->closes===1);}
foreach(['post_content'=>'changed','post_title'=>'changed','post_status'=>'private','post_password'=>'late','post_name'=>'volunteer','post_author'=>'1','owner_count'=>'2']as$key=>$value){$after=$r;$after[$key]=$value;$broken=new PagesPdoDatabase([[$r],[$after]]);denied(fn()=>(new S($broken,'weactnew_'))->documents($now));ok(count($broken->statements)===2);foreach($broken->statements as$stmt)ok($stmt->closes===1);}
$before=pageRow('about',12,pageMetadata(['private_key'=>'before']));$after=pageRow('about',12,pageMetadata(['private_key'=>'after']));$broken=new PagesPdoDatabase([[$before],[$after]]);denied(fn()=>(new S($broken,'weactnew_'))->documents($now));ok(count($broken->statements)===2);
foreach([[],array_reverse($four)]as$after){$broken=new PagesPdoDatabase([$four,$after]);denied(fn()=>(new S($broken,'weactnew_'))->documents($now));ok(count($broken->statements)===2&&$broken->commands===[]);}
ok(!defined('ABSPATH')&&!class_exists('WP_Post')&&!function_exists('get_post'));echo "Native PDO pages search source assertions passed: $checks\n";
