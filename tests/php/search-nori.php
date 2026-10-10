<?php
declare(strict_types=1);
require __DIR__.'/../../wp-content/plugins/weact-core/src/Nori.php';
use Weact\Nori;
function check($ok,$message){if(!$ok)throw new RuntimeException($message);}
foreach(['http://user:secret@host:9200','https://host/path','https://host/?x=1','https://host/#x','file:///etc/passwd']as$bad){try{new Nori($bad,fn($body)=>[]);throw new RuntimeException('Unsafe endpoint accepted');}catch(DomainException $e){}}
$called=0;$n=new Nori('http://search.internal:9200',function($body)use(&$called){$called++;check($body['tokenizer']['type']==='nori_tokenizer' && $body['tokenizer']['decompound_mode']==='discard','Actual Nori tokenizer requested');return ['tokens'=>[['token'=>'구조'],['token'=>'되'],['token'=>'동물'],['token'=>'구조']]];});
check($n->tokens('구조된 동물 구조')===['구조','동물','구조'],'Morphology drops single letter stopwords but preserves TF');
check($n->tokens('구조된 동물 구조')===['구조','동물','구조'] && $called===1,'Request-local memoization');
foreach([[],['tokens'=>'bad'],['tokens'=>[['token'=>['wrong']]]],['tokens'=>[['token'=>"x\0y"]]],['tokens'=>array_fill(0,12001,['token'=>'구조'])]]as$bad){
 $broken=new Nori('https://search.example',fn($body)=>$bad);try{$broken->tokens('구조');throw new RuntimeException('Malformed response accepted');}catch(RuntimeException $e){check($e->getMessage()!=='Malformed response accepted','Malformed response denied');}
}
foreach([['error'=>null,'tokens'=>[]],['error'=>['reason'=>'private analyzer detail'],'tokens'=>[['token'=>'구조']]],['error'=>'failed','tokens'=>[]]]as$bad){
 $broken=new Nori('https://search.example',fn($body)=>$bad);try{$broken->tokens('구조');throw new RuntimeException('Error response accepted');}catch(RuntimeException $e){check($e->getMessage()==='Search analyzer unavailable','Error response denied without private details');}
}
$empty=new Nori('https://search.example',fn($body)=>['tokens'=>[]]);check($empty->tokens('구조')===[],'Valid empty analysis stays empty');
foreach([false,'invalid',new stdClass]as$bad){
 $broken=new Nori('https://search.example',fn($body)=>$bad);try{$broken->tokens('구조');throw new RuntimeException('Nonarray response accepted');}catch(RuntimeException $e){check($e->getMessage()==='Search analyzer unavailable','Nonarray response denied without private details');}
}
echo "Nori contract assertions passed\n";
