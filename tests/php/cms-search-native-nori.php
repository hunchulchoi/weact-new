<?php
declare(strict_types=1);
namespace Weact {
 // Real native handles and setopts; exec is synthetic and opens no socket.
 function curl_init(?string $url=null):\CurlHandle|false{$GLOBALS['wire']['urls'][]=$url;return \curl_init();}
 function curl_setopt_array(\CurlHandle $handle,array $options):bool{$GLOBALS['wire']['options'][]=$options;return \curl_setopt_array($handle,$options);}
 function curl_exec(\CurlHandle $handle):bool{
  if(($GLOBALS['wire']['fault']??'')==='throw')throw new \RuntimeException('PRIVATE curl password');
  if(($GLOBALS['wire']['fault']??'')==='false')return false;
  $options=end($GLOBALS['wire']['options']);$index=count($GLOBALS['wire']['options'])-1;$raw=$GLOBALS['wire']['raws'][$index]??$GLOBALS['wire']['raw']??'{"tokens":[{"token":"구조"},{"token":"강아지"},{"token":"구조"},{"token":"된"}]}';$options[CURLOPT_WRITEFUNCTION]($handle,$raw);return true;
 }
 function curl_errno(\CurlHandle $handle):int{return 0;}
 function curl_getinfo(\CurlHandle $handle,?int $option=null):mixed{return$option===CURLINFO_RESPONSE_CODE?($GLOBALS['wire']['status']??200):($GLOBALS['wire']['type']??'application/json');}
 function curl_close(\CurlHandle $handle):void{$GLOBALS['wire']['closes']=($GLOBALS['wire']['closes']??0)+1;\curl_close($handle);}
}
namespace {
$wpCalls=0;$environment='production';
function wp_get_environment_type():string{return$GLOBALS['environment'];}
function wp_remote_post(...$args){$GLOBALS['wpCalls']++;throw new RuntimeException('PRIVATE legacy WP transport called');}
// Existing offline native scope/highlight/REST assertions still execute.
require __DIR__.'/cms-search.php';
$checks=0;$envEndpoint=getenv('WEACT_SEARCH_ENDPOINT');$envAllow=getenv('WEACT_ALLOW_STAGE_HTTP');
function endpoint(string $value,string $environment='production',string $flag=''):void{
 putenv('WEACT_SEARCH_ENDPOINT='.$value);putenv('WEACT_ALLOW_STAGE_HTTP='.$flag);$GLOBALS['environment']=$environment;$GLOBALS['wire']=[];
}
function refused(callable $call):void{
 $before=$GLOBALS['queryCalls'];try{$call();throw new LogicException('Missing native transport refusal');}catch(RuntimeException $error){check(!preg_match('/PRIVATE|password|https?:\/\/|opensearch-nori/',$error->getMessage())&&$error->getPrevious()===null,'Generic failure excludes transport details');}
 check($GLOBALS['queryCalls']===$before,'Transport failure never runs partial Relevanssi query');
}
try{
 endpoint('https://search.invalid');$expectedTerms='구조 강아지';$default=new \Weact\CmsSearch();
 try{$result=$default->search('구조된 강아지');}catch(Throwable $error){check($wpCalls===0,'Default runtime must never use wp_remote_post');throw$error;}
 check($wpCalls===0&&$result['terms']===['구조','강아지'],'Default native curl analyzer morphology used by actual search');
 check($wire['urls']===['https://search.invalid/_analyze','https://search.invalid/_analyze']&&$wire['closes']===2,'Fixed native operation and handles closed');
 check(array_column(array_map(static fn($options)=>json_decode($options[CURLOPT_POSTFIELDS],true),$wire['options']),'text')===['구조된 강아지','강아지'],'Actual Nori full query and last-word grammar');
 foreach($wire['options']as$options){
  $body=json_decode($options[CURLOPT_POSTFIELDS],true,32,JSON_THROW_ON_ERROR);
  check(array_keys($body)===['tokenizer','filter','text']&&$body['tokenizer']===['type'=>'nori_tokenizer','decompound_mode'=>'discard']&&$body['filter']===['lowercase','nori_part_of_speech','nori_readingform'],'Default runtime fixed analyzer body');
  check($options[CURLOPT_POST]===true&&$options[CURLOPT_FOLLOWLOCATION]===false&&$options[CURLOPT_MAXREDIRS]===0,'POST only, no redirects');
  check($options[CURLOPT_PROTOCOLS]===CURLPROTO_HTTPS&&$options[CURLOPT_REDIR_PROTOCOLS]===CURLPROTO_HTTPS&&$options[CURLOPT_SSL_VERIFYPEER]===true&&$options[CURLOPT_SSL_VERIFYHOST]===2,'HTTPS protocol and peer verification');
  check($options[CURLOPT_TIMEOUT_MS]>=1&&$options[CURLOPT_TIMEOUT_MS]<=3000&&$options[CURLOPT_CONNECTTIMEOUT_MS]===$options[CURLOPT_TIMEOUT_MS],'Native bounded socket deadline');
  check($options[CURLOPT_RETURNTRANSFER]===false&&$options[CURLOPT_HEADER]===false&&$options[CURLOPT_ACCEPT_ENCODING]==='identity'&&!isset($options[CURLOPT_USERPWD],$options[CURLOPT_HTTPAUTH]),'Bounded stream and no invented credentials');
 }
 $before=count($wire['urls']);$default->search('구조된 강아지');check(count($wire['urls'])===$before,'Existing Nori memo preserved');
 foreach(['https://search.invalid/','https://search.invalid:9200','https://search.invalid:9200/']as$origin){endpoint($origin);$r=(new \Weact\CmsSearch())->search('구조된 강아지');check($r['terms']===['구조','강아지']&&$wire['urls'][0]===rtrim($origin,'/').'/_analyze','Canonical HTTPS root trailing slash compatibility');}
 endpoint('http://opensearch-nori:9200','staging','1');$r=(new \Weact\CmsSearch())->search('구조된 강아지');check($r['terms']===['구조','강아지']&&$wire['urls'][0]==='http://opensearch-nori:9200/_analyze','Exact explicit stage HTTP allowed');
 foreach($wire['options']as$options)check($options[CURLOPT_PROTOCOLS]===CURLPROTO_HTTP&&$options[CURLOPT_REDIR_PROTOCOLS]===CURLPROTO_HTTP&&$options[CURLOPT_FOLLOWLOCATION]===false,'Stage HTTP protocol stays fixed');
 foreach([['http://opensearch-nori:9200','production','1'],['http://opensearch-nori:9200','local','1'],['http://opensearch-nori:9200','staging',''],['http://opensearch-nori:9200','staging','true'],['http://other:9200','staging','1'],['http://opensearch-nori:9200/','staging','1'],['http://user:password@opensearch-nori:9200','staging','1'],['http://opensearch-nori:9200/_analyze','staging','1'],['https://search.invalid/path','production',''],['https://search.invalid///','production',''],['https://search.invalid?x=1','production','']]as[$origin,$environment,$flag]){
  endpoint($origin,$environment,$flag);refused(fn()=>(new \Weact\CmsSearch())->search('구조된 강아지'));check(($wire['urls']??[])===[],'Invalid configured origin never opens native handle');
 }
 foreach([['status'=>302],['status'=>503],['type'=>'text/html'],['raw'=>'{"error":null,"tokens":[{"token":"구조"}]}'],['raw'=>'{"tokens":[],"tokens":[]}'],['raw'=>str_repeat(' ',2097153)],['fault'=>'throw'],['fault'=>'false']]as$fault){endpoint('https://search.invalid');$wire=$fault;refused(fn()=>(new \Weact\CmsSearch())->search('구조된 강아지'));check($wire['closes']===1,'Default failure closes actual native handle');}
 endpoint('https://search.invalid');$wire['raw']='{"tokens":[]}';$expectedTerms='test';$r=(new \Weact\CmsSearch())->search('TEST');check($r['terms']===['test']&&count($wire['urls'])===1&&$wire['closes']===1,'Actual native empty analysis supports memoized last-word fallback');
 endpoint('https://search.invalid');$wire['raw']='{"tokens":[]}';$before=$queryCalls;$r=(new \Weact\CmsSearch())->search('구조!');check($r['terms']===[]&&$r['items']===[]&&$queryCalls===$before,'Default native no terms never grants a whole-index query');
 endpoint('https://search.invalid');$wire['raws']=['{"tokens":[{"token":"구조"}]}','{"error":null,"tokens":[{"token":"구조"}]}'];refused(fn()=>(new \Weact\CmsSearch())->search('구조 마지막'));check(count($wire['urls'])===2&&$wire['closes']===2,'Late native fallback error closes both handles without partial query');
 $expectedTerms='구조 강아지';
 endpoint('https://search.invalid');$injectedCalls=0;$injected=new \Weact\CmsSearch(new \Weact\Nori('https://injected.invalid',function($body)use(&$injectedCalls){$injectedCalls++;return['tokens'=>[['token'=>'구조'],['token'=>'강아지']]];}));$r=$injected->search('구조된 강아지');check($injectedCalls===2&&($wire['urls']??[])===[]&&$r['terms']===['구조','강아지'],'Existing constructor injected Nori seam unchanged');
 check($wpCalls===0,'No default or injected runtime WP remote transport call');check(extension_loaded('curl')&&!defined('ABSPATH'),'Pure classes without WordPress bootstrap');
}finally{
 if($envEndpoint===false)putenv('WEACT_SEARCH_ENDPOINT');else putenv('WEACT_SEARCH_ENDPOINT='.$envEndpoint);
 if($envAllow===false)putenv('WEACT_ALLOW_STAGE_HTTP');else putenv('WEACT_ALLOW_STAGE_HTTP='.$envAllow);
}
echo "CMS native Nori runtime assertions passed: $checks\n";
}
