<?php
declare(strict_types=1);
$file=__DIR__.'/../../wp-content/plugins/weact-core/src/NativeSearchHttpController.php';
if(!is_file($file))throw new RuntimeException('Independent search HTTP controller missing');require_once$file;
use Weact\NativeSearchHttpController as Controller;
use Weact\NativeSearchService as Service;
use Weact\NativeSearchIndexSnapshot as Snapshot;
use Weact\NativeSearchIndexReader as Reader;
use Weact\NativeSearchCandidateProjector as Projector;
use Weact\NativeSearchIndexRecord as Record;
use Weact\Nori;
$checks=0;
function ok(bool$value):void{++$GLOBALS['checks'];if(!$value)throw new RuntimeException('Search HTTP contract failed');}
function controller(?array&$events=null,?callable$analyze=null,?callable$load=null):Controller{
 $events=[];$service=new Service(static function()use(&$events,$load){$events[]='load';return$load?$load():(new Snapshot())->replace([]);},new Nori('https://search.example',static function($body)use(&$events,$analyze){$events[]='analyze';return$analyze?$analyze($body):['tokens'=>[['token'=>'구조']]];}),new Reader(new Projector(fn()=>[],fn()=>[])));return new Controller($service);
}
function q(string$raw='구조'):array{return[['q',urlencode($raw)]];}
function response(array$r,int$status):void{
 ok(array_keys($r)===['status','headers','body']&&$r['status']===$status);
 ok($r['headers']['Cache-Control']==='private, no-store'&&$r['headers']['X-Content-Type-Options']==='nosniff'&&$r['headers']['X-Robots-Tag']==='noindex, nofollow, noarchive');
 ok(!isset($r['headers']['Set-Cookie'])&&!isset($r['headers']['Location'])&&!isset($r['headers']['Vary']));
 if($r['body']!==null){$json=json_encode($r['body'],JSON_THROW_ON_ERROR);ok(strlen($json)<=524288&&!str_contains($json,'PRIVATE'));ok($r['headers']['Content-Type']==='application/json; charset=utf-8'&&$r['headers']['Content-Length']===(string)strlen($json));}
}
foreach(['HEAD','POST','PUT','PATCH','DELETE','OPTIONS','get','',null,1,[],new stdClass()]as$method){$events=[];$c=controller($events);$r=$c->handle($method,[['q','%FF']]);response($r,405);ok($r['headers']['Allow']==='GET'&&$events===[]);ok($method!=='HEAD'||$r['body']===null);}
$badQueries=[null,false,'q=x',new stdClass(),['q'=>'x'],[],[['q']],[[1,'x']],[['q',1]],[['q','x','z']],[['Q','x']],[['%71','x']],[['q[]','x']],[['q','구조'],['q','구조']],[['q','구조'],['page','1'],['page','1']],[['q','구조'],['path','/PRIVATE']],[['q','%']],[['q','%0']],[['q','%GG']],[['q','%FF']]];
foreach(['',' ','a\x00',"a\0",'a'."\x7f",'a\tb',"a\tb","a\nb",str_repeat('a',121),str_repeat('한',121),str_repeat('😀',121)]as$raw){if($raw==='a\x00'||$raw==='a\tb')continue;$badQueries[]=q($raw);}
foreach(['0','01','-1','+1','1.0','1e0','1001','9999','%31',' 1','1 ','']as$page)$badQueries[]=array_merge(q(),[['page',$page]]);
foreach(['','RESULTS','suggestions','unknown','%73uggest','suggest+']as$mode)$badQueries[]=array_merge(q(),[['mode',$mode]]);
$badQueries[]=[['q',str_repeat('a',4097)]];
foreach($badQueries as$bad){$events=[];$c=controller($events,fn()=>throw new RuntimeException('PRIVATE analyzer'),fn()=>throw new RuntimeException('PRIVATE path'));$r=$c->handle('GET',$bad);response($r,400);ok($events===[]&&$r['body']['code']==='weact_search_query'&&$r['body']['data']===['status'=>400]);}
$events=[];$c=controller($events);$r=$c->handle('GET',q(' 구조  소식 '));response($r,200);ok(array_keys($r['body'])===['query','items','page','has_more','terms']&&$r['body']['query']==='구조 소식'&&$r['body']['page']===1&&$r['body']['items']===[]&&$events===['analyze','analyze','load']);
foreach(['results','suggest']as$mode){$r=controller()->handle('GET',array_merge(q(),[['mode',$mode],['page','1000']]));response($r,200);ok($r['body']['page']===1000);}
foreach([str_repeat('한',120),str_repeat('😀',120),str_repeat('x',120)]as$raw){$r=controller()->handle('GET',q($raw));response($r,200);ok($r['body']['query']===$raw);}
foreach([fn()=>throw new RuntimeException('PRIVATE SQL'),fn()=>['tokens'=>[['token'=>str_repeat('a',321)]]]]as$analysis){$events=[];$r=controller($events,$analysis)->handle('GET',q());response($r,503);ok($events===['analyze']&&$r['body']['code']==='weact_search_unavailable');}
$tokens=[];for($i=0;$i<33;$i++)$tokens[]=['token'=>'token'.$i];$events=[];$r=controller($events,fn()=>['tokens'=>$tokens])->handle('GET',q());response($r,400);ok($events===['analyze']);
foreach([fn()=>throw new DomainException('PRIVATE file'),fn()=>null,fn()=>['records'=>[]]]as$load){$events=[];$r=controller($events,null,$load)->handle('GET',q());response($r,503);ok($events===['analyze','load']);}
// Literal query punctuation is data only when encoded in the original pair;
// encoded aliases for keys/pages/mode are not accepted as query selectors.
foreach(['a&b','a#b','a=b','a+b','a%b',"a\u{00a0}b"]as$raw){$r=controller()->handle('GET',q($raw));response($r,200);ok($r['body']['query']===Weact\SearchText::query($raw));}
foreach([[['q','x#part']],[['q','a&b']],[['page','1']],[['q','x'],['mode','suggest'],['page','1'],['limit','6']],[['q','x'],['%70age','1']],[['q','x'],['mode','results'],['mode','suggest']]]as$bad){$events=[];$r=controller($events)->handle('GET',$bad);response($r,400);ok($events===[]);}
// Directly exercise the typed response boundary, without injecting a mock
// service or replacing the actual rank/projector algorithm.
$receiptMethod=new ReflectionMethod(Controller::class,'receipt');$plain=['title'=>'구조 & <문자>', 'excerpt'=>'현재 구조 요약', 'label'=>'구조 소식', 'url'=>'/?content=abcdef12-1234-4234-8234-000000000001'];$plain['title_html']=Weact\SearchText::highlight($plain['title'],['구조']);$plain['excerpt_html']=Weact\SearchText::highlight($plain['excerpt'],['구조']);$valid=['query'=>'구조','items'=>[$plain],'page'=>1,'has_more'=>false,'terms'=>['구조']];
ok($receiptMethod->invoke(null,$valid,'구조',1,'suggest')===$valid);
$mutants=[];foreach(['query'=>'other','page'=>'1','has_more'=>1,'terms'=>['a'],'items'=>null]as$key=>$value){$bad=$valid;$bad[$key]=$value;$mutants[]=$bad;}
foreach([['구조','구조'],[str_repeat('x',321)],['bad token'],["bad\0token"],['bad'."\xff"],['a'],[false]]as$terms){$bad=$valid;$bad['terms']=$terms;$mutants[]=$bad;}
$bad=$valid;$bad['raw_index_text']='PRIVATE';$mutants[]=$bad;$bad=$valid;$bad['items']=array_fill(0,7,$plain);$mutants[]=$bad;$bad=$valid;$bad['items'][]=$plain;$mutants[]=$bad;$bad=$valid;$bad['terms']=[];$mutants[]=$bad;
foreach(['title'=>str_repeat('x',1201),'excerpt'=>str_repeat('x',183),'label'=>'PRIVATE', 'url'=>'https://PRIVATE.invalid/', 'title_html'=>'<mark onclick="PRIVATE">구조</mark>', 'excerpt_html'=>'<img src="PRIVATE" />']as$key=>$value){$bad=$valid;$bad['items'][0][$key]=$value;$mutants[]=$bad;}
$bad=$valid;$bad['items'][0]['sourceDigest']='PRIVATE';$mutants[]=$bad;
foreach($mutants as$bad){try{$receiptMethod->invoke(null,$bad,'구조',1,'suggest');throw new LogicException('Boundary accepted unsafe receipt');}catch(RuntimeException$e){ok($e->getMessage()==='Search HTTP unavailable'&&$e->getPrevious()===null);}}
// Real reader ranking/paging plus current withdrawal: revoked best candidate
// is removed before has_more/page calculation, not replaced by indexed text.
function memoryRecord(int$id):array{
 $uuid='abcdef12-1234-4234-8234-'.str_pad((string)$id,12,'0',STR_PAD_LEFT);$d=['id'=>'content:'.$uuid,'publicId'=>$uuid,'projectionVersion'=>3,'kind'=>'story','category'=>'rescue','label'=>'구조 소식','title'=>'구조 '.$id,'summary'=>'현재 요약','bodyText'=>'현재 구조 본문','url'=>'/?content='.$uuid,'publishedAt'=>null,'modifiedAt'=>'2026-10-11T00:00:00Z','sourceIdentity'=>null,'snapshotDigest'=>str_repeat('a',64)];$d['digest']=hash('sha256',json_encode($d,JSON_UNESCAPED_UNICODE|JSON_UNESCAPED_SLASHES|JSON_THROW_ON_ERROR));$p=['document'=>$d,'sourceDigest'=>$d['digest'],'snapshotDigest'=>$d['snapshotDigest'],'titleTokens'=>$id===1?'구조 구조 구조':'구조','summaryTokens'=>'','bodyTokens'=>''];$p['planDigest']=hash('sha256',json_encode($p,JSON_UNESCAPED_UNICODE|JSON_UNESCAPED_SLASHES|JSON_THROW_ON_ERROR));return Record::fromPlan($p);
}
$records=[];$current=[];for($i=1;$i<=26;$i++){$record=memoryRecord($i);$records[]=$record;$current[$record['document']['publicId']]=$record['document'];}
$p=new Projector(static function($ids)use(&$current){$out=[];foreach($ids as$id)if(isset($current[$id]))$out[]=$current[$id];return$out;},fn()=>[]);$s=new Service(fn()=>(new Snapshot())->replace($records),new Nori('https://search.example',fn()=>['tokens'=>[['token'=>'구조']]]),new Reader($p));$c=new Controller($s);
$r=$c->handle('GET',q());response($r,200);ok(count($r['body']['items'])===6&&$r['body']['has_more']);
$r=$c->handle('GET',array_merge(q(),[['mode','results']]));response($r,200);ok(count($r['body']['items'])===24&&$r['body']['has_more']);
$r=$c->handle('GET',array_merge(q(),[['mode','results'],['page','2']]));response($r,200);ok(count($r['body']['items'])===2&&!$r['body']['has_more']);
unset($current[$records[0]['document']['publicId']],$current[$records[25]['document']['publicId']]);$r=$c->handle('GET',array_merge(q(),[['mode','results']]));response($r,200);ok(count($r['body']['items'])===24&&!$r['body']['has_more']&&!in_array($records[0]['document']['url'],array_column($r['body']['items'],'url'),true));
$r=$c->handle('GET',array_merge(q(),[['mode','results'],['page','2']]));response($r,200);ok($r['body']['items']===[]&&!$r['body']['has_more']);
// Actual bounded native sources, tokens, snapshot, private file store, ranker,
// current projector and HTTP adapter: no replacement search algorithm.
require_once __DIR__.'/../../wp-content/plugins/weact-core/src/NativePagesSearchSource.php';
require_once __DIR__.'/../../wp-content/plugins/weact-core/src/NativeContentsSearchSource.php';
require_once __DIR__.'/../../wp-content/plugins/weact-core/src/NativeSearchTokenPlan.php';
require_once __DIR__.'/../../wp-content/plugins/weact-core/src/NativeSearchFileSnapshotStore.php';
$raw=['ID'=>'30','post_type'=>'weact_page','post_status'=>'publish','post_password'=>'','post_author'=>'0','post_date'=>'2026-10-10 09:00:00','post_date_gmt'=>'2026-10-10 00:00:00','post_modified_gmt'=>'2026-10-10 01:00:00','post_name'=>'about','post_title'=>'구조 &lt;안내&gt;','post_excerpt'=>'구조 요약','post_content'=>'<p>구조 동물</p>','text_oversized'=>'0','owner_count'=>'1','metadata_oversized'=>'0','batch_oversized'=>'0','metadata_count'=>'0','metadata_bytes'=>'0','metadata_largest'=>'0','metadata_json'=>'[]'];
$queries=[];$reads=0;$pages=new Weact\NativePagesSearchSource('weactnew_',static function($sql)use(&$raw,&$queries,&$reads){$queries[]=$sql;++$reads;return[$raw];});$contents=new Weact\NativeContentsSearchSource('weactnew_',static function($sql)use(&$queries){$queries[]=$sql;return[];});
$clock=new DateTimeImmutable('2026-10-11T00:00:00Z');$nori=new Nori('https://search.example',fn()=>['tokens'=>[['token'=>'구조']]]);$docs=$pages->documents($clock);$record=Record::fromPlan((new Weact\NativeSearchTokenPlan($nori))->prepare($docs[0]));$snapshot=(new Snapshot())->replace([$record]);
$dir='/tmp/weact-http-'.bin2hex(random_bytes(12));mkdir($dir,0700);chmod($dir,0700);$path=$dir.'/native-search-snapshot.json';$lock=$dir.'/.native-search-snapshot.lock';
try{
 file_put_contents($path,json_encode($snapshot,JSON_UNESCAPED_UNICODE|JSON_UNESCAPED_SLASHES|JSON_THROW_ON_ERROR));chmod($path,0600);file_put_contents($lock,'');chmod($lock,0600);$before=file_get_contents($path);
 $store=new Weact\NativeSearchFileSnapshotStore($dir);$c=new Controller(new Service([$store,'load'],$nori,new Reader(new Projector([$contents,'current'],[$pages,'documents']))));
 $r=$c->handle('GET',array_merge(q(),[['mode','results']]));response($r,200);ok(count($r['body']['items'])===1);$item=$r['body']['items'][0];ok(array_keys($item)===['title','excerpt','label','url','title_html','excerpt_html']&&$item['url']==='/?view=about'&&$item['title_html']==='<mark>구조</mark> &lt;안내&gt;');
 ok(file_get_contents($path)===$before);foreach($queries as$sql)ok(str_starts_with($sql,'SELECT ')&&!preg_match('/\b(?:INSERT|UPDATE|DELETE|ALTER|CREATE|DROP|FOR UPDATE|LOCK)\b/i',$sql));
 $raw['post_status']='private';$r=$c->handle('GET',q());response($r,200);ok($r['body']['items']===[]&&!$r['body']['has_more']);
 $raw['post_status']='publish';$lateReads=0;$late=new Weact\NativePagesSearchSource('weactnew_',static function()use(&$lateReads,$raw){$row=$raw;if(++$lateReads===2)$row['post_status']='private';return[$row];});$c=new Controller(new Service([$store,'load'],$nori,new Reader(new Projector([$contents,'current'],[$late,'documents']))));$r=$c->handle('GET',q());response($r,503);ok($lateReads===2&&$r['body']['code']==='weact_search_unavailable');
 file_put_contents($path,'{"PRIVATE":"corrupt"}');$r=$c->handle('GET',q());response($r,503);unlink($path);$r=$c->handle('GET',q());response($r,503);
}finally{foreach([$path,$lock]as$file)if(is_file($file))unlink($file);rmdir($dir);}
ok(!is_dir($dir)&&!defined('ABSPATH')&&!function_exists('register_rest_route'));
echo "Native search HTTP assertions passed: $checks\n";
