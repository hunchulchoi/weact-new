<?php
declare(strict_types=1);
$file=__DIR__.'/../../wp-content/plugins/weact-core/src/NativeSearchService.php';
if(!is_file($file))throw new RuntimeException('Independent search service missing');require_once$file;
use Weact\NativeSearchService as Service;
use Weact\NativeSearchIndexSnapshot as Snapshot;
use Weact\NativeSearchIndexReader as Reader;
use Weact\NativeSearchCandidateProjector as Projector;
use Weact\NativeSearchIndexRecord as Record;
use Weact\Nori;
$checks=0;
function ok(bool$value):void{++$GLOBALS['checks'];if(!$value)throw new RuntimeException('Search service contract failed');}
function refused(callable$call,string$class=RuntimeException::class,?string$message='Search service unavailable'):void{++$GLOBALS['checks'];try{$call();}catch(Throwable$e){ok($e instanceof$class&&($message===null||$e->getMessage()===$message)&&$e->getPrevious()===null);return;}throw new RuntimeException('Missing service refusal');}
function hashArray(array$value):string{return hash('sha256',json_encode($value,JSON_UNESCAPED_UNICODE|JSON_UNESCAPED_SLASHES|JSON_THROW_ON_ERROR));}
function indexDocument(array$d,string$title,string$summary='',string$body=''):array{$p=['document'=>$d,'sourceDigest'=>$d['digest'],'snapshotDigest'=>$d['snapshotDigest'],'titleTokens'=>$title,'summaryTokens'=>$summary,'bodyTokens'=>$body];$p['planDigest']=hashArray($p);return Record::fromPlan($p);}
function record(int$id=1,string$title='구조',string$summary='',string$body=''):array{
 $uuid='abcdef12-1234-4234-8234-'.str_pad((string)$id,12,'0',STR_PAD_LEFT);$d=['id'=>'content:'.$uuid,'publicId'=>$uuid,'projectionVersion'=>3,'kind'=>'story','category'=>'rescue','label'=>'구조 소식','title'=>'현재 구조 & <문자> '.$id,'summary'=>'현재 요약','bodyText'=>'현재 구조 본문','url'=>'/?content='.$uuid,'publishedAt'=>null,'modifiedAt'=>'2026-10-11T00:00:00Z','sourceIdentity'=>null,'snapshotDigest'=>str_repeat('a',64)];$d['digest']=hashArray($d);return indexDocument($d,$title,$summary,$body);
}
function service(array$records,?array$current=null,?callable$analysis=null,?callable$loader=null,?array&$events=null):Service{
 $events=[];$snapshot=(new Snapshot())->replace($records);$documents=[];foreach($current??$records as$r)$documents[$r['document']['publicId']]=$r['document'];
 $transport=static function($body)use(&$events,$analysis){$events[]='analyzer';return$analysis?$analysis($body):['tokens'=>array_map(fn($t)=>['token'=>mb_strtolower($t,'UTF-8')],explode(' ',$body['text']))];};
 $load=static function()use(&$events,$loader,$snapshot){ok(func_num_args()===0);$events[]='loader';return$loader?$loader():$snapshot;};
 $p=new Projector(static function($ids)use(&$events,$documents){$events[]='current';$out=[];foreach($ids as$id)if(isset($documents[$id]))$out[]=$documents[$id];return$out;},fn()=>[]);
 return new Service($load,new Nori('https://search.example',$transport),new Reader($p));
}
$now=new DateTimeImmutable('2026-10-11T02:00:00Z');$a=record();$events=[];$s=service([$a],null,null,null,$events);
$r=$s->search(' 구조 ',1,'results',$now);ok(array_keys($r)===['query','items','page','has_more','terms']);ok($r['query']==='구조'&&$r['terms']===['구조']&&$r['page']===1&&!$r['has_more']&&count($r['items'])===1);ok($events===['analyzer','loader','current']);
ok(array_keys($r['items'][0])===['title','excerpt','label','url','title_html','excerpt_html']);ok($r['items'][0]['title']===$a['document']['title']&&str_contains($r['items'][0]['title_html'],'&lt;문자&gt;')&&str_contains($r['items'][0]['title_html'],'<mark>구조</mark>'));ok(!preg_match('/sourceDigest|recordDigest|bodyTokens|snapshotDigest/',json_encode($r)));
// Invalid input precedes all trusted loader/analyzer/current activity, even if
// those collaborators would fail and contain private diagnostics.
foreach([null,false,1,[],new stdClass(),'',' ',"bad\0",'bad'."\xff",str_repeat('a',121),str_repeat('😀',121),str_repeat('x',481),"a\tb","a\nb"]as$q){$events=[];$s=service([$a],null,fn()=>throw new RuntimeException('PRIVATE analyzer'),fn()=>throw new RuntimeException('PRIVATE file'),$events);refused(fn()=>$s->search($q),DomainException::class,null);ok($events===[]);}
foreach([null,false,'1',1.0,0,-1,1001,[],new stdClass()]as$page){$events=[];$s=service([$a],null,null,null,$events);refused(fn()=>$s->search('구조',$page),DomainException::class,'Invalid search page');ok($events===[]);}
foreach([null,false,1,[],new stdClass(),'','RESULTS','suggestions','unknown']as$mode){$events=[];$s=service([$a],null,null,null,$events);refused(fn()=>$s->search('구조',1,$mode),DomainException::class,'Invalid search page');ok($events===[]);}
// All failures are safe and all-or-nothing. Analyzer errors take priority over
// loading because plan preparation precedes the loader in this contract.
foreach([fn()=>throw new RuntimeException('PRIVATE endpoint'),fn()=>['error'=>'PRIVATE','tokens'=>[]],fn()=>['tokens'=>[['token'=>str_repeat('x',321)]]]]as$analysis){$events=[];$s=service([$a],null,$analysis,fn()=>throw new RuntimeException('PRIVATE file'),$events);refused(fn()=>$s->search('구조'));ok($events===['analyzer']);}
$events=[];$s=service([$a],null,fn($body)=>$body['text']==='구조 소식'?['tokens'=>[['token'=>'구조']]]:throw new RuntimeException('PRIVATE last-word'),null,$events);refused(fn()=>$s->search('구조 소식'));ok($events===['analyzer','analyzer']);
$terms=[];for($i=0;$i<33;$i++)$terms[]=['token'=>'word'.$i];$events=[];$s=service([$a],null,fn()=>['tokens'=>$terms],null,$events);refused(fn()=>$s->search('구조'),DomainException::class,'Search query limit');ok($events===['analyzer']);
foreach([fn()=>throw new RuntimeException('PRIVATE path'),fn()=>throw new DomainException('PRIVATE path'),fn()=>null,fn()=>false,fn()=>[],fn()=>['generation'=>'bad']]as$loader){$events=[];$s=service([$a],null,null,$loader,$events);refused(fn()=>$s->search('구조'));ok($events===['analyzer','loader']);}
$bad=(new Snapshot())->replace([$a]);$bad['records'][0]['document']['title']='tampered';refused(fn()=>service([$a],null,null,fn()=>$bad)->search('구조'));
// Valid empty terms do not turn into an all-document search, and do not skip
// generation loading/validation. A 360-byte valid Korean query loses no input.
$long=str_repeat('한',120);$events=[];$s=service([$a],null,fn()=>['tokens'=>[]],null,$events);$r=$s->search($long);ok($r===['query'=>$long,'items'=>[],'page'=>1,'has_more'=>false,'terms'=>[]]);ok($events===['analyzer','loader']);
refused(fn()=>service([$a],null,fn()=>['tokens'=>[]],fn()=>$bad)->search($long));
$events=[];$s=service([],null,null,null,$events);ok($s->search('구조')['items']===[]&&$events===['analyzer','loader']);
// Current publication/digest fences apply before page counts, using actual reader.
$many=[];for($i=1;$i<=26;$i++)$many[]=record($i,$i===1?'구조 구조 구조':'구조');$s=service($many,array_slice($many,1,24));$r=$s->search('구조',1,'results',$now);ok(count($r['items'])===24&&!$r['has_more']&&$r['items'][0]['title']===$many[1]['document']['title']);ok($s->search('구조',2,'results',$now)['items']===[]);
$r=service($many)->search('구조',2,'results',$now);ok(count($r['items'])===2&&!$r['has_more']);$r=service($many)->search('구조',1000,'suggest',$now);ok(count($r['items'])===6&&$r['has_more']&&$r['page']===1000);
$changed=$a;$changed['document']['title']='changed';$without=$changed['document'];unset($without['digest']);$changed['document']['digest']=hashArray($without);ok(service([$a],[$changed])->search('구조')['items']===[]);
// The service reads a newly loaded generation each time; there is no cached
// serving grant even if Nori memoizes the identical query input.
$next=(new Snapshot())->replace([$a]);$events=[];$s=service([$a],null,null,static function()use(&$next){return$next;},$events);ok(count($s->search('구조')['items'])===1);$next=(new Snapshot())->replace([]);ok($s->search('구조')['items']===[]);ok(count(array_filter($events,fn($e)=>$e==='loader'))===2&&count(array_filter($events,fn($e)=>$e==='analyzer'))===1);
// Actual Root reader+ranker integration is required, not a mock search result.
$weighted=[record(1,'common common','rare'),record(2,'common','rare rare rare rare rare'),record(3,'common','','rare')];for($i=4;$i<=30;$i++)$weighted[]=record($i,'common');
$r=service($weighted)->search('rare common',1,'results',$now);ok(count($r['items'])===3&&$r['items'][0]['title']===$weighted[1]['document']['title']);
$fuzzy=[record(1,'rescuer rescuer','animals'),record(2,'prescue','','animals')];$r=service($fuzzy)->search('rescue animal',1,'results',$now);ok(count($r['items'])===2);
$partial=[record(1,'rescue'),record(2,'rescuer','animals')];ok(service($partial)->search('rescue animal',1,'results',$now)['items']===[]);
$r=service($fuzzy)->search('rescue',1,'suggest',$now);ok(count($r['items'])===1&&$r['items'][0]['title']===$fuzzy[0]['document']['title']);
// Independent planner/reader accept a legitimate 320-byte token unchanged.
$longToken=str_repeat('x',320);$edge=record(1,$longToken);$r=service([$edge],null,fn()=>['tokens'=>[['token'=>$longToken]]])->search('구조');ok($r['terms']===[$longToken]&&count($r['items'])===1);
foreach([str_repeat('a',120),str_repeat('😀',120),str_repeat('한',120)]as$validQ){$r=service([$a],null,fn()=>['tokens'=>[['token'=>'구조']]])->search($validQ);ok($r['query']===$validQ&&count($r['items'])===1);}
// Last-word fallback retains term order; invalid request has no caller limit,
// path or endpoint field passed into any collaborator.
$events=[];$s=service([record(1,'rare other')],null,fn($body)=>$body['text']==='rare other'?['tokens'=>[['token'=>'rare']]]:['tokens'=>[]],null,$events);$r=$s->search('rare other');ok($r['terms']===['rare','other']&&count($r['items'])===1&&$events===['analyzer','analyzer','loader','current']);
$events=[];$s=service([$a],null,null,null,$events);refused(fn()=>$s->search(['q'=>'구조','limit'=>100,'endpoint'=>'https://private.invalid','path'=>'/private']),DomainException::class,null);ok($events===[]);
// Current-source failure after a successful first batch cannot expose partial
// page rows; all candidates must be projected before paging/has_more.
$large=[];for($i=1;$i<=101;$i++)$large[]=record($i);$docs=[];foreach($large as$item)$docs[$item['document']['publicId']]=$item['document'];$batches=0;
$p=new Projector(static function($ids)use($docs,&$batches){if(++$batches===2)throw new RuntimeException('PRIVATE late query');$out=[];foreach($ids as$id)$out[]=$docs[$id];return$out;},fn()=>[]);
$s=new Service(fn()=>(new Snapshot())->replace($large),new Nori('https://search.example',fn()=>['tokens'=>[['token'=>'구조']]]),new Reader($p));refused(fn()=>$s->search('구조'));ok($batches===2);
// Actual native bounded source adapters -> token/index/snapshot -> service.
require_once __DIR__.'/../../wp-content/plugins/weact-core/src/NativeContentsSearchSource.php';require_once __DIR__.'/../../wp-content/plugins/weact-core/src/NativePagesSearchSource.php';require_once __DIR__.'/../../wp-content/plugins/weact-core/src/NativeSearchTokenPlan.php';
function metadata(array$map):array{$items=[];$bytes=0;$largest=0;foreach($map as$key=>$value){$items[]=['id'=>(string)(count($items)+1),'key'=>$key,'value'=>$value];$bytes+=strlen($key)+strlen($value);$largest=max($largest,strlen($value));}return ['metadata_count'=>(string)count($items),'metadata_bytes'=>(string)$bytes,'metadata_largest'=>(string)$largest,'metadata_json'=>json_encode($items,JSON_THROW_ON_ERROR)];}
$raw=['id'=>'1','public_id'=>$a['document']['publicId'],'projection_version'=>'3','kind'=>'story','publication_status'=>'published','deleted_at'=>null,'author_ref'=>'wp:7','source_published_at'=>null,'created_at'=>'2026-10-09 00:00:00','updated_at'=>'2026-10-09 01:00:00','category_code'=>'rescue','domain_title_sha'=>str_repeat('a',64),'domain_summary_sha'=>str_repeat('b',64),'domain_body_sha'=>str_repeat('c',64),'native_id'=>'12','native_type'=>'weact_story','native_status'=>'publish','native_password'=>'','native_author'=>'7','native_date'=>'2026-10-09 00:00:00','native_modified'=>'2026-10-09 01:00:00','native_slug'=>'original','native_title'=>'현재 구조 &lt;문자&gt;','native_excerpt'=>'<p>현재 요약</p>','native_body'=>'<p>현재 구조 본문</p><script>REMOVED</script>','identity_count'=>'1','owner_count'=>'1','row_oversized'=>'0','batch_oversized'=>'0']+metadata(['_weact_public_id'=>$a['document']['publicId'],'_weact_board_tab'=>'rescue','_weact_content_kind'=>'story','_weact_cms_imported'=>'1','_weact_source_published_at'=>'']);
$page=['ID'=>'30','post_type'=>'weact_page','post_status'=>'publish','post_password'=>'','post_author'=>'0','post_date'=>'2026-10-10 09:00:00','post_date_gmt'=>'2026-10-10 00:00:00','post_modified_gmt'=>'2026-10-10 01:00:00','post_name'=>'about','post_title'=>'위액트 구조 소개','post_excerpt'=>'구조 안내','post_content'=>'<p>구조 동물</p>','text_oversized'=>'0','owner_count'=>'1','metadata_oversized'=>'0','batch_oversized'=>'0']+metadata([]);
$sql=[];$reads=0;$contents=new Weact\NativeContentsSearchSource('weactnew_',static function($query)use(&$raw,&$sql,&$reads){++$reads;$sql[]=$query;return[$raw];});$pages=new Weact\NativePagesSearchSource('weactnew_',static function($query)use(&$page,&$sql){$sql[]=$query;return[$page];});
$nori=new Nori('https://search.example',fn($body)=>['tokens'=>array_map(fn($t)=>['token'=>$t],explode(' ',$body['text']))]);$tokenPlan=new Weact\NativeSearchTokenPlan($nori);$all=array_merge($contents->current([$a['document']['publicId']],$now),$pages->documents($now));$native=[];foreach($all as$d)$native[]=Record::fromPlan($tokenPlan->prepare($d));$snapshot=(new Snapshot())->replace($native);
$s=new Service(fn()=>$snapshot,$nori,new Reader(new Projector([$contents,'current'],[$pages,'documents'])));$sql=[];$r=$s->search('구조',1,'results',$now);ok(count($r['items'])===2&&count($sql)===4);ok(in_array('/?view=about',array_column($r['items'],'url'),true));ok(!str_contains(json_encode($r),'REMOVED'));
foreach($sql as$statement)ok(str_starts_with($statement,'SELECT ')&&!preg_match('/\b(?:INSERT|UPDATE|DELETE|ALTER|CREATE|DROP|FOR UPDATE|LOCK)\b/i',$statement));
$raw['native_status']='private';$r=$s->search('구조',1,'results',$now);ok(count($r['items'])===1&&$r['items'][0]['url']==='/?view=about');$page['post_status']='private';ok($s->search('구조',1,'results',$now)['items']===[]);
$raw['native_status']='publish';$page['post_status']='publish';$calls=0;$late=new Weact\NativeContentsSearchSource('weactnew_',static function()use(&$calls,$raw){$copy=$raw;if(++$calls===2)$copy['native_status']='private';return[$copy];});$s=new Service(fn()=>$snapshot,$nori,new Reader(new Projector([$late,'current'],[$pages,'documents'])));refused(fn()=>$s->search('구조',1,'results',$now));ok($calls===2);
// Private own-temp store.load is used through the same trusted zero-arg loader.
// Only fixture files are created; no product save/index writer is called.
require_once __DIR__.'/../../wp-content/plugins/weact-core/src/NativeSearchFileSnapshotStore.php';
$dir='/tmp/weact-service-'.bin2hex(random_bytes(12));mkdir($dir,0700);chmod($dir,0700);$path=$dir.'/native-search-snapshot.json';$lock=$dir.'/.native-search-snapshot.lock';
try{
 file_put_contents($path,json_encode($snapshot,JSON_UNESCAPED_UNICODE|JSON_UNESCAPED_SLASHES|JSON_THROW_ON_ERROR));chmod($path,0600);file_put_contents($lock,'');chmod($lock,0600);
 $store=new Weact\NativeSearchFileSnapshotStore($dir);$s=new Service([$store,'load'],$nori,new Reader(new Projector([$contents,'current'],[$pages,'documents'])));$before=hash_file('sha256',$path);ok(count($s->search('구조',1,'results',$now)['items'])===2&&hash_file('sha256',$path)===$before);
 file_put_contents($path,'{"private":"corrupt"}');refused(fn()=>$s->search('구조'));unlink($path);refused(fn()=>$s->search('구조'));
}finally{foreach([$path,$lock]as$p)if(is_file($p))unlink($p);rmdir($dir);}
ok(!is_dir($dir)&&!defined('ABSPATH')&&!function_exists('wp_remote_post'));
echo "Native search service assertions passed: $checks\n";
