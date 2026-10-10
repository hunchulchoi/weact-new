<?php
declare(strict_types=1);
$file=__DIR__.'/../../wp-content/plugins/weact-core/src/NativeSearchQueryPlan.php';
if(!is_file($file))throw new RuntimeException('Native search query plan missing');
require_once $file;
use Weact\NativeSearchQueryPlan as S;
use Weact\Nori;
$checks=0;
function ok(bool $value):void{++$GLOBALS['checks'];if(!$value)throw new RuntimeException('Native query plan contract failed');}
function denied(callable $call,string $type=RuntimeException::class):void{
 ++$GLOBALS['checks'];try{$call();}catch(Throwable $error){ok($error instanceof $type);ok(!preg_match('/PRIVATE|secret|https?:\/\//',$error->getMessage()));ok($error->getPrevious()===null);return;}throw new RuntimeException('Missing query plan refusal');
}
function plan($query,int $page=1,string $mode='results',?array &$calls=null,?callable $response=null):array{
 $calls=[];$analyzer=new Nori('https://search.example',static function(array $body)use(&$calls,$response){$calls[]=$body;return$response?$response($body):['tokens'=>[['token'=>'구조'],['token'=>'동물'],['token'=>'구조'],['token'=>'한']]];});
 return(new S($analyzer))->prepare($query,$page,$mode);
}
$result=plan('  구조된 동물  ',2,'results',$calls);
ok($result===['query'=>'구조된 동물','terms'=>['구조','동물'],'mode'=>'results','page'=>2,'limit'=>24,'offset'=>24]);
ok(array_column($calls,'text')===['구조된 동물','동물']);
foreach($calls as$body)ok(array_keys($body)===['tokenizer','filter','text']&&$body['tokenizer']===['type'=>'nori_tokenizer','decompound_mode'=>'discard']&&$body['filter']===['lowercase','nori_part_of_speech','nori_readingform']);
$reflection=new ReflectionClass(S::class);ok($reflection->isFinal());$methods=array_map(static fn($method)=>$method->getName(),$reflection->getMethods(ReflectionMethod::IS_PUBLIC));sort($methods);ok($methods===['__construct','prepare']);foreach($reflection->getProperties()as$property)ok($property->isPrivate());
foreach([1,2,1000]as$page){foreach(['results','suggest']as$mode){$p=plan('구조',$page,$mode);ok($p['page']===$page&&$p['limit']===($mode==='suggest'?6:24)&&$p['offset']===($mode==='suggest'?0:($page-1)*24));}}
$empty=static fn()=>['tokens'=>[]];
foreach(['TEST'=>'test','구조'=>'구조','漢字'=>'漢字','１２'=>'１２','AB12'=>'ab12']as$query=>$fallback){$p=plan($query,1,'suggest',$calls,$empty);ok($p['terms']===[$fallback]);ok(count($calls)===1);}
$p=plan('구조 TEST',1,'results',$calls,static fn($body)=>['tokens'=>$body['text']==='TEST'?[]:[['token'=>'구조'],['token'=>'동물'],['token'=>'구조']]]);ok($p['terms']===['구조','동물','test']&&count($calls)===2);
$p=plan('구조 TEST',1,'results',$calls,static fn($body)=>['tokens'=>$body['text']==='TEST'?[]:[['token'=>'test'],['token'=>'구조'],['token'=>'test']]]);ok($p['terms']===['test','구조']);
// Last-word fallback is deliberately only two-or-more Unicode letters/numbers.
foreach(['한','A','1','구조!','a-b','e'."\u{0301}",'😀😀','[gallery]','https://weact.org/']as$query){$p=plan($query,1,'results',$calls,$empty);ok($p['terms']===[]&&count($calls)===1);}
$p=plan('구조 마지막',1,'results',$calls,static fn($body)=>['tokens'=>$body['text']==='마지막'?[['token'=>'한']]:[['token'=>'첫번째']]]);ok($p['terms']===['첫번째','마지막']);
$p=plan('구조 마지막',1,'results',$calls,static fn($body)=>['tokens'=>$body['text']==='마지막'?[['token'=>'분석됨']]:[['token'=>'첫번째']]]);ok($p['terms']===['첫번째']);
$p=plan('  구조'."\u{00a0}".'동물'."\u{2003}".'  ',1,'results',$calls);ok($p['query']==='구조 동물'&&$calls[0]['text']==='구조 동물');
foreach([str_repeat('가',120),str_repeat('😀',120)]as$query)ok(plan($query)['query']===$query);
ok(plan(' <tag> https://weact.org/ ')[ 'query']==='<tag> https://weact.org/');
function invalid($query,int $page=1,string $mode='results'):void{
 $calls=0;$s=new S(new Nori('https://search.example',static function()use(&$calls){$calls++;return['tokens'=>[]];}));denied(fn()=>$s->prepare($query,$page,$mode),DomainException::class);ok($calls===0);
}
foreach([null,1,1.0,true,[],new stdClass,'','   ',"\xff",str_repeat('x',121),str_repeat('😀',121),str_repeat(' ',481)]as$bad)invalid($bad);
foreach(["\0","\x01","\t","\n","\r","\x1f","\x7f"]as$control)invalid('앞'.$control.'뒤');
foreach([0,-1,1001,PHP_INT_MAX]as$page)invalid('구조',$page);
foreach(['','RESULTS','prefix','__proto__']as$mode)invalid('구조',1,$mode);
$tokens=[];for($i=0;$i<32;$i++)$tokens[]=['token'=>'t'.$i];
$p=plan('구조!',1,'results',$calls,static fn()=>['tokens'=>array_merge($tokens,$tokens)]);ok(count($p['terms'])===32&&$p['terms']===array_column($tokens,'token'));
$tooMany=$tokens;$tooMany[]=['token'=>'t32'];denied(fn()=>plan('구조!',1,'results',$calls,static fn()=>['tokens'=>$tooMany]),DomainException::class);
denied(fn()=>plan('구조 마지막',1,'results',$calls,static fn($body)=>['tokens'=>$body['text']==='마지막'?[]:$tokens]),DomainException::class);
$p=plan('구조 마지막',1,'results',$calls,static fn($body)=>['tokens'=>$body['text']==='마지막'?[]:array_merge(array_slice($tokens,0,31),[['token'=>'마지막']] )]);ok(count($p['terms'])===32&&end($p['terms'])==='마지막');
$p=plan('숫자!',1,'results',$calls,static fn()=>['tokens'=>[['token'=>'12'],['token'=>'012'],['token'=>'12']]]);ok($p['terms']===['12','012']);
foreach([[],false,'PRIVATE',new stdClass,['tokens'=>'bad'],['error'=>null,'tokens'=>[['token'=>'구조']]],['tokens'=>[['token'=>"\xff"]]],['tokens'=>[['token'=>'two words']]],['tokens'=>[['token'=>str_repeat('x',321)]]]]as$response)denied(fn()=>plan('구조',1,'results',$calls,static fn()=>$response));
foreach([1,2]as$failAt){$count=0;$nori=new Nori('https://search.example',static function()use(&$count,$failAt){if(++$count===$failAt)throw new DomainException('PRIVATE analyzer secret');return['tokens'=>[['token'=>'첫번째']]];});denied(fn()=>(new S($nori))->prepare('구조 마지막'));ok($count===$failAt);}
// Differential preparation against actual CmsSearch up to its query boundary.
// No WP runtime or Relevanssi index is started; captured arguments are a probe.
require_once __DIR__.'/../../wp-content/plugins/weact-core/src/CmsSearch.php';
class QueryBoundary extends RuntimeException{}
class WP_Query{public function parse_query(array $args):void{$GLOBALS['capturedQuery']=$args;throw new QueryBoundary('query boundary');}}
function relevanssi_do_query($query):void{throw new RuntimeException('Index must not execute');}
eval('namespace Weact; final class Cms {public const TYPES=["weact_page","weact_story"];}');
foreach([['구조!',[],3,'results'],['구조 마지막',['구조','구조'],4,'results'],['TEST',[],1000,'suggest'],['구조 동물',['구조','동물','구조'],1,'suggest']]as[$query,$tokens,$page,$mode]){
 $response=static fn($body)=>['tokens'=>array_map(static fn($token)=>['token'=>$token],$body['text']==='마지막'?[]:$tokens)];
 $p=plan($query,$page,$mode,$calls,$response);$legacy=new Weact\CmsSearch(new Nori('https://search.example',$response));
 try{$legacyResult=$legacy->search($query,$page,$mode);ok($p['terms']===[]&&$legacyResult['terms']===[]&&$legacyResult['query']===$p['query']&&$legacyResult['page']===$p['page']);}
 catch(QueryBoundary $boundary){$args=$GLOBALS['capturedQuery'];ok($args['s']===implode(' ',$p['terms'])&&$args['posts_per_page']===$p['limit']);ok(($args['paged']-1)*$args['posts_per_page']===$p['offset']);}
}
ok(!function_exists('wp_remote_post')&&!function_exists('get_post')&&!defined('ABSPATH'));
echo "Native search query plan assertions passed: $checks\n";
