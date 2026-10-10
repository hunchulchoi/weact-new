<?php
declare(strict_types=1);
$file=__DIR__.'/../../wp-content/plugins/weact-core/src/NativeSearchTokenPlan.php';
if(!is_file($file))throw new RuntimeException('Native search token plan missing');
require_once $file;
use Weact\NativeSearchTokenPlan as S;
use Weact\Nori;
$checks=0;
function ok(bool $value):void{++$GLOBALS['checks'];if(!$value)throw new RuntimeException('Native token plan contract failed');}
function denied(callable $call):void{++$GLOBALS['checks'];try{$call();}catch(Throwable $error){ok($error instanceof RuntimeException||$error instanceof DomainException);ok(!preg_match('/PRIVATE|SELECT|secret|password|https?:\/\//',$error->getMessage()));ok($error->getPrevious()===null);return;}throw new RuntimeException('Missing safe token plan refusal');}
function redigest(array $document):array{unset($document['digest']);$document['digest']=hash('sha256',json_encode($document,JSON_UNESCAPED_UNICODE|JSON_UNESCAPED_SLASHES|JSON_THROW_ON_ERROR));return$document;}
function pageDocument(string $page='about'):array{return redigest(['id'=>'page:'.$page,'page'=>$page,'label'=>'위액트 안내','title'=>'위액트 소개','summary'=>'활동 안내','bodyText'=>'동물 구조 이야기','url'=>'/?view='.$page,'publishedAt'=>null,'modifiedAt'=>'2026-10-10T01:00:00Z','snapshotDigest'=>str_repeat('a',64)]);}
function contentDocument(string $category='rescue'):array{
 $labels=['rescue'=>'구조 소식','animal_updates'=>'구조 동물 소식','press'=>'언론 보도','notice'=>'공지사항','report'=>'활동 보고'];$uuid='12345678-1234-4234-8234-123456789abc';
 return redigest(['id'=>'content:'.$uuid,'publicId'=>$uuid,'projectionVersion'=>3,'kind'=>in_array($category,['notice','report'],true)?$category:'story','category'=>$category,'label'=>$labels[$category],'title'=>'구조 소식 안내','summary'=>'치료와 입양 소식','bodyText'=>'동물 구조 이야기','url'=>'/?content='.$uuid,'publishedAt'=>null,'modifiedAt'=>'2026-10-10T01:00:00Z','sourceIdentity'=>['board'=>16,'idx'=>70],'snapshotDigest'=>str_repeat('b',64)]);
}
$calls=[];$analyzer=new Nori('https://search.example',static function(array $body)use(&$calls):array{$calls[]=$body;return['tokens'=>[['token'=>'구조'],['token'=>'동물'],['token'=>'구조']]];});
$document=pageDocument();$result=(new S($analyzer))->prepare($document);
ok(array_keys($result)===['document','sourceDigest','snapshotDigest','titleTokens','summaryTokens','bodyTokens','planDigest']);
ok($result['document']===$document&&$result['sourceDigest']===$document['digest']&&$result['snapshotDigest']===$document['snapshotDigest']);
ok($result['titleTokens']==='구조 동물 구조'&&$result['summaryTokens']==='구조 동물 구조'&&$result['bodyTokens']==='구조 동물 구조');
ok(array_column($calls,'text')===[$document['title'],$document['summary'],$document['bodyText'].' '.$document['label']]);
$withoutDigest=$result;unset($withoutDigest['planDigest']);ok($result['planDigest']===hash('sha256',json_encode($withoutDigest,JSON_UNESCAPED_UNICODE|JSON_UNESCAPED_SLASHES|JSON_THROW_ON_ERROR)));
foreach($calls as$call)ok($call['tokenizer']===['type'=>'nori_tokenizer','decompound_mode'=>'discard']&&$call['filter']===['lowercase','nori_part_of_speech','nori_readingform']);
$reflection=new ReflectionClass(S::class);ok($reflection->isFinal());$methods=array_map(static fn($method)=>$method->getName(),$reflection->getMethods(ReflectionMethod::IS_PUBLIC));sort($methods);ok($methods===['__construct','prepare']);foreach($reflection->getProperties()as$property)ok($property->isPrivate());
function recordingPlan(array $document,?array &$calls=null):array{
 $calls=[];$nori=new Nori('https://search.example',static function(array$body)use(&$calls):array{$calls[]=$body;return['tokens'=>[['token'=>'첫번째'],['token'=>'두번째'],['token'=>'첫번째'],['token'=>'한']]];});return(new S($nori))->prepare($document);
}
foreach(['about','volunteer','donate','stories']as$page){$doc=pageDocument($page);$calls=[];$plan=recordingPlan($doc,$calls);ok($plan['document']===$doc&&$plan['document']['publishedAt']===null);ok(!isset($plan['document']['publicId'])&&!isset($plan['document']['version']));ok($plan['titleTokens']==='첫번째 두번째 첫번째');}
foreach(['rescue','animal_updates','press','notice','report']as$category){$doc=contentDocument($category);$calls=[];$plan=recordingPlan($doc,$calls);ok($plan['document']===$doc&&$calls[2]['text']===$doc['bodyText'].' '.$doc['label']);ok($plan['sourceDigest']===$doc['digest']);}
$doc=contentDocument();$doc['sourceIdentity']=null;$doc['projectionVersion']=9007199254740991;$doc['publishedAt']='0001-01-01T00:00:00.100000Z';$doc['modifiedAt']='2024-02-29T23:59:59.000001Z';$doc=redigest($doc);ok(recordingPlan($doc)['document']===$doc);
$doc=pageDocument();$doc['publishedAt']='0001-01-01T00:00:00Z';$doc=redigest($doc);ok(recordingPlan($doc)['document']===$doc);
// Plain source text is never interpreted as HTML, decoded or rewritten again.
$doc=pageDocument();$doc['title']='문자 <tag> &amp; & 소개';$doc['summary']='https://private.internal/path 또는 <?php';$doc['bodyText']='[gallery] 원문 e'."\u{0301}".' 텍스트';$doc=redigest($doc);$plan=recordingPlan($doc,$calls);ok($plan['document']===$doc&&array_column($calls,'text')===[$doc['title'],$doc['summary'],$doc['bodyText'].' '.$doc['label']]);
// Empty excerpt/body use no analyzer request for excerpt; body still has label.
$doc=pageDocument();$doc['summary']='';$doc['bodyText']='';$doc=redigest($doc);$plan=recordingPlan($doc,$calls);ok($plan['summaryTokens']===''&&array_column($calls,'text')===[$doc['title'],$doc['label']]);
$emptyAnalyzer=new Nori('https://search.example',static fn()=>['tokens'=>[]]);$plan=(new S($emptyAnalyzer))->prepare(pageDocument());ok($plan['titleTokens']===''&&$plan['summaryTokens']===''&&$plan['bodyTokens']==='');
// Mirror documentTokens byte chunks and its strict >12000 space threshold.
foreach([12000,12001,18000]as$space){$doc=pageDocument();$doc['bodyText']=str_repeat('x',$space).' '.str_repeat('y',25000);$doc=redigest($doc);recordingPlan($doc,$calls);$bodyCalls=array_slice(array_column($calls,'text'),2);ok(strlen($bodyCalls[0])===($space>12000?$space:24000));ok(str_replace(' ','',implode('',$bodyCalls))===str_replace(' ','',$doc['bodyText'].' '.$doc['label']));foreach($bodyCalls as$text)ok(strlen($text)<=24000&&mb_check_encoding($text,'UTF-8'));}
$doc=pageDocument();$doc['bodyText']=str_repeat('가',8001).'終';$doc=redigest($doc);recordingPlan($doc,$calls);$bodyCalls=array_slice(array_column($calls,'text'),2);ok(strlen($bodyCalls[0])===24000&&implode('',$bodyCalls)===$doc['bodyText'].' '.$doc['label']);
// Invalid shape/integrity is rejected before contacting even the trusted Nori.
function invalidDocument(array $document):void{$calls=0;$nori=new Nori('https://search.example',static function()use(&$calls){$calls++;return['tokens'=>[['token'=>'정상']]];});denied(fn()=>(new S($nori))->prepare($document));ok($calls===0);}
foreach(['id'=>'wp:12','page'=>'privacy','label'=>'fake','url'=>'https://private.internal/','modifiedAt'=>'2026-02-30T00:00:00Z','publishedAt'=>'2026-10-10T00:00:00+00:00','snapshotDigest'=>'sha256:'.str_repeat('a',64)]as$key=>$value){$bad=pageDocument();$bad[$key]=$value;invalidDocument(redigest($bad));}
$bad=pageDocument();$bad['digest']=str_repeat('0',64);invalidDocument($bad);
foreach([str_repeat('A',64),'sha256:'.str_repeat('a',64),null,1]as$value){$bad=pageDocument();$bad['digest']=$value;invalidDocument($bad);}
$bad=pageDocument();$bad['bodyText']='변경된 원문';invalidDocument($bad);
$bad=pageDocument();$bad['title']='';invalidDocument(redigest($bad));
foreach(['title','summary','bodyText']as$key){foreach([null,1,[],"\xff",' leading','trailing ','two  spaces',"line\nfeed","tab\tvalue","bad\0control","bad\x7f"]as$value){$bad=contentDocument();$bad[$key]=$value;invalidDocument(mb_check_encoding(is_string($value)?$value:'','UTF-8')?redigest($bad):$bad);}}
foreach(['title','summary','bodyText','url','snapshotDigest']as$key){$bad=pageDocument();unset($bad[$key]);invalidDocument($bad);}
foreach(['html','body_html','version','nativeId','source_url','__proto__']as$key){$bad=pageDocument();$bad[$key]='PRIVATE';invalidDocument(redigest($bad));}
$bad=array_reverse(pageDocument(),true);invalidDocument($bad);
foreach(['title'=>str_repeat('x',1201),'summary'=>str_repeat('x',65537),'bodyText'=>str_repeat('x',262144)]as$key=>$value){$bad=pageDocument();$bad[$key]=$value;invalidDocument(redigest($bad));}
foreach(['publicId'=>'ABCDEFAB-1234-4234-8234-123456789abc','projectionVersion'=>'3','kind'=>'report','category'=>'unknown','label'=>'조작','url'=>'/?content=foreign','id'=>'content:foreign','sourceIdentity'=>['board'=>999,'idx'=>1]]as$key=>$value){$bad=contentDocument();$bad[$key]=$value;invalidDocument(redigest($bad));}
foreach([0,-1,1.0,true,9007199254740992]as$value){$bad=contentDocument();$bad['projectionVersion']=$value;invalidDocument(redigest($bad));}
foreach([['board'=>16,'idx'=>'1'],['board'=>16,'idx'=>0],['idx'=>1,'board'=>16],['board'=>16,'idx'=>1,'url'=>'PRIVATE'],false]as$value){$bad=contentDocument();$bad['sourceIdentity']=$value;invalidDocument(redigest($bad));}
foreach(['0000-01-01T00:00:00Z','2023-02-29T00:00:00Z','2024-02-29T24:00:00Z','2024-02-29T00:00:60Z','2024-02-29T00:00:00.1Z','2024-02-29T00:00:00.0000000Z']as$value){$bad=contentDocument();$bad['modifiedAt']=$value;invalidDocument(redigest($bad));}
// Nori failure in any later field must not produce a partial successful plan.
foreach([1,2,3]as$failAt){$calls=0;$nori=new Nori('https://search.example',static function()use(&$calls,$failAt){if(++$calls===$failAt)throw new RuntimeException('PRIVATE analyzer secret');return['tokens'=>[['token'=>'정상']]];});denied(fn()=>(new S($nori))->prepare(pageDocument()));ok($calls===$failAt);}
foreach([[],['tokens'=>'partial'],['tokens'=>[['token'=>[]]]],['tokens'=>[['token'=>"bad\0token"]]],['tokens'=>[['token'=>'two words']]],['tokens'=>[['token'=>"\xff"]]],['tokens'=>[['token'=>str_repeat('a',321)]]],['tokens'=>array_fill(0,12001,['token'=>'정상'])]]as$response){$nori=new Nori('https://search.example',static fn()=>$response);denied(fn()=>(new S($nori))->prepare(pageDocument()));}
// Root's separate CP197 Nori response guard composes with this planner: even a
// valid token list beside error, or malformed transport shape, cannot succeed.
foreach([['error'=>null,'tokens'=>[]],['error'=>'PRIVATE analyzer','tokens'=>[['token'=>'정상']]],false,'PRIVATE response',new stdClass]as$response){$nori=new Nori('https://search.example',static fn()=>$response);denied(fn()=>(new S($nori))->prepare(pageDocument()));}
$calls=0;$nori=new Nori('https://search.example',static function()use(&$calls){return++$calls===2?['error'=>null,'tokens'=>[['token'=>'정상']]]:['tokens'=>[['token'=>'정상']]];});denied(fn()=>(new S($nori))->prepare(pageDocument()));ok($calls===2);
$nori=new Nori('https://search.example',static fn()=>['tokens'=>array_fill(0,12000,['token'=>str_repeat('x',320)])]);denied(fn()=>(new S($nori))->prepare(pageDocument()));
// Exact 1 MiB across fields includes each intra-field separator, not just tokens.
foreach([192,193]as$lastLength){$call=0;$nori=new Nori('https://search.example',static function()use(&$call,$lastLength){if(++$call<3)return['tokens'=>array_fill(0,1024,['token'=>str_repeat('x',320)])];$tokens=array_fill(0,1218,['token'=>str_repeat('x',320)]);$tokens[]=['token'=>str_repeat('x',$lastLength)];return['tokens'=>$tokens];});if($lastLength===192){$atLimit=(new S($nori))->prepare(pageDocument());ok(strlen($atLimit['titleTokens'].$atLimit['summaryTokens'].$atLimit['bodyTokens'])===1048576);}else denied(fn()=>(new S($nori))->prepare(pageDocument()));}
$calls=[];$doc=pageDocument();$doc['summary']="안내\t요약";$doc['bodyText']="구조\t입양\n동물\r\n이야기";$doc=redigest($doc);$plan=recordingPlan($doc,$calls);ok($plan['document']===$doc&&array_column($calls,'text')===[$doc['title'],'안내 요약','구조 입양 동물 이야기 위액트 안내']);
$doc=pageDocument();$doc['bodyText']=str_repeat("구조\t입양\n",3000);$doc=redigest($doc);recordingPlan($doc,$calls);foreach(array_slice($calls,2)as$call)ok(strlen($call['text'])<=24000&&mb_check_encoding($call['text'],'UTF-8')&&!preg_match('/[\t\r\n]/',$call['text']));
foreach(["\0","\x08","\x0b","\x0c","\x0e","\x1f","\x7f"]as$control){$bad=pageDocument();$bad['bodyText']='앞'.$control.'뒤';invalidDocument(redigest($bad));}
$bad=pageDocument();$bad['publishedAt']='2026-10-10T00:00:00.000000Z';invalidDocument(redigest($bad));
// A source-produced DTO follows exactly the same validation path. No WP runtime,
// raw rows or metadata are ever passed to the planner itself.
require_once __DIR__.'/../../wp-content/plugins/weact-core/src/NativePagesSearchSource.php';
require_once __DIR__.'/../../wp-content/plugins/weact-core/src/NativeContentsSearchSource.php';
function nativeMetadata(array $values):array{$meta=[];$bytes=0;$largest=0;foreach($values as$key=>$value){$meta[]=['id'=>(string)(count($meta)+1),'key'=>$key,'value'=>$value];$bytes+=strlen($key)+strlen($value);$largest=max($largest,strlen($value));}return['metadata_count'=>(string)count($meta),'metadata_bytes'=>(string)$bytes,'metadata_largest'=>(string)$largest,'metadata_json'=>json_encode($meta,JSON_THROW_ON_ERROR)];}
$pageRaw=['ID'=>'12','post_type'=>'weact_page','post_status'=>'publish','post_password'=>'','post_author'=>'0','post_date'=>'2026-10-10 09:00:00','post_date_gmt'=>'2026-10-10 00:00:00','post_modified_gmt'=>'2026-10-10 01:00:00','post_name'=>'about','post_title'=>'문자 &lt;tag&gt; &amp;amp;','post_excerpt'=>'<p>위액트 소개</p>','post_content'=>'<p>구조 이야기</p><table><tr><td>동물</td><td>입양</td></tr></table>','text_oversized'=>'0','owner_count'=>'1']+nativeMetadata(['_weact_cms_imported'=>'1','_weact_source_published_at'=>''])+['metadata_oversized'=>'0','batch_oversized'=>'0'];
$now=new DateTimeImmutable('2026-10-11T00:00:00Z');$read=0;$source=new Weact\NativePagesSearchSource('weactnew_',static function()use($pageRaw,&$read){$read++;return[$pageRaw];});$actualPage=$source->documents($now)[0];$plan=recordingPlan($actualPage,$calls);ok($read===2&&$plan['document']===$actualPage&&$plan['document']['publishedAt']===null);ok($calls[0]['text']==='문자 <tag> &amp;'&&$calls[2]['text']==='구조 이야기 동물 입양 위액트 안내');
$uuid='12345678-1234-4234-8234-123456789abc';$contentRaw=['id'=>'1','public_id'=>$uuid,'projection_version'=>'3','kind'=>'story','publication_status'=>'published','deleted_at'=>null,'author_ref'=>'wp:7','source_published_at'=>null,'created_at'=>'2026-10-09 00:00:00.000001','updated_at'=>'2026-10-09 01:00:00.000001','category_code'=>'rescue','domain_title_sha'=>str_repeat('a',64),'domain_summary_sha'=>str_repeat('b',64),'domain_body_sha'=>str_repeat('c',64),'native_id'=>'12','native_type'=>'weact_story','native_status'=>'publish','native_password'=>'','native_author'=>'7','native_date'=>'2026-10-09 00:00:00','native_modified'=>'2026-10-09 01:00:00.000001','native_slug'=>'original','native_title'=>'한국어 구조 글','native_excerpt'=>'<p>안내 &amp; 소식</p>','native_body'=>'<p>구조 소식</p><table><tr><td>동물</td><td>입양</td></tr></table>','identity_count'=>'1','owner_count'=>'1']+nativeMetadata(['_weact_public_id'=>$uuid,'_weact_board_tab'=>'rescue','_weact_cms_imported'=>'1','_weact_source_published_at'=>'','_weact_source_url'=>'https://weactkorea.org/base/board/act_read.php?com_board_basic=read_form&com_board_idx=70&com_board_id=16'])+['row_oversized'=>'0','batch_oversized'=>'0'];
$read=0;$source=new Weact\NativeContentsSearchSource('weactnew_',static function()use($contentRaw,&$read){$read++;return[$contentRaw];});$actualContent=$source->batch(0,2,$now)['documents'][0];$plan=recordingPlan($actualContent,$calls);ok($read===2&&$plan['document']===$actualContent&&$plan['document']['publishedAt']===null&&$plan['document']['projectionVersion']===3);ok($plan['document']['sourceIdentity']===['board'=>16,'idx'=>70]&&$plan['document']['modifiedAt']==='2026-10-09T01:00:00.000001Z');ok($calls[2]['text']==='구조 소식 동물 입양 구조 소식');
// Identical trusted analyzer results are deterministic, not a publication grant.
$again=recordingPlan($actualContent,$calls);ok($again===$plan);
$changed=$actualContent;$changed['projectionVersion']=4;$changed=redigest($changed);$updated=recordingPlan($changed,$calls);ok($updated['sourceDigest']!==$plan['sourceDigest']&&$updated['planDigest']!==$plan['planDigest']);
ok(!function_exists('wp_remote_post')&&!function_exists('wp_json_encode'));
ok(!defined('ABSPATH')&&!class_exists('WP_Post')&&!function_exists('get_post'));
echo "Native search token plan assertions passed: $checks\n";
