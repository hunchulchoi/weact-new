<?php
declare(strict_types=1);
namespace Weact {
 // Actual native handle/options, synthetic exec only. Nothing opens a socket.
 function curl_init(?string $url=null):\CurlHandle|false{$GLOBALS['curlModel']['inits'][]=$url;$fault=$GLOBALS['curlModel']['fault']??'';if($fault==='initThrow')throw new \RuntimeException('PRIVATE curl init');if($fault==='initFalse')return false;return \curl_init();}
 function curl_setopt_array(\CurlHandle $handle,array $options):bool{$GLOBALS['curlModel']['options']=$options;if(($GLOBALS['curlModel']['fault']??'')==='setThrow')throw new \RuntimeException('PRIVATE curl options');if(($GLOBALS['curlModel']['fault']??'')==='setFalse')return false;return \curl_setopt_array($handle,$options);}
 function curl_exec(\CurlHandle $handle):bool{$fault=$GLOBALS['curlModel']['fault']??'';if($fault==='execThrow')throw new \RuntimeException('PRIVATE network error');if($fault==='execFalse')return false;$raw=$GLOBALS['curlModel']['raw']??'{"tokens":[]}';$GLOBALS['curlModel']['options'][CURLOPT_WRITEFUNCTION]($handle,$raw);return true;}
 function curl_errno(\CurlHandle $handle):int{if(($GLOBALS['curlModel']['fault']??'')==='errnoThrow')throw new \RuntimeException('PRIVATE errno');return($GLOBALS['curlModel']['fault']??'')==='errno'?7:0;}
 function curl_getinfo(\CurlHandle $handle,?int $option=null):mixed{if(($GLOBALS['curlModel']['fault']??'')==='infoThrow')throw new \RuntimeException('PRIVATE info');return$option===CURLINFO_RESPONSE_CODE?($GLOBALS['curlModel']['status']??200):($GLOBALS['curlModel']['contentType']??'application/json');}
 function curl_close(\CurlHandle $handle):void{$GLOBALS['curlModel']['closes']=($GLOBALS['curlModel']['closes']??0)+1;\curl_close($handle);}
}
namespace {
$file=__DIR__.'/../../wp-content/plugins/weact-core/src/NativeNoriTransport.php';
if(!is_file($file))throw new RuntimeException('Native Nori transport missing');require_once $file;
use Weact\NativeNoriTransport as S;
$checks=0;function ok(bool$value):void{++$GLOBALS['checks'];if(!$value)throw new RuntimeException('Native analyzer transport contract failed');}
function denied(callable$call):void{++$GLOBALS['checks'];try{$call();}catch(Throwable$error){ok($error instanceof RuntimeException||$error instanceof DomainException);ok(!preg_match('/PRIVATE|secret|password|https?:\/\/|opensearch-nori/',$error->getMessage()));ok($error->getPrevious()===null);return;}throw new RuntimeException('Missing safe analyzer refusal');}
function body(string$text='구조된 동물'):array{return['tokenizer'=>['type'=>'nori_tokenizer','decompound_mode'=>'discard'],'filter'=>['lowercase','nori_part_of_speech','nori_readingform'],'text'=>$text];}
$wireCalls=[];$wire=static function(string$url,array$options)use(&$wireCalls):array{$wireCalls[]=[$url,$options];$raw='{"tokens":[{"token":"구조"},{"token":"동물"}]}';ok($options[CURLOPT_WRITEFUNCTION](null,$raw)===strlen($raw));return['status'=>200,'contentType'=>'application/json'];};
$transport=new S('https://search.example',$wire);ok($transport(body())===['tokens'=>[['token'=>'구조'],['token'=>'동물']]]);ok(count($wireCalls)===1&&$wireCalls[0][0]==='https://search.example/_analyze');
$options=$wireCalls[0][1];ok($options[CURLOPT_POST]===true&&json_decode($options[CURLOPT_POSTFIELDS],true,32,JSON_THROW_ON_ERROR)===body());
ok($options[CURLOPT_HTTPHEADER]===['Content-Type: application/json','Accept: application/json','Expect:']);
ok($options[CURLOPT_FOLLOWLOCATION]===false&&$options[CURLOPT_MAXREDIRS]===0&&$options[CURLOPT_PROTOCOLS]===CURLPROTO_HTTPS&&$options[CURLOPT_REDIR_PROTOCOLS]===CURLPROTO_HTTPS);
ok($options[CURLOPT_SSL_VERIFYPEER]===true&&$options[CURLOPT_SSL_VERIFYHOST]===2&&$options[CURLOPT_NOSIGNAL]===true);
ok(is_int($options[CURLOPT_TIMEOUT_MS])&&$options[CURLOPT_TIMEOUT_MS]>=1&&$options[CURLOPT_TIMEOUT_MS]<=3000&&$options[CURLOPT_CONNECTTIMEOUT_MS]===$options[CURLOPT_TIMEOUT_MS]);
ok($options[CURLOPT_RETURNTRANSFER]===false&&$options[CURLOPT_HEADER]===false&&$options[CURLOPT_ACCEPT_ENCODING]==='identity'&&$options[CURLOPT_HTTP_CONTENT_DECODING]===false);
ok(!isset($options[CURLOPT_CUSTOMREQUEST],$options[CURLOPT_USERPWD],$options[CURLOPT_HTTPAUTH]));
function synthetic(string $raw,?array $receipt=null,?array &$captured=null):S{
 $captured=[];return new S('https://search.example',static function(string$url,array$options)use($raw,$receipt,&$captured){$captured=[$url,$options];$options[CURLOPT_WRITEFUNCTION](null,$raw);return$receipt??['status'=>200,'contentType'=>'application/json'];});
}
foreach(['https://search.example:9200','https://localhost','https://127.0.0.1','https://[::1]']as$origin){$seen='';$s=new S($origin,static function($url,$options)use(&$seen){$seen=$url;$options[CURLOPT_WRITEFUNCTION](null,'{"tokens":[]}');return['status'=>200,'contentType'=>'application/json'];});ok($s(body())===['tokens'=>[]]&&$seen===$origin.'/_analyze');}
foreach(['','http://opensearch-nori:9200','http://elsewhere:9200','file:///tmp/PRIVATE','ftp://host','HTTPS://search.example','https://SEARCH.example','https://search.example/','https://search.example/_analyze','https://user:secret@search.example','https://search.example?x=1','https://search.example#fragment','https://search.example:443','https://search.example:09200','https://search.example:0','https://search.example:65536','https://search.example./','https://bad_host','https://-bad.example','https://bad-.example','https://'.str_repeat('a',64).'.example','https://검색.example',"https://search.example\n",'https://search.example\\path']as$origin){denied(fn()=>new S($origin,$wire));}
foreach(['http://elsewhere:9200','http://opensearch-nori','http://opensearch-nori:9200/','http://opensearch-nori:9200?x=1','http://user:secret@opensearch-nori:9200','HTTP://opensearch-nori:9200']as$origin)denied(fn()=>new S($origin,$wire,true));
$httpCalls=[];$stage=new S('http://opensearch-nori:9200',static function($url,$options)use(&$httpCalls){$httpCalls=[$url,$options];$options[CURLOPT_WRITEFUNCTION](null,'{"tokens":[]}');return['status'=>200,'contentType'=>'application/json'];},true);ok($stage(body())===['tokens'=>[]]&&$httpCalls[0]==='http://opensearch-nori:9200/_analyze');ok($httpCalls[1][CURLOPT_PROTOCOLS]===CURLPROTO_HTTP&&$httpCalls[1][CURLOPT_REDIR_PROTOCOLS]===CURLPROTO_HTTP&&$httpCalls[1][CURLOPT_FOLLOWLOCATION]===false);
// Invalid Nori request grammar never reaches the wire.
function invalidBody(array $input):void{$calls=0;$s=new S('https://search.example',static function()use(&$calls){$calls++;return['status'=>200,'contentType'=>'application/json'];});denied(fn()=>$s($input));ok($calls===0);}
foreach(['tokenizer','filter','text']as$key){$bad=body();unset($bad[$key]);invalidBody($bad);}
foreach(['url','index','operation','query','headers','Authorization','__proto__']as$key){$bad=body();$bad[$key]='PRIVATE';invalidBody($bad);}
foreach([['type'=>'standard'],['type'=>'nori_tokenizer','decompound_mode'=>'mixed'],['decompound_mode'=>'discard','type'=>'nori_tokenizer'],['type'=>'nori_tokenizer','decompound_mode'=>'discard','user_dictionary'=>'PRIVATE']]as$value){$bad=body();$bad['tokenizer']=$value;invalidBody($bad);}
foreach([[],['lowercase'],['nori_part_of_speech','lowercase','nori_readingform'],'lowercase',null]as$value){$bad=body();$bad['filter']=$value;invalidBody($bad);}
foreach([null,[],1,"\xff",str_repeat('x',32769),"bad\0text","bad\x08text","bad\x0btext","bad\x0ctext","bad\x0etext","bad\x7ftext"]as$value){$bad=body();$bad['text']=$value;invalidBody($bad);}
foreach(['',"구조\t동물\r\n입양",str_repeat('x',32768)]as$text){$s=synthetic('{"tokens":[]}',$receipt=null,$captured);ok($s(body($text))===['tokens'=>[]]);ok(json_decode($captured[1][CURLOPT_POSTFIELDS],true)['text']===$text);}
// Whole streamed response is required; no status/body detail is emitted on error.
foreach([0,201,204,301,302,307,400,401,403,429,500,503,'200',200.0]as$status){$s=synthetic('{"tokens":[]}',['status'=>$status,'contentType'=>'application/json']);denied(fn()=>$s(body()));}
foreach(['text/html','text/plain','application/json; charset=latin1','application/json; invalid=private',"application/json;\ncharset=utf-8","application/json;\rcharset=utf-8","application/json;\x0bcharset=utf-8",'',null]as$contentType){$s=synthetic('{"tokens":[]}',['status'=>200,'contentType'=>$contentType]);denied(fn()=>$s(body()));}
foreach(['application/json','application/json; charset=UTF-8','APPLICATION/JSON;charset=utf-8']as$contentType){$s=synthetic('{"tokens":[]}',['status'=>200,'contentType'=>$contentType]);ok($s(body())===['tokens'=>[]]);}
foreach([[],['status'=>200],['status'=>200,'contentType'=>'application/json','body'=>'PRIVATE']]as$receipt){$s=synthetic('{"tokens":[]}',$receipt);denied(fn()=>$s(body()));}
$broken=new S('https://search.example',static function(){throw new RuntimeException('PRIVATE secret password');});denied(fn()=>$broken(body()));
foreach(['','PRIVATE broken JSON',"\xff",'[]','null','false','{"tokens":null}','{"tokens":{}}','{"tokens":"bad"}','{"error":null,"tokens":[]}','{"error":"PRIVATE","tokens":[{"token":"정상"}]}','{"tokens":[{}]}','{"tokens":[null]}','{"tokens":[{"token":1}]}','{"tokens":[{"token":[]}]}','{"tokens":[{"token":"two words"}]}','{"tokens":[{"token":"x\\u0000y"}]}']as$raw){$s=synthetic($raw);denied(fn()=>$s(body()));}
foreach(['{"tokens":[],"tokens":[]}','{"tokens":[],"toke\\u006es":[]}','{"tokens":[{"token":"정상","token":"다름"}]}','{"tokens":[{"token":"정상","to\\u006ben":"다름"}]}','{"tokens":[],"extra":{"key":1,"k\\u0065y":2}}']as$raw){$s=synthetic($raw);denied(fn()=>$s(body()));}
$valid=['tokens'=>[['token'=>'구조','start_offset'=>0,'end_offset'=>2,'type'=>'word','position'=>0],['token'=>'동물','type'=>'a "token": "b" literal']]];$s=synthetic(json_encode($valid,JSON_THROW_ON_ERROR));ok($s(body())===$valid);
$tooMany=json_encode(['tokens'=>array_fill(0,12001,['token'=>'정상'])],JSON_THROW_ON_ERROR);$s=synthetic($tooMany);denied(fn()=>$s(body()));
$tooLong=json_encode(['tokens'=>[['token'=>str_repeat('x',321)]]],JSON_THROW_ON_ERROR);$s=synthetic($tooLong);denied(fn()=>$s(body()));
$deep='{"tokens":[],"extra":'.str_repeat('[',33).'0'.str_repeat(']',33).'}';$s=synthetic($deep);denied(fn()=>$s(body()));
// Cap is measured on wire bytes, including whitespace, before JSON parsing.
$base='{"tokens":[]}';$atCap=$base.str_repeat(' ',2097152-strlen($base));$s=synthetic($atCap);ok($s(body())===['tokens'=>[]]);$s=synthetic($atCap.' ');denied(fn()=>$s(body()));
$s=new S('https://search.example',static function($url,$options){$write=$options[CURLOPT_WRITEFUNCTION];ok($write(null,'{"tokens":')===10);ok($write(null,'[]}')===3);return['status'=>200,'contentType'=>'application/json'];});ok($s(body())===['tokens'=>[]]);
$s=new S('https://search.example',static function($url,$options){$write=$options[CURLOPT_WRITEFUNCTION];ok($write(null,str_repeat(' ',2097152))===2097152);ok($write(null,'x')===0);ok($write(null,'{"tokens":[]}')===0);return['status'=>200,'contentType'=>'application/json'];});denied(fn()=>$s(body()));
$s=new S('https://search.example',static function($url,$options){$header=$options[CURLOPT_HEADERFUNCTION];ok($header(null,str_repeat('h',16384))===16384);ok($header(null,'x')===0);$options[CURLOPT_WRITEFUNCTION](null,'{"tokens":[]}');return['status'=>200,'contentType'=>'application/json'];});denied(fn()=>$s(body()));
// Trusted synchronous seam cannot be interrupted, but late success is refused;
// default cURL enforces native socket timeout and is closed in finally.
$lateWrite=1;$started=hrtime(true);$s=new S('https://search.example',static function($url,$options)use(&$lateWrite){usleep(3100000);$lateWrite=$options[CURLOPT_WRITEFUNCTION](null,'{"tokens":[]}');return['status'=>200,'contentType'=>'application/json'];});denied(fn()=>$s(body()));ok($lateWrite===0&&hrtime(true)-$started>=3000000000);
$s=new S('https://search.example',static function($url,$options){$options[CURLOPT_WRITEFUNCTION](null,'{"tokens":[]}');usleep(3100000);return['status'=>200,'contentType'=>'application/json'];});denied(fn()=>$s(body()));
// Exercise the default adapter's native option installation and finally close.
$GLOBALS['curlModel']=[];$default=new S('https://search.example');ok($default(body())===['tokens'=>[]]);ok($GLOBALS['curlModel']['inits']===['https://search.example/_analyze']&&$GLOBALS['curlModel']['closes']===1);ok($GLOBALS['curlModel']['options'][CURLOPT_SSL_VERIFYHOST]===2);
foreach(['initFalse','initThrow','setFalse','setThrow','execFalse','execThrow','errno','errnoThrow','infoThrow']as$fault){$GLOBALS['curlModel']=['fault'=>$fault];$s=new S('https://search.example');denied(fn()=>$s(body()));ok(($GLOBALS['curlModel']['closes']??0)===(str_starts_with($fault,'init')?0:1));}
$GLOBALS['curlModel']=['status'=>302];denied(fn()=>$default(body()));ok($GLOBALS['curlModel']['closes']===1);
$GLOBALS['curlModel']=['raw'=>str_repeat(' ',2097153)];denied(fn()=>$default(body()));ok($GLOBALS['curlModel']['closes']===1);
$GLOBALS['curlModel']=[];ok($default(body())===['tokens'=>[]]&&$GLOBALS['curlModel']['closes']===1);
denied(fn()=>serialize($transport));ok(json_encode($transport)==='{}');ob_start();var_dump($transport);$debug=ob_get_clean();ok(!str_contains($debug,'search.example')&&!str_contains($debug,'/_analyze'));
require_once __DIR__.'/../../wp-content/plugins/weact-core/src/Nori.php';$memoCalls=0;$s=new S('https://search.example',static function($url,$options)use(&$memoCalls){$memoCalls++;$options[CURLOPT_WRITEFUNCTION](null,'{"tokens":[{"token":"구조"},{"token":"된"},{"token":"동물"}]}');return['status'=>200,'contentType'=>'application/json'];});$nori=new Weact\Nori('https://search.example',$s);ok($nori->tokens('구조된 동물')===['구조','동물']&&$nori->tokens('구조된 동물')===['구조','동물']&&$memoCalls===1);
ok($s(body())['tokens'][0]['token']==='구조'&&$memoCalls===2); // no second memo in transport.
ok(extension_loaded('curl')&&!defined('ABSPATH')&&!function_exists('wp_remote_post'));
echo "Native Nori transport assertions passed: $checks\n";
}
