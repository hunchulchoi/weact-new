<?php
declare(strict_types=1);
$file=__DIR__.'/../../wp-content/plugins/weact-core/src/NativeSearchIndexReader.php';
if(!is_file($file))throw new RuntimeException('Independent index reader missing');require_once $file;
use Weact\NativeSearchIndexReader as R;
use Weact\NativeSearchIndexSnapshot as S;
use Weact\NativeSearchIndexRecord as I;
use Weact\NativeSearchCandidateProjector as P;
use Weact\NativeSearchQueryPlan as Q;
$checks=0;
function ok(bool$value):void{++$GLOBALS['checks'];if(!$value)throw new RuntimeException('Index reader contract failed');}
function denied(callable$call):void{++$GLOBALS['checks'];try{$call();}catch(Throwable$e){ok($e instanceof RuntimeException&&$e->getMessage()==='Search index reader unavailable'&&$e->getPrevious()===null);return;}throw new RuntimeException('Missing reader refusal');}
function hashValue(array$v):string{return hash('sha256',json_encode($v,JSON_UNESCAPED_UNICODE|JSON_UNESCAPED_SLASHES|JSON_THROW_ON_ERROR));}
function record(int$n=1,string$title='구조',string$summary='',string$body='',?string$page=null,array$changes=[]):array{
 if($page!==null)$doc=['id'=>'page:'.$page,'page'=>$page,'label'=>'위액트 안내','title'=>'현재 안내 '.$n,'summary'=>"안내\n요약",'bodyText'=>'현재 안내 본문','url'=>'/?view='.$page,'publishedAt'=>null,'modifiedAt'=>'2026-10-11T01:00:00Z','snapshotDigest'=>str_repeat('b',64)];
 else{$uuid='abcdef12-1234-4234-8234-'.str_pad((string)$n,12,'0',STR_PAD_LEFT);$doc=['id'=>'content:'.$uuid,'publicId'=>$uuid,'projectionVersion'=>3,'kind'=>'story','category'=>'rescue','label'=>'구조 소식','title'=>'현재 구조 소식 '.$n,'summary'=>'현재 요약','bodyText'=>'현재 본문 <문자>','url'=>'/?content='.$uuid,'publishedAt'=>null,'modifiedAt'=>'2026-10-11T01:00:00.123456Z','sourceIdentity'=>['board'=>16,'idx'=>$n],'snapshotDigest'=>str_repeat('a',64)];}
 foreach($changes as$k=>$v)$doc[$k]=$v;$doc['digest']=hashValue($doc);return planned($doc,$title,$summary,$body);
}
function planned(array$doc,string$title,string$summary,string$body):array{$p=['document'=>$doc,'sourceDigest'=>$doc['digest'],'snapshotDigest'=>$doc['snapshotDigest'],'titleTokens'=>$title,'summaryTokens'=>$summary,'bodyTokens'=>$body];$p['planDigest']=hashValue($p);return I::fromPlan($p);}
function snapshot(array$records):array{return(new S())->replace($records);}
function query(array$terms=['구조'],string$mode='results',int$page=1):array{return ['query'=>'구조 소식','terms'=>$terms,'mode'=>$mode,'page'=>$page,'limit'=>$mode==='suggest'?6:24,'offset'=>$mode==='suggest'?0:($page-1)*24];}
function reader(array$records,?array&$calls=null):R{
 $docs=[];$pages=[];foreach($records as$r){$doc=$r['document'];$docs[$doc['id']]=$doc;if(isset($doc['page']))$pages[$doc['page']]=$doc;}
 $calls=[];$p=new P(static function($ids,$clock)use($docs,&$calls){$calls[]=['contents',$ids];$out=[];foreach($ids as$id)if(isset($docs['content:'.$id]))$out[]=$docs['content:'.$id];return$out;},static function($clock)use($pages,&$calls){$calls[]=['pages'];$out=[];foreach(['about','volunteer','donate','stories']as$page)if(isset($pages[$page]))$out[]=$pages[$page];return$out;});return new R($p);
}
$now=new DateTimeImmutable('2026-10-11T03:00:00Z');$a=record();$b=record(2,'','구조');$c=record(3,'','','구조');
$empty=reader([])->search(snapshot([]),query(),$now);ok($empty===['query'=>'구조 소식','items'=>[],'page'=>1,'has_more'=>false,'terms'=>['구조']]);
$result=reader([$c,$a,$b])->search(snapshot([$c,$a,$b]),query(),$now);ok(array_keys($result)===['query','items','page','has_more','terms']);ok(array_column($result['items'],'title')===[$a['document']['title'],$b['document']['title'],$c['document']['title']]);
ok(array_keys($result['items'][0])===['title','excerpt','label','url','title_html','excerpt_html']);ok($result['items'][0]['title_html']===Weact\SearchText::highlight($a['document']['title'],['구조']));ok(!str_contains(json_encode($result),'bodyTokens')&&!str_contains(json_encode($result),'recordDigest'));
// All prepared terms must match, across fields; prefix is not suffix/substring.
$both=record(4,'구조','동물');$prefix=record(5,'구조대 동물원');$suffix=record(6,'긴급구조 야생동물');
ok(count(reader([$both,$prefix,$suffix])->search(snapshot([$both,$prefix,$suffix]),query(['구조','동물']),$now)['items'])===1);
$suggest=reader([$both,$prefix,$suffix])->search(snapshot([$both,$prefix,$suffix]),query(['구조','동물'],'suggest'),$now);ok(array_column($suggest['items'],'title')===[$prefix['document']['title'],$both['document']['title']]);
ok(reader([$suffix])->search(snapshot([$suffix]),query(['구조'],'suggest'),$now)['items']===[]);
// Results use the pinned sometimes fuzzy policy when no exact row exists.
ok(count(reader([$prefix])->search(snapshot([$prefix]),query(['구조']),$now)['items'])===1);
$repeated=record(7,'구조 구조');ok(reader([$a,$repeated])->search(snapshot([$a,$repeated]),query(),$now)['items'][0]['title']===$repeated['document']['title']);
$moreBody=record(8,'','','구조 구조 구조 구조 구조 구조 구조');ok(reader([$a,$moreBody])->search(snapshot([$a,$moreBody]),query(),$now)['items'][0]['title']===$moreBody['document']['title']);
// Equal scores use original stable identity byte order, independent of input order/dates.
ok(array_column(reader([$c,$b])->search(snapshot([$c,$b]),query(),$now)['items'],'title')===[$b['document']['title'],$c['document']['title']]);
$number=record(9,'12');$zero=record(10,'012');ok(reader([$number,$zero])->search(snapshot([$number,$zero]),query(['12']),$now)['items'][0]['title']===$number['document']['title']);ok(count(reader([$number,$zero])->search(snapshot([$number,$zero]),query(['12'],'suggest'),$now)['items'])===1);
// Revoked/changed ranked first records are projected before total/pagination/has_more.
$many=[];for($i=1;$i<=51;$i++)$many[]=record($i,$i===1?'구조 구조 구조':'구조');$source=array_slice($many,1,24);$all=snapshot($many);
$first=reader($source)->search($all,query(),$now);ok(count($first['items'])===24&&!$first['has_more']&&$first['items'][0]['title']===$many[1]['document']['title']);
ok(reader($source)->search($all,query(['구조'],'results',2),$now)['items']===[]);
$first=reader(array_slice($many,1,25))->search($all,query(),$now);ok(count($first['items'])===24&&$first['has_more']);
$first=reader(array_slice($many,1,6))->search($all,query(['구조'],'suggest',999),$now);ok(count($first['items'])===6&&!$first['has_more']&&$first['page']===999&&$first['items'][0]['title']===$many[1]['document']['title']);
$changed=record(1,'구조 구조 구조', '', '', null,['title'=>'변경된 현재 제목']);ok(reader([$changed])->search(snapshot([$many[0]]),query(),$now)['items']===[]);
$currentPage=record(1,'구조','','','about');ok(reader([$currentPage])->search(snapshot([$currentPage]),query(),$now)['items'][0]['url']==='/?view=about');ok(reader([])->search(snapshot([$currentPage]),query(),$now)['items']===[]);
// More than one projector batch, with ranking preserved and no metadata/score leakage.
$large=[];for($i=1;$i<=125;$i++)$large[]=record($i);$calls=[];$r=reader($large,$calls);$page=$r->search(snapshot($large),query(['구조'],'results',5),$now);ok(count($page['items'])===24&&$page['has_more']&&$page['items'][0]['title']===$large[96]['document']['title']);ok(count($calls)>=2);foreach($calls as$call)if($call[0]==='contents')ok(count($call[1])<=100);
$last=$r->search(snapshot($large),query(['구조'],'results',6),$now);ok(count($last['items'])===5&&!$last['has_more']);ok($r->search(snapshot($large),query(['구조'],'results',1000),$now)['items']===[]);
// Invalid complete snapshot/query refuses before any current-source callback.
$base=snapshot([$a]);
foreach(['generation'=>str_repeat('f',64),'recordCount'=>2,'totalBytes'=>0,'records'=>[$a,$a],'private'=>'secret']as$key=>$value){$bad=$base;$bad[$key]=$value;$calls=[];$r=reader([$a],$calls);denied(fn()=>$r->search($bad,query(),$now));ok($calls===[]);}
$bad=$base;$bad['records'][0]['document']['title']='tamper';$calls=[];$r=reader([$a],$calls);denied(fn()=>$r->search($bad,query(),$now));ok($calls===[]);
foreach(['query'=>'','terms'=>['구조','구조'],'mode'=>'prefix','page'=>0,'limit'=>6,'offset'=>1,'extra'=>true]as$key=>$value){$bad=query();$bad[$key]=$value;$calls=[];$r=reader([$a],$calls);denied(fn()=>$r->search($base,$bad,$now));ok($calls===[]);}
foreach([null,1,'bad',['한'],['two words'],["\xff"],["bad\0"],[''],[1],array_fill(0,33,'구조')]as$terms){$bad=query();$bad['terms']=$terms;denied(fn()=>reader([$a])->search($base,$bad,$now));}
$calls=[];ok(reader([$a],$calls)->search($base,query([]),$now)['items']===[]&&$calls===[]);
$bad=$base;$bad['records']=array_reverse($base['records'],true);$bad['records'][0]['titleTerms'][0]['count']=99;denied(fn()=>reader([$a])->search($bad,query(),$now));
$broken=new R(new P(static function(){throw new RuntimeException('PRIVATE SQL');},fn()=>[]));denied(fn()=>$broken->search($base,query(),$now));
// Reuse actual query/token/index/snapshot/current-source pipeline, no second analyzer call on read.
require_once __DIR__.'/../../wp-content/plugins/weact-core/src/NativeSearchTokenPlan.php';
$analyzed=0;$nori=new Weact\Nori('https://search.example',static function()use(&$analyzed){++$analyzed;return['tokens'=>[['token'=>'구조']]];});
$plan=(new Q($nori))->prepare('구조',2,'suggest');$tokenPlan=(new Weact\NativeSearchTokenPlan($nori))->prepare($a['document']);$actual=I::fromPlan($tokenPlan);$indexed=(new S())->replace([$actual]);$before=$analyzed;$actualResult=reader([$actual])->search($indexed,$plan,$now);ok($analyzed===$before&&$actualResult['query']===$plan['query']&&$actualResult['terms']===$plan['terms']&&$actualResult['page']===2&&count($actualResult['items'])===1);
// Query bounds include a valid 32-term analyzer response. A long valid query
// with no analyzer tokens remains a valid empty receipt; terms cap at 320 bytes.
$tokens=[];for($i=0;$i<32;$i++)$tokens[]='word'.$i;$wide=record(201,implode(' ',$tokens));ok(count(reader([$wide])->search(snapshot([$wide]),query($tokens),$now)['items'])===1);
$long=str_repeat('한',120);$fallback=(new Q(new Weact\Nori('https://search.example',fn()=>['tokens'=>[]])))->prepare($long);ok($fallback['terms']===[]&&$fallback['query']===$long);ok(reader([$a])->search($base,$fallback,$now)['items']===[]);
foreach(['page'=>'1','page'=>1001,'offset'=>24.0,'limit'=>'24','query'=>' 구조 소식 ','terms'=>[str_repeat('x',481)]]as$key=>$value){$bad=query();$bad[$key]=$value;denied(fn()=>reader([$a])->search($base,$bad,$now));}
foreach(['generation','records','totalBytes','recordCount']as$key){$bad=$base;unset($bad[$key]);denied(fn()=>reader([$a])->search($bad,query(),$now));}
$swapped=snapshot([$a,$b]);$swapped['records']=array_reverse($swapped['records']);denied(fn()=>reader([$a,$b])->search($swapped,query(),$now));
$token320=str_repeat('x',320);$edge=record(202,$token320);ok(count(reader([$edge])->search(snapshot([$edge]),query([$token320]),$now)['items'])===1);
denied(fn()=>reader([$a])->search($base,query([str_repeat('x',321)]),$now));
// Bounded complete memory corpus, including sparse projection at its end.
$thousand=[];for($i=1;$i<=1000;$i++)$thousand[]=record($i);$full=snapshot($thousand);$last=reader($thousand)->search($full,query(['구조'],'results',42),$now);ok(count($last['items'])===16&&!$last['has_more']&&$last['items'][0]['title']===$thousand[984]['document']['title']);
$oversized=$full;$oversized['records'][]=record(1001);denied(fn()=>reader([])->search($oversized,query(),$now));unset($thousand,$full,$oversized);
// Escaped current-receipt byte bounds select smaller batches than 100 when needed.
$big=[];for($i=1;$i<=11;$i++)$big[]=record($i,'구조','','',null,['bodyText'=>str_repeat('😀',65000)]);
$calls=[];$bigResult=reader($big,$calls)->search(snapshot($big),query(),$now);ok(count($bigResult['items'])===11&&count($calls)===2);ok(count($calls[0][1])===10&&count($calls[1][1])===1);unset($big,$bigResult);
// The comparison guard is counted for each actual field-term comparison, not
// per response item. Probe just below the internal bound without allocating an
// adversarial 150k-entry corpus in the pinned default heap.
$comparison=new ReflectionMethod(Weact\NativeSearchRanker::class,'comparison');$spent=3999999;try{$comparison->invokeArgs(null,[&$spent]);$comparison->invokeArgs(null,[&$spent]);throw new LogicException('Missing rank budget refusal');}catch(RuntimeException$e){ok($e->getMessage()==='Search ranking unavailable'&&$e->getPrevious()===null);}ok($spent===4000001);
// Source failure after an earlier successful batch never returns partial data.
$batch=0;$p=new P(static function($ids)use(&$batch,$large){if(++$batch===2)throw new RuntimeException('PRIVATE late source failure');$out=[];foreach($ids as$id)foreach($large as$item)if($item['document']['publicId']===$id)$out[]=$item['document'];return$out;},fn()=>[]);denied(fn()=>(new R($p))->search(snapshot($large),query(),$now));ok($batch===2);
// Actual existing SELECT-only native adapters participate in the serving path.
require_once __DIR__.'/../../wp-content/plugins/weact-core/src/NativeContentsSearchSource.php';
require_once __DIR__.'/../../wp-content/plugins/weact-core/src/NativePagesSearchSource.php';
function metadata(array$map):array{$items=[];$bytes=0;$largest=0;foreach($map as$key=>$value){$items[]=['id'=>(string)(count($items)+1),'key'=>$key,'value'=>$value];$bytes+=strlen($key)+strlen($value);$largest=max($largest,strlen($value));}return ['metadata_count'=>(string)count($items),'metadata_bytes'=>(string)$bytes,'metadata_largest'=>(string)$largest,'metadata_json'=>json_encode($items,JSON_THROW_ON_ERROR)];}
$raw=['id'=>'1','public_id'=>$a['document']['publicId'],'projection_version'=>'3','kind'=>'story','publication_status'=>'published','deleted_at'=>null,'author_ref'=>'wp:7','source_published_at'=>null,'created_at'=>'2026-10-09 00:00:00','updated_at'=>'2026-10-09 01:00:00','category_code'=>'rescue','domain_title_sha'=>str_repeat('a',64),'domain_summary_sha'=>str_repeat('b',64),'domain_body_sha'=>str_repeat('c',64),'native_id'=>'12','native_type'=>'weact_story','native_status'=>'publish','native_password'=>'','native_author'=>'7','native_date'=>'2026-10-09 00:00:00','native_modified'=>'2026-10-09 01:00:00','native_slug'=>'original','native_title'=>'현재 구조 &lt;문자&gt;','native_excerpt'=>'<p>현재 요약</p>','native_body'=>'<p>현재 본문</p><script>REMOVED</script>','identity_count'=>'1','owner_count'=>'1','row_oversized'=>'0','batch_oversized'=>'0']+metadata(['_weact_public_id'=>$a['document']['publicId'],'_weact_board_tab'=>'rescue','_weact_content_kind'=>'story','_weact_cms_imported'=>'1','_weact_source_published_at'=>'']);
$sql=[];$contents=new Weact\NativeContentsSearchSource('weactnew_',static function($query,$params)use(&$sql,$raw){$sql[]=$query;return[$raw];});$pages=new Weact\NativePagesSearchSource('weactnew_',fn()=>[]);
$document=$contents->current([$a['document']['publicId']],$now)[0];$nativeRecord=planned($document,'구조','','');$nativeSnapshot=snapshot([$nativeRecord]);$sql=[];
$native=(new R(new P([$contents,'current'],[$pages,'documents'])))->search($nativeSnapshot,query(),$now);ok(count($sql)===2&&count($native['items'])===1&&$native['items'][0]['title']===$document['title']);ok(str_contains($native['items'][0]['title_html'],'&lt;문자&gt;')&&!str_contains(json_encode($native),'REMOVED'));
foreach($sql as$querySql)ok(str_starts_with($querySql,'SELECT ')&&!preg_match('/\b(?:INSERT|UPDATE|DELETE|ALTER|CREATE|DROP|FOR UPDATE|LOCK)\b/i',$querySql));
$hidden=$raw;$hidden['native_status']='private';$contents=new Weact\NativeContentsSearchSource('weactnew_',fn()=>[$hidden]);$native=(new R(new P([$contents,'current'],[$pages,'documents'])))->search($nativeSnapshot,query(),$now);ok($native['items']===[]&&!$native['has_more']);
$reads=0;$contents=new Weact\NativeContentsSearchSource('weactnew_',static function()use(&$reads,$raw,$hidden){return[++$reads===2?$hidden:$raw];});denied(fn()=>(new R(new P([$contents,'current'],[$pages,'documents'])))->search($nativeSnapshot,query(),$now));ok($reads===2);
ok(ini_get('memory_limit')==='128M');
ok(!defined('ABSPATH')&&!function_exists('get_post')&&!function_exists('wp_remote_post'));
echo "Native search index reader assertions passed: $checks\n";
