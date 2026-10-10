<?php
declare(strict_types=1);
namespace Weact {
 function fwrite($handle,string $body){if(($GLOBALS['rebuildFail']??'')==='write')return false;if(isset($GLOBALS['onRebuildWrite']))($GLOBALS['onRebuildWrite'])();return \fwrite($handle,$body);}
 function rename(string $from,string $to):bool{return ($GLOBALS['rebuildFail']??'')==='rename'?false:\rename($from,$to);}
}
namespace {
$file=__DIR__.'/../../wp-content/plugins/weact-core/src/NativeSearchFileRebuildWriter.php';if(!is_file($file))throw new RuntimeException('Native file rebuild writer missing');require_once $file;
ob_start();require __DIR__.'/native-corpus-source-dry-run.php';$fixtureProof=ob_get_clean();if(!preg_match('/^native corpus dry-run assertions passed: [0-9]+\n$/D',$fixtureProof))throw new RuntimeException('Native source fixture failed');$checks=0;
use Weact\NativeSearchFileRebuildWriter as W;
use Weact\NativeSearchFileSnapshotStore as F;
use Weact\NativeSearchIndexSnapshot as S;
function refused(callable $fn):void{++$GLOBALS['checks'];try{$fn();}catch(Throwable $error){ok($error instanceof RuntimeException&&$error->getMessage()==='Search file rebuild unavailable'&&$error->getPrevious()===null);return;}throw new RuntimeException('Missing rebuild refusal');}
function digest(array $value):string{return hash('sha256',json_encode($value,JSON_UNESCAPED_UNICODE|JSON_UNESCAPED_SLASHES|JSON_THROW_ON_ERROR));}
function doc(int $n=1,string $body='현재 공개 본문',?string $page=null):array {
 if($page!==null)$d=['id'=>'page:'.$page,'page'=>$page,'label'=>'위액트 안내','title'=>'위액트 소개','summary'=>"활동\n안내",'bodyText'=>$body,'url'=>'/?view='.$page,'publishedAt'=>null,'modifiedAt'=>'2026-10-10T01:00:00Z','snapshotDigest'=>str_repeat('a',64)];
 else{$uuid='abcdef12-1234-4234-8234-'.str_pad((string)$n,12,'0',STR_PAD_LEFT);$d=['id'=>'content:'.$uuid,'publicId'=>$uuid,'projectionVersion'=>3,'kind'=>'story','category'=>'rescue','label'=>'구조 소식','title'=>'구조 소식','summary'=>'원문 안내','bodyText'=>$body,'url'=>'/?content='.$uuid,'publishedAt'=>null,'modifiedAt'=>'2026-10-10T01:00:00.123456Z','sourceIdentity'=>['board'=>16,'idx'=>70],'snapshotDigest'=>str_repeat('b',64)];}$d['digest']=digest($d);return$d;
}
function analyzer(?callable $during=null,?int &$calls=null):Closure{$calls=0;return static function()use($during,&$calls){return new Weact\Nori('https://search.example',static function()use($during,&$calls){++$calls;if($during!==null)$during();return ['tokens'=>[['token'=>'구조'],['token'=>'동물']]];});};}
function record(array $d):array{return Weact\NativeSearchIndexRecord::fromPlan((new Weact\NativeSearchTokenPlan(analyzer()()))->prepare($d));}
function writer(F $store,array $documents=[],array $pages=[],?array &$calls=null,?callable $factory=null):W {
 $calls=[];return new W($store,static function($after,$limit,$clock)use($documents,&$calls){$calls[]=['batch',$after,$limit,$clock];$slice=array_slice($documents,$after,$limit);return ['documents'=>$slice,'nextCursor'=>count($slice)===$limit?$after+$limit:null];},static function($ids,$clock)use($documents,&$calls){$calls[]=['current',$ids,$clock];$map=[];foreach($documents as$d)$map[$d['publicId']]=$d;$out=[];foreach($ids as$id)if(isset($map[$id]))$out[]=$map[$id];return$out;},static function($clock)use($pages,&$calls){$calls[]=['pages',$clock];return$pages;},$factory??analyzer());
}
function clean(string $path):void{if(is_link($path)||is_file($path)){unlink($path);return;}if(is_dir($path)){foreach(scandir($path)as$n)if($n!=='.'&&$n!=='..')clean($path.'/'.$n);rmdir($path);}}
$dir='/tmp/weact-file-rebuild-'.bin2hex(random_bytes(12));mkdir($dir,0700);chmod($dir,0700);$path=$dir.'/native-search-snapshot.json';$clock=new DateTimeImmutable('2026-10-11T00:00:00Z');
try{
 $initial=$dir.'/initial-failure';mkdir($initial,0700);$initialStore=new F($initial);$failedInitial=new W($initialStore,static function(){throw new RuntimeException('PRIVATE SQL');},fn()=>[],fn()=>[],analyzer());refused(fn()=>$failedInitial->rebuild(null,$clock));ok(count(scandir($initial))===2);clean($initial);
 $store=new F($dir);$empty=(new S)->snapshot();$calls=[];ok(writer($store,[],[],$calls)->rebuild(null,$clock)===$empty&&$store->load()===$empty);ok(count($calls)===3);
 $a=doc();$b=doc(2);$pages=[doc(1,"현재 안내\n본문",'about'),doc(1,'후원 안내','donate')];$calls=[];$counter=0;$w=writer($store,[$a,$b],$pages,$calls,analyzer(null,$counter));$next=$w->rebuild($empty['generation'],$clock);ok($next['records']===[record($a),record($b),record($pages[0]),record($pages[1])]&&$store->load()===$next&&$counter===12);
 foreach($calls as$call){if($call[0]==='batch')ok($call[2]===20);ok(end($call)->format('Y-m-d H:i:s.uP')===$clock->format('Y-m-d H:i:s.uP'));}
 $raw=file_get_contents($path);$calls=[];refused(fn()=>writer($store,[$a],[],$calls)->rebuild(null,$clock));ok(file_get_contents($path)===$raw);
 foreach(['',str_repeat('f',64),str_repeat('A',64),str_repeat('a',63)]as$expected){$calls=[];$counter=0;refused(function()use($store,$a,$expected,$clock,&$calls,&$counter){return writer($store,[$a],[],$calls,analyzer(null,$counter))->rebuild($expected,$clock);});ok($calls===[]&&$counter===0&&file_get_contents($path)===$raw);}
 // Full rebuild removes prior records not present in the completed current corpus.
 $calls=[];$same=writer($store,[$a],[],$calls)->rebuild($next['generation'],$clock);ok($same['records']===[record($a)]&&$store->load()===$same);$baseline=$same;$raw=file_get_contents($path);
 foreach(['batch','current','pages','analyzer','badFactory','badPages','badCursor','duplicate','invalidDoc','withdrawFinal','changedFinal','pageFinal','pageAppearedFinal']as$case){
  $reads=0;$pageReads=0;$batch=static function($after)use($a,$case){if($case==='batch')throw new RuntimeException('PRIVATE SQL');if($case==='badCursor')return ['documents'=>[$a],'nextCursor'=>0];$d=$a;if($case==='invalidDoc')$d['privateExtra']='PRIVATE';return ['documents'=>$case==='duplicate'?[$d,$d]:[$d],'nextCursor'=>null];};
  $current=static function()use(&$reads,$a,$case){++$reads;if($case==='current')throw new RuntimeException('PRIVATE SQL');if($reads===2&&$case==='withdrawFinal')return[];if($reads===2&&$case==='changedFinal')return[doc(1,'later current')];return[$a];};
  $page=static function()use(&$pageReads,$pages,$case){++$pageReads;if($case==='pages')throw new RuntimeException('PRIVATE SQL');if($case==='badPages')return null;if($case==='pageFinal'&&$pageReads===3)return[];if($case==='pageAppearedFinal'&&$pageReads===1)return[];return$pages;};
  $factory=$case==='badFactory'?fn()=>null:($case==='analyzer'?analyzer(static function(){throw new RuntimeException('PRIVATE ANALYZER');}):analyzer());$w=new W($store,$batch,$current,$page,$factory);refused(fn()=>$w->rebuild($baseline['generation'],$clock));ok(file_get_contents($path)===$raw&&$store->load()===$baseline);
 }
 // An incomplete stream, malformed callback/page shape or moving cursor fails.
 foreach([null,false,[],['documents'=>[],'nextCursor'=>null,'extra'=>true],['documents'=>[],'nextCursor'=>'1'],['documents'=>[],'nextCursor'=>9007199254740992]]as$value){$w=new W($store,fn()=>$value,fn()=>[],fn()=>[],analyzer());refused(fn()=>$w->rebuild($baseline['generation'],$clock));ok(file_get_contents($path)===$raw);}
 $batchCalls=0;$w=new W($store,static function($after)use(&$batchCalls){++$batchCalls;return['documents'=>[],'nextCursor'=>$after+1];},fn()=>[],fn()=>[],analyzer());refused(fn()=>$w->rebuild($baseline['generation'],$clock));ok($batchCalls===100&&file_get_contents($path)===$raw);
 // A competing actual store commit wins; the loser does not compensate it.
 $winner=(new S)->replace([record($b)]);$other=new F($dir);$once=false;$during=static function()use($other,$winner,$baseline,&$once){if(!$once){$once=true;$other->save($winner,$baseline['generation']);}};
 $w=writer($store,[$a],[],$calls,analyzer($during));refused(fn()=>$w->rebuild($baseline['generation'],$clock));ok($store->load()===$winner);
 $retry=$w->rebuild($winner['generation'],$clock);ok($retry['records']===[record($a)]);$baseline=$retry;$raw=file_get_contents($path);
 foreach(['write','rename']as$fault){$GLOBALS['rebuildFail']=$fault;refused(fn()=>writer($store,[$b])->rebuild($baseline['generation'],$clock));unset($GLOBALS['rebuildFail']);ok(file_get_contents($path)===$raw&&count(scandir($dir))===4);}
 // Cancellation before source/after analysis preserves the complete disk value.
 $calls=[];refused(function()use($store,$b,$baseline,$clock,&$calls){return writer($store,[$b],[],$calls)->rebuild($baseline['generation'],$clock,fn()=>true);});ok($calls===[]&&file_get_contents($path)===$raw);
 $stop=false;$w=writer($store,[$b],[],$calls,analyzer(static function()use(&$stop){$stop=true;}));refused(function()use($w,$baseline,$clock,&$stop){return$w->rebuild($baseline['generation'],$clock,static function()use(&$stop){return$stop;});});ok(file_get_contents($path)===$raw);
 foreach([fn()=>1,static function(){throw new RuntimeException('PRIVATE CANCEL');}]as$cancel){refused(fn()=>writer($store)->rebuild($baseline['generation'],$clock,$cancel));ok(file_get_contents($path)===$raw);}
 // Late cancellation inside terminal store write cannot falsely roll back commit.
 $stop=false;$GLOBALS['onRebuildWrite']=static function()use(&$stop){$stop=true;};$w=writer($store,[$b]);$committed=$w->rebuild($baseline['generation'],$clock,static function()use(&$stop){return$stop;});unset($GLOBALS['onRebuildWrite']);ok($stop&&$store->load()===$committed&&$committed['records']===[record($b)]);
 // 1000 documents fit; 1001 cannot silently truncate or replace a prior file.
 $docs=[];for($n=1;$n<=1000;$n++)$docs[]=doc($n);$calls=[];$full=writer($store,$docs,[],$calls)->rebuild($committed['generation'],$clock);ok($full['recordCount']===1000&&$store->load()===$full);$raw=file_get_contents($path);$docs[]=doc(1001);refused(fn()=>writer($store,$docs)->rebuild($full['generation'],$clock));ok(file_get_contents($path)===$raw);
 // Actual memory/store record budget: an over-16MiB rebuild cannot replace it.
 $large=[];for($n=1;$n<=70;$n++)$large[]=doc($n,str_repeat('x',260000));refused(fn()=>writer($store,$large)->rebuild($full['generation'],$clock));ok(file_get_contents($path)===$raw);unset($large);
 // Actual native SELECT source/token/record/file composition, no WP runtime.
 $rawContent=row();$rawPages=[pageRow()];$readCalls=[];$reader=static function($sql,$params)use($rawContent,$rawPages,&$readCalls){$readCalls[]=[$sql,$params];return str_contains($sql,'weact_contents')?[$rawContent]:$rawPages;};
 $contents=new Weact\NativeContentsSearchSource('weactnew_',$reader);$pageSource=new Weact\NativePagesSearchSource('weactnew_',$reader);$w=new W($store,[$contents,'batch'],[$contents,'current'],[$pageSource,'documents'],analyzer());$native=$w->rebuild($full['generation'],$clock);ok($native['recordCount']===2&&$store->load()===$native&&count($readCalls)===12);
 foreach($readCalls as[$sql,$params])ok(str_starts_with($sql,'SELECT ')&&!preg_match('/\b(?:INSERT|UPDATE|DELETE|CREATE|DROP|ALTER|FOR UPDATE|LOCK)\b/i',$sql));
 $raw=file_get_contents($path);file_put_contents($path,'{}');$calls=[];refused(function()use($store,$a,$native,$clock,&$calls){return writer($store,[$a],[],$calls)->rebuild($native['generation'],$clock);});ok($calls===[]&&file_get_contents($path)==='{}');refused(fn()=>writer($store,[$a])->rebuild(null,$clock));ok(file_get_contents($path)==='{}');file_put_contents($path,$raw);
 unlink($path);$calls=[];refused(function()use($store,$a,$native,$clock,&$calls){return writer($store,[$a],[],$calls)->rebuild($native['generation'],$clock);});ok($calls===[]&&!file_exists($path));
 $guard=new ReflectionMethod(W::class,'guard');refused(fn()=>$guard->invoke(null,null,0));ok(ini_get('memory_limit')==='128M'&&!defined('ABSPATH')&&!function_exists('get_post'));
}finally{unset($GLOBALS['rebuildFail'],$GLOBALS['onRebuildWrite']);clean($dir);}
ok(!file_exists($dir));echo "Native file rebuild writer assertions passed: $checks\n";
}
