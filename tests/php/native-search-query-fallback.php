<?php
declare(strict_types=1);
require_once __DIR__.'/../../wp-content/plugins/weact-core/src/NativeSearchQueryPlan.php';
$checks=0;
function verify(bool $value):void{++$GLOBALS['checks'];if(!$value)throw new RuntimeException('Fallback term contract failed');}
function prepare(string $query,?callable $response=null):array{
 $nori=new Weact\Nori('https://search.example',$response??static fn()=>['tokens'=>[]]);
 return(new Weact\NativeSearchQueryPlan($nori))->prepare($query,1,'suggest');
}
foreach([str_repeat('가',107),str_repeat('가',120),str_repeat('漢',120)]as$query){$plan=prepare($query);verify($plan['query']===$query);verify($plan['terms']===[]);}
foreach([str_repeat('가',106),str_repeat('a',120),str_repeat('漢',106).'ab']as$query){$plan=prepare($query);verify($plan['terms']===[mb_strtolower($query,'UTF-8')]);verify(strlen($plan['terms'][0])<=320);}
$long=str_repeat('가',117);$plan=prepare('구조 '.$long,static fn($body)=>['tokens'=>$body['text']===$long?[]:[['token'=>'구조']]]);verify($plan['terms']===['구조']);
$query=str_repeat('가',120);$plan=prepare($query,static fn()=>['tokens'=>[['token'=>'구조'],['token'=>'동물']]]);verify($plan['terms']===['구조','동물']);
// The registered runtime shares this planner and must return a valid empty
// receipt rather than entering the index with an over-limit fallback token.
require_once __DIR__.'/../../wp-content/plugins/weact-core/src/CmsSearch.php';
function relevanssi_do_query($query):void{throw new RuntimeException('Index query must not execute');}
$search=new Weact\CmsSearch(new Weact\Nori('https://search.example',static fn()=>['tokens'=>[]]));
$receipt=$search->search(str_repeat('가',120),1,'suggest');verify($receipt===['query'=>str_repeat('가',120),'items'=>[],'page'=>1,'has_more'=>false,'terms'=>[]]);
echo "Native query fallback assertions passed: $checks\n";
