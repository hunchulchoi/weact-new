<?php
declare(strict_types=1);
require_once __DIR__.'/native-search-index-reader.php';
$before=$checks;
$common=record(501,'common common common common common','rare');
$rare=record(502,'rare rare','common');
$corpus=[$common,$rare];for($i=503;$i<=522;$i++)$corpus[]=record($i,'common');
$result=reader($corpus)->search(snapshot($corpus),query(['common','rare']),$now);
ok(array_column($result['items'],'title')===[$rare['document']['title'],$common['document']['title']]);
// Ranking runs before current projection, while only current receipts enter
// the response; a revoked exact match does not enable a new fuzzy pass.
$hidden=reader([$common])->search(snapshot($corpus),query(['common','rare']),$now);ok(array_column($hidden['items'],'title')===[$common['document']['title']]);
$prefixOnly=record(523,'구조대');$suffixOnly=record(524,'긴급구조');
$result=reader([$prefixOnly,$suffixOnly])->search(snapshot([$prefixOnly,$suffixOnly]),query(['구조']),$now);ok(count($result['items'])===2);
$result=reader([$prefixOnly,$suffixOnly])->search(snapshot([$prefixOnly,$suffixOnly]),query(['구조'],'suggest'),$now);ok(array_column($result['items'],'title')===[$prefixOnly['document']['title']]);
$exact=record(525,'구조');$result=reader([$prefixOnly])->search(snapshot([$exact,$prefixOnly]),query(['구조']),$now);ok($result['items']===[]);
$firstTerm=record(526,'구조');$bothPartial=record(527,'구조대 동물원');
$result=reader([$firstTerm,$bothPartial])->search(snapshot([$firstTerm,$bothPartial]),query(['구조','동물']),$now);ok($result['items']===[]);
ok(!str_contains(json_encode($hidden),'score')&&!str_contains(json_encode($hidden),'Tokens'));
echo 'Native reader ranking integration assertions passed: '.($checks-$before)."\n";
