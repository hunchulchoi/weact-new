<?php
declare(strict_types=1);
namespace Weact {
    // Failure/cancellation injection is confined to isolated test file I/O.
    function fwrite($handle,string $value) {
        if(($GLOBALS['writerFileFault']??'')==='write')return false;
        if(($GLOBALS['writerFileFault']??'')==='cancel-during-write')$GLOBALS['writerLateCancel']=true;
        return \fwrite($handle,$value);
    }
    function rename(string $from,string $to):bool {
        return ($GLOBALS['writerFileFault']??'')==='rename'?false:\rename($from,$to);
    }
}
namespace {
$file=__DIR__.'/../../wp-content/plugins/weact-core/src/NativeSearchFileIncrementalWriter.php';
if(!is_file($file))throw new RuntimeException('Persistent incremental writer missing');require_once$file;
use Weact\NativeSearchFileIncrementalWriter as Writer;
use Weact\NativeSearchFileSnapshotStore as Store;
use Weact\NativeSearchIndexSnapshot as Snapshot;
use Weact\NativeSearchIndexRecord as Record;
use Weact\Nori;
$checks=0;
function ok(bool$v):void{++$GLOBALS['checks'];if(!$v)throw new RuntimeException('File incremental contract failed');}
function rejected(callable$call):void{++$GLOBALS['checks'];try{$call();}catch(Throwable$e){ok($e instanceof RuntimeException&&$e->getMessage()==='Search file incremental update unavailable'&&$e->getPrevious()===null);return;}throw new RuntimeException('Missing file incremental refusal');}
function jsonValue(array$v):string{return json_encode($v,JSON_UNESCAPED_UNICODE|JSON_UNESCAPED_SLASHES|JSON_THROW_ON_ERROR);}
function sha(array$v):string{return hash('sha256',jsonValue($v));}
function doc(int$id=1,?string$page=null):array{
 if($page!==null)$d=['id'=>'page:'.$page,'page'=>$page,'label'=>'위액트 안내','title'=>'원문 안내 '.$id,'summary'=>'원문 요약','bodyText'=>"원문\n안내 본문",'url'=>'/?view='.$page,'publishedAt'=>null,'modifiedAt'=>'2026-10-11T00:00:00Z','snapshotDigest'=>str_repeat('b',64)];
 else{$uuid='abcdef12-1234-4234-8234-'.str_pad((string)$id,12,'0',STR_PAD_LEFT);$d=['id'=>'content:'.$uuid,'publicId'=>$uuid,'projectionVersion'=>3,'kind'=>'story','category'=>'rescue','label'=>'구조 소식','title'=>'원문 구조 '.$id,'summary'=>'원문 요약','bodyText'=>'원문 구조 본문','url'=>'/?content='.$uuid,'publishedAt'=>null,'modifiedAt'=>'2026-10-11T00:00:00Z','sourceIdentity'=>['board'=>16,'idx'=>$id],'snapshotDigest'=>str_repeat('a',64)];}
 $d['digest']=sha($d);return$d;
}
function changed(array$d,string$title='변경 구조'):array{$d['title']=$title;unset($d['digest']);$d['digest']=sha($d);return$d;}
function record(array$d):array{$p=['document'=>$d,'sourceDigest'=>$d['digest'],'snapshotDigest'=>$d['snapshotDigest'],'titleTokens'=>'원문 구조','summaryTokens'=>'원문 요약','bodyTokens'=>'원문 구조 본문'];$p['planDigest']=sha($p);return Record::fromPlan($p);}
function configure(Store$store,array&$documents,array&$events,?callable$contents=null,?callable$pages=null,?callable$factory=null):Writer{
 $read=static function($ids,$clock)use(&$documents,&$events,$contents){$events[]='contents';if($contents)return$contents($ids,$clock);$out=[];foreach($ids as$id)if(isset($documents['content:'.$id]))$out[]=$documents['content:'.$id];return$out;};
 $readPages=static function($clock)use(&$documents,&$events,$pages){$events[]='pages';if($pages)return$pages($clock);$out=[];foreach(['about','volunteer','donate','stories']as$p)if(isset($documents['page:'.$p]))$out[]=$documents['page:'.$p];return$out;};
 $make=static function()use(&$events,$factory){ok(func_num_args()===0);$events[]='factory';if($factory)return$factory();return new Nori('https://search.example',static function($body)use(&$events){$events[]='analyzer';return['tokens'=>array_map(fn($t)=>['token'=>$t],explode(' ',$body['text']))];});};return new Writer($store,$read,$readPages,$make);
}
function fixture(array$snapshot):array{$dir='/tmp/weact-incremental-'.bin2hex(random_bytes(12));mkdir($dir,0700);chmod($dir,0700);$file=$dir.'/native-search-snapshot.json';file_put_contents($file,jsonValue($snapshot));chmod($file,0600);$lock=$dir.'/.native-search-snapshot.lock';file_put_contents($lock,'');chmod($lock,0600);return[$dir,$file,new Store($dir)];}
function clean(string$dir):void{foreach(scandir($dir)as$n)if($n!=='.'&&$n!=='..')unlink($dir.'/'.$n);rmdir($dir);}
function fileSame(string$file,string$before):void{ok(file_get_contents($file)===$before);}
$clock=new DateTimeImmutable('2026-10-11T02:00:00Z');$a=doc();$b=doc(2);$baseline=(new Snapshot())->replace([record($a),record($b)]);[$dir,$file,$store]=fixture($baseline);
try{
 $documents=[$a['id']=>$a,$b['id']=>$b];$events=[];$writer=configure($store,$documents,$events);$before=file_get_contents($file);
 // Exact duplicate notifications still fresh-read twice; unchanged records
 // need no analyzer and preserve exact canonical persisted bytes.
 $result=$writer->update([$a['id']],$clock);ok($result===$baseline&&$events===['contents','contents']);fileSame($file,$before);
 $events=[];$result=$writer->update([],$clock);ok($result===$baseline&&$events===[]);fileSame($file,$before);
 $documents[$a['id']]=changed($a);$events=[];$result=$writer->update([$a['id']],$clock);ok($result['generation']!==$baseline['generation']&&$store->load()===$result);ok($result['recordCount']===2&&$result['records'][0]['document']===$documents[$a['id']]&&$result['records'][1]===record($b));ok($events[0]==='contents'&&end($events)==='contents'&&count(array_filter($events,fn($e)=>$e==='factory'))===1);ok($result['records'][0]['titleTokens']==='변경 구조');
 // Missing/withdrawn current owners remove only notified IDs; restore IDs is
 // another source reread, never an old event body carried by the notification.
 unset($documents[$a['id']]);$removed=$writer->update([$a['id']],$clock);ok($removed['recordCount']===1&&$removed['records'][0]['id']===$b['id']);$documents[$a['id']]=changed($a,'최신 재등장');$restored=$writer->update([$a['id']],$clock);ok($restored['recordCount']===2&&$restored['records'][0]['document']===$documents[$a['id']]);
 // Fixed-page notifications validate all returned pages but update only IDs
 // explicitly notified. They retain distinct page identities/null dates.
 $about=doc(10,'about');$volunteer=doc(11,'volunteer');$documents[$about['id']]=$about;$documents[$volunteer['id']]=$volunteer;$result=$writer->update([$about['id']],$clock);ok($result['recordCount']===3&&end($result['records'])['id']==='page:about');ok(end($result['records'])['document']['publishedAt']===null);
 // Invalid notifications refuse before any collaborator; missing private file
 // never initializes a fake generation or overwrites existing corrupt bytes.
 $stable=file_get_contents($file);foreach([['bad'],['page:home'],[$a['id'],$a['id']],[1],array_fill(0,101,$a['id']),['content:'.strtoupper($a['publicId'])],['/private/snapshot.json']]as$ids){$events=[];$badWriter=configure($store,$documents,$events);rejected(fn()=>$badWriter->update($ids,$clock));ok($events===[]);fileSame($file,$stable);}
 // Factory or analyzer failure after first source read preserves prior file.
 $documents[$a['id']]=changed($a,'새 실패용 구조');
 foreach([fn()=>throw new RuntimeException('PRIVATE origin'),fn()=>null,fn()=>new Nori('https://search.example',fn()=>['error'=>'PRIVATE','tokens'=>[]])]as$factory){$events=[];$badWriter=configure($store,$documents,$events,null,null,$factory);rejected(fn()=>$badWriter->update([$a['id']],$clock));fileSame($file,$stable);}
 foreach([fn()=>throw new RuntimeException('PRIVATE SQL'),fn()=>null,fn()=>[array_replace($documents[$a['id']],['title'=>'tampered'])],fn()=>[$documents[$b['id']]]]as$read){$events=[];$badWriter=configure($store,$documents,$events,$read);rejected(fn()=>$badWriter->update([$a['id']],$clock));fileSame($file,$stable);}
 $reads=0;$events=[];$badWriter=configure($store,$documents,$events,static function()use(&$reads,$documents,$a){return[++$reads===1?$documents[$a['id']]:changed($a,'후반 원문 변경')];});rejected(fn()=>$badWriter->update([$a['id']],$clock));ok($reads===2);fileSame($file,$stable);
 $reads=0;$events=[];$badWriter=configure($store,$documents,$events,static function()use(&$reads,$documents,$a){return++$reads===1?[]:[$documents[$a['id']]];});rejected(fn()=>$badWriter->update([$a['id']],$clock));fileSame($file,$stable);
 // Cancellation before load/between reads/during analyzer/before terminal save
 // is cooperative; it never compensates a committed snapshot.
 $events=[];$badWriter=configure($store,$documents,$events);rejected(fn()=>$badWriter->update([$a['id']],$clock,fn()=>true));ok($events===[]);fileSame($file,$stable);
 foreach([fn()=>null,fn()=>throw new RuntimeException('PRIVATE cancellation')]as$cancel){rejected(fn()=>$badWriter->update([$a['id']],$clock,$cancel));fileSame($file,$stable);}
 $cancelled=false;$events=[];$badWriter=configure($store,$documents,$events,static function($ids)use(&$cancelled,$documents,$a){$cancelled=true;return[$documents[$a['id']]];});$cancel=static function()use(&$cancelled){return$cancelled;};rejected(fn()=>$badWriter->update([$a['id']],$clock,$cancel));fileSame($file,$stable);
 $cancelled=false;$events=[];$badWriter=configure($store,$documents,$events,null,null,static function()use(&$cancelled){return new Nori('https://search.example',static function($body)use(&$cancelled){$cancelled=true;return['tokens'=>[['token'=>'구조']]];});});$cancel=static function()use(&$cancelled){return$cancelled;};rejected(fn()=>$badWriter->update([$a['id']],$clock,$cancel));fileSame($file,$stable);
 // A cancellation flag raised on the final current read blocks disk commit.
 $cancelled=false;$reads=0;$events=[];$badWriter=configure($store,$documents,$events,static function()use(&$cancelled,&$reads,$documents,$a){if(++$reads===2)$cancelled=true;return[$documents[$a['id']]];});$cancel=static function()use(&$cancelled){return$cancelled;};rejected(fn()=>$badWriter->update([$a['id']],$clock,$cancel));ok($reads===2);fileSame($file,$stable);
 // Drift of an unnotified fixed page invalidates the whole page source proof.
 $pageReads=0;$events=[];$badWriter=configure($store,$documents,$events,null,static function()use(&$pageReads,$about,$volunteer){return[$about,++$pageReads===1?$volunteer:changed($volunteer,'원문 후반 변경')];});rejected(fn()=>$badWriter->update([$about['id']],$clock));ok($pageReads===2);fileSame($file,$stable);
 // Actual file-store write/rename failures preserve baseline bytes and discard
 // only their own temporary output; a later retry can still commit normally.
 foreach(['write','rename']as$fault){$GLOBALS['writerFileFault']=$fault;$events=[];$badWriter=configure($store,$documents,$events);rejected(fn()=>$badWriter->update([$a['id']],$clock));fileSame($file,$stable);$names=scandir($dir);ok(count(array_filter($names,fn($n)=>str_ends_with($n,'.tmp')))===0);}$GLOBALS['writerFileFault']='';
 $guard=new ReflectionMethod(Writer::class,'guard');rejected(fn()=>$guard->invoke(null,null,hrtime(true)-1));ok((new ReflectionClass(Writer::class))->getConstant('BUDGET_NANOSECONDS')===300000000000);
 // Real competing store instances: winner update commits a new generation
 // during the loser source read; failed SHA CAS preserves exact winner bytes.
 $store2=new Store($dir);$winnerEvents=[];$winner=configure($store2,$documents,$winnerEvents);$documents[$b['id']]=changed($b,'병렬 승자 구조');$winnerSnapshot=null;$winnerBytes=null;$once=false;$events=[];
 $loser=configure($store,$documents,$events,static function($ids)use(&$once,$winner,$b,$clock,&$winnerSnapshot,&$winnerBytes,$file,$documents,$a){if(!$once){$once=true;$winnerSnapshot=$winner->update([$b['id']],$clock);$winnerBytes=file_get_contents($file);}return[$documents[$a['id']]];});rejected(fn()=>$loser->update([$a['id']],$clock));ok($winnerSnapshot!==null&&$store->load()===$winnerSnapshot);fileSame($file,$winnerBytes);ok($winnerSnapshot['records'][1]['document']===$documents[$b['id']]);
 // Retrying the same identity is safe: load winner baseline and current source,
 // then preserve the concurrent unrelated record while committing this update.
 $events=[];$retry=configure($store,$documents,$events);$result=$retry->update([$a['id']],$clock);ok($result['records'][0]['document']===$documents[$a['id']]&&$result['records'][1]['document']===$documents[$b['id']]);
 // Cancellation first observed inside the terminal file write is too late to
 // promise an unchanged disk generation. Do not throw after successful commit.
 $documents[$a['id']]=changed($a,'완료된 구조');$GLOBALS['writerFileFault']='cancel-during-write';$GLOBALS['writerLateCancel']=false;$result=$retry->update([$a['id']],$clock,fn()=>$GLOBALS['writerLateCancel']);$GLOBALS['writerFileFault']='';ok($GLOBALS['writerLateCancel']===true&&$store->load()===$result&&$result['records'][0]['document']===$documents[$a['id']]);
 // Actual native page-source raw before/after fences are used by the writer;
 // the persistent snapshot contains its real projected receipt/token plan.
 require_once __DIR__.'/../../wp-content/plugins/weact-core/src/NativePagesSearchSource.php';
 $nativeRow=['ID'=>'30','post_type'=>'weact_page','post_status'=>'publish','post_password'=>'','post_author'=>'0','post_date'=>'2026-10-10 09:00:00','post_date_gmt'=>'2026-10-10 00:00:00','post_modified_gmt'=>'2026-10-10 01:00:00','post_name'=>'about','post_title'=>'위액트 원문 소개','post_excerpt'=>'소개 안내','post_content'=>'<p>구조 동물</p>','text_oversized'=>'0','owner_count'=>'1','metadata_count'=>'0','metadata_bytes'=>'0','metadata_largest'=>'0','metadata_json'=>'[]','metadata_oversized'=>'0','batch_oversized'=>'0'];
 $queries=[];$source=new Weact\NativePagesSearchSource('weactnew_',static function($sql)use($nativeRow,&$queries){$queries[]=$sql;return[$nativeRow];});$events=[];$nativeWriter=configure($store,$documents,$events,null,[$source,'documents']);$result=$nativeWriter->update(['page:about'],$clock);ok(count($queries)===4&&end($result['records'])['document']['title']==='위액트 원문 소개');
 foreach($queries as$sql)ok(str_starts_with($sql,'SELECT ')&&!preg_match('/\b(?:INSERT|UPDATE|DELETE|ALTER|CREATE|DROP|FOR UPDATE|LOCK)\b/i',$sql));
 $before=file_get_contents($file);$reads=0;$source=new Weact\NativePagesSearchSource('weactnew_',static function()use($nativeRow,&$reads){$row=$nativeRow;if(++$reads===2)$row['post_status']='private';return[$row];});$events=[];$nativeWriter=configure($store,$documents,$events,null,[$source,'documents']);rejected(fn()=>$nativeWriter->update(['page:about'],$clock));ok($reads===2);fileSame($file,$before);
 $stable=file_get_contents($file);file_put_contents($file,'{"private":"corrupt"}');$corrupt=file_get_contents($file);rejected(fn()=>$retry->update([$a['id']],$clock));fileSame($file,$corrupt);unlink($file);rejected(fn()=>$retry->update([$a['id']],$clock));ok(!file_exists($file));
}finally{clean($dir);}ok(!is_dir($dir));
ok(!defined('ABSPATH')&&!function_exists('get_post')&&!function_exists('wp_remote_post'));
echo "Native search file incremental writer assertions passed: $checks\n";
}
