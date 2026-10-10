<?php
declare(strict_types=1);
namespace Weact {
    // Failure injection stays in this offline harness, not the product API.
    function fwrite($handle,string $value) {if(($GLOBALS['fsFail']??'')==='write')return false;if(($GLOBALS['fsFail']??'')==='short')return \fwrite($handle,substr($value,0,7));return \fwrite($handle,$value);}
    function chmod(string $path,int $mode): bool {return ($GLOBALS['fsFail']??'')==='permissions'&&str_ends_with($path,'.tmp')?false:\chmod($path,$mode);}
    function fflush($handle): bool {return ($GLOBALS['fsFail']??'')==='flush'?false:\fflush($handle);}
    function fsync($handle): bool {return ($GLOBALS['fsFail']??'')==='sync'?false:\fsync($handle);}
    function rename(string $from,string $to): bool {return ($GLOBALS['fsFail']??'')==='rename'?false:\rename($from,$to);}
}
namespace {
$file=__DIR__.'/../../wp-content/plugins/weact-core/src/NativeSearchFileSnapshotStore.php';
if(!is_file($file))throw new RuntimeException('Native file snapshot store missing');require_once $file;
use Weact\NativeSearchFileSnapshotStore as F;
use Weact\NativeSearchIndexSnapshot as S;
$checks=0;
function ok(bool $value): void {++$GLOBALS['checks'];if(!$value)throw new RuntimeException('Private file snapshot contract failed');}
function denied(callable $call): void {++$GLOBALS['checks'];try{$call();}catch(Throwable $error){ok($error instanceof RuntimeException&&$error->getMessage()==='Search file snapshot unavailable'&&$error->getPrevious()===null);return;}throw new RuntimeException('Missing file snapshot refusal');}
function encoded(array $value): string {return json_encode($value,JSON_UNESCAPED_UNICODE|JSON_UNESCAPED_SLASHES|JSON_THROW_ON_ERROR);}
function sha(array $value): string {return hash('sha256',encoded($value));}
function record(int $number=1,string $body='현재 공개 구조 본문'): array {
    $uuid='abcdef12-1234-4234-8234-'.str_pad((string)$number,12,'0',STR_PAD_LEFT);
    $doc=['id'=>'content:'.$uuid,'publicId'=>$uuid,'projectionVersion'=>3,'kind'=>'story','category'=>'rescue','label'=>'구조 소식','title'=>'구조 소식','summary'=>'원문 안내','bodyText'=>$body,'url'=>'/?content='.$uuid,'publishedAt'=>null,'modifiedAt'=>'2026-10-11T01:00:00Z','sourceIdentity'=>['board'=>16,'idx'=>70],'snapshotDigest'=>str_repeat('a',64)];$doc['digest']=sha($doc);
    $plan=['document'=>$doc,'sourceDigest'=>$doc['digest'],'snapshotDigest'=>$doc['snapshotDigest'],'titleTokens'=>'구조 소식','summaryTokens'=>'원문 안내','bodyTokens'=>'현재 구조'];$plan['planDigest']=sha($plan);return Weact\NativeSearchIndexRecord::fromPlan($plan);
}
function privateFile(string $path,string $body): void {file_put_contents($path,$body);chmod($path,0600);clearstatcache(true,$path);}
function clean(string $path): void {if(is_link($path)||is_file($path)){unlink($path);return;}if(is_dir($path)){foreach(scandir($path)as$name)if($name!=='.'&&$name!=='..')clean($path.'/'.$name);rmdir($path);}}
$dir='/tmp/weact-file-snapshot-'.bin2hex(random_bytes(12));mkdir($dir,0700);chmod($dir,0700);
$path=$dir.'/native-search-snapshot.json';$lock=$dir.'/.native-search-snapshot.lock';
try{
    $s=new S;$empty=$s->snapshot();$a=$s->replace([record()]);$b=$s->replace([record(1,'원문 변경'),record(2)]);
    $store=new F($dir);denied(fn()=>$store->load());ok(!file_exists($path));
    ok($store->save($empty,null)===$empty&&$store->load()===$empty);ok((fileperms($path)&0777)===0600&&(fileperms($lock)&0777)===0600);
    ok($store->save($a,$empty['generation'])===$a&&$store->load()===$a);
    $raw=file_get_contents($path);ok($raw===encoded($a));
    denied(fn()=>$store->save($b,null));denied(fn()=>$store->save($b,$empty['generation']));ok(file_get_contents($path)===$raw&&$store->load()===$a);
    ok($store->save($a,$a['generation'])===$a&&file_get_contents($path)===$raw);
    $copy=$store->load();$copy['records'][0]['document']['title']='caller';ok($store->load()===$a);
    $input=$b;$external=$input['records'][0]['document']['title'];$input['records'][0]['document']['title']=&$external;
    ok($store->save($input,$a['generation'])===$b);$external='later caller';ok($store->load()===$b);
    $raw=encoded($b);
    foreach([null,'','bad',str_repeat('A',64),str_repeat('f',63),12]as$expected){if($expected===null){denied(fn()=>$store->save($a,$expected));}elseif(is_string($expected)){denied(fn()=>$store->save($a,$expected));}else continue;ok(file_get_contents($path)===$raw);}
    foreach(['generation','recordCount','totalBytes','records']as$key){$bad=$b;unset($bad[$key]);denied(fn()=>$store->save($bad,$b['generation']));ok(file_get_contents($path)===$raw);}
    foreach(['generation'=>str_repeat('b',64),'recordCount'=>99,'totalBytes'=>0,'unknown'=>'PRIVATE']as$key=>$value){$bad=$b;$bad[$key]=$value;denied(fn()=>$store->save($bad,$b['generation']));ok(file_get_contents($path)===$raw);}
    $bad=$b;$bad['records'][0]['document']['bodyText']='forged';denied(fn()=>$store->save($bad,$b['generation']));ok(file_get_contents($path)===$raw);
    $bad=$b;$bad['records'][]=$bad['records'][0];denied(fn()=>$store->save($bad,$b['generation']));ok(file_get_contents($path)===$raw);
    foreach(['write','flush','sync','rename','permissions']as$failure){$GLOBALS['fsFail']=$failure;denied(fn()=>$store->save($a,$b['generation']));unset($GLOBALS['fsFail']);ok(file_get_contents($path)===$raw&&$store->load()===$b);ok(count(scandir($dir))===4);}
    $GLOBALS['fsFail']='short';ok($store->save($a,$b['generation'])===$a);unset($GLOBALS['fsFail']);$raw=encoded($a);
    // Lock conflicts never block forever or overwrite a cooperating writer.
    $held=fopen($lock,'r+b');ok(flock($held,LOCK_EX|LOCK_NB));denied(fn()=>$store->load());denied(fn()=>$store->save($b,$a['generation']));ok(file_get_contents($path)===$raw);flock($held,LOCK_UN);fclose($held);
    $second=new F($dir);ok($second->load()===$a);ok($second->save($b,$a['generation'])===$b);denied(fn()=>$store->save($empty,$a['generation']));ok($store->load()===$b);
    // Missing is never interpreted as empty, including an expected-old save.
    unlink($path);denied(fn()=>$store->load());denied(fn()=>$store->save($a,$b['generation']));ok(!file_exists($path));privateFile($path,encoded($b));
    foreach(['',substr(encoded($b),0,-1),'null','[]','{}',"\xff",encoded($b).'\n',str_replace('"recordCount":2','"recordCount":2.0',encoded($b)),str_replace('"recordCount":2','"recordCount":2,"recordCount":2',encoded($b)),str_replace('"title":"구조 소식"','"title":"구조 소식","ti\\u0074le":"구조 소식"',encoded($b))]as$invalid){privateFile($path,$invalid);denied(fn()=>$store->load());denied(fn()=>$store->save($a,null));ok(file_get_contents($path)===$invalid);}
    privateFile($path,str_repeat(' ',16777216+16384+1));denied(fn()=>$store->load());privateFile($path,encoded($b));
    chmod($path,0644);denied(fn()=>$store->load());denied(fn()=>$store->save($a,$b['generation']));chmod($path,0600);
    $hard=$dir.'/hard';link($path,$hard);denied(fn()=>$store->load());unlink($hard);
    rename($path,$dir.'/original');symlink($dir.'/original',$path);denied(fn()=>$store->load());denied(fn()=>$store->save($a,$b['generation']));ok(file_get_contents($dir.'/original')===encoded($b));unlink($path);rename($dir.'/original',$path);
    unlink($path);mkdir($path,0700);denied(fn()=>$store->load());denied(fn()=>$store->save($a,null));rmdir($path);privateFile($path,encoded($b));
    unlink($lock);symlink($path,$lock);denied(fn()=>$store->load());denied(fn()=>$store->save($a,$b['generation']));unlink($lock);
    privateFile($lock,'');chmod($lock,0666);denied(fn()=>$store->load());chmod($lock,0600);
    if(posix_geteuid()===0){chown($path,1);denied(fn()=>$store->load());denied(fn()=>$store->save($a,$b['generation']));chown($path,0);chown($lock,1);denied(fn()=>$store->load());chown($lock,0);chown($dir,1);denied(fn()=>new F($dir));chown($dir,0);}
    unlink($path);ok(posix_mkfifo($path,0600));denied(fn()=>$store->load());denied(fn()=>$store->save($a,null));unlink($path);privateFile($path,encoded($b));
    chmod($dir,0755);denied(fn()=>new F($dir));denied(fn()=>$store->load());chmod($dir,0700);
    denied(fn()=>new F($dir.'/missing'));denied(fn()=>new F($dir.'/..'));denied(fn()=>new F('relative'));
    $alias=$dir.'-alias';symlink($dir,$alias);denied(fn()=>new F($alias));denied(fn()=>new F($alias.'/child'));unlink($alias);
    // The record-byte cap and the file-byte cap differ only by framing: a valid
    // 1000-record near-limit snapshot must fit without increasing the PHP heap.
    $baseBytes=strlen(encoded(record(1,'x')))-1;$body=str_repeat('x',intdiv(16777216,1000)-$baseBytes);$records=[];
    for($n=1;$n<=1000;$n++)$records[]=record($n,$body);
    $largest=(new S)->replace($records);unset($records);ok($largest['recordCount']===1000&&$largest['totalBytes']<=16777216);
    ok(strlen(encoded($largest))>16777216&&strlen(encoded($largest))<=16777216+16384);
    ok($store->save($largest,$b['generation'])===$largest);ok($store->load()===$largest);
    ok($store->save($empty,$largest['generation'])===$empty&&$store->load()===$empty);ok(ini_get('memory_limit')==='128M');unset($largest);
    // Fixed pages keep their own IDs, no fake UUID/version or date fallback.
    $page=['id'=>'page:about','page'=>'about','label'=>'위액트 안내','title'=>'위액트 소개','summary'=>"활동\n안내",'bodyText'=>"공개\n본문\t표",'url'=>'/?view=about','publishedAt'=>null,'modifiedAt'=>'2026-10-11T01:00:00Z','snapshotDigest'=>str_repeat('b',64)];$page['digest']=sha($page);
    $plan=['document'=>$page,'sourceDigest'=>$page['digest'],'snapshotDigest'=>$page['snapshotDigest'],'titleTokens'=>'위액트 소개','summaryTokens'=>'활동 안내','bodyTokens'=>'공개 본문'];$plan['planDigest']=sha($plan);
    $pageSnapshot=(new S)->replace([Weact\NativeSearchIndexRecord::fromPlan($plan)]);ok($store->save($pageSnapshot,$empty['generation'])===$pageSnapshot&&$store->load()===$pageSnapshot);
    // Constructor path is trusted; neither operation exposes a file-path API.
    $methods=array_map(static fn($m)=>$m->getName(),(new ReflectionClass(F::class))->getMethods(ReflectionMethod::IS_PUBLIC));sort($methods);ok($methods===['__construct','load','save']);
    ok(!defined('ABSPATH')&&!function_exists('get_post')&&!function_exists('wp_remote_post'));
}finally{unset($GLOBALS['fsFail']);clean($dir);}
ok(!file_exists($dir));echo "Native search file snapshot assertions passed: $checks\n";
}
