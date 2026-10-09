<?php
declare(strict_types=1);
require __DIR__.'/../../wp-content/plugins/weact-core/src/SearchText.php';
use Weact\SearchText as T;
function check($ok,$message){if(!$ok)throw new RuntimeException($message);}
check(T::query('  구조된   동물 ')==='구조된 동물','Query normalization');
foreach(['',str_repeat('가',121),"a\0b",'bad'.chr(255)]as$bad){try{T::query($bad);throw new RuntimeException('Invalid query accepted');}catch(DomainException $e){}}
check(T::highlight('구조된 강아지와 구조 이야기',['구조','강아지'])==='<mark>구조</mark>된 <mark>강아지</mark>와 <mark>구조</mark> 이야기','Morphological safe highlight');
check(T::highlight('<img src=x onerror=alert(1)> 구조',['구조'])==='&lt;img src=x onerror=alert(1)&gt; <mark>구조</mark>','Text escaped before markup');
check(T::highlight('a+b [x] <mark>x</mark>',['a+b','[x]'])==='<mark>a+b</mark> <mark>[x]</mark> &lt;mark&gt;x&lt;/mark&gt;','Regex and original markup escaped');
check(T::highlight('동물보호센터',['동물','동물보호'])==='<mark>동물보호</mark>센터','Longest match');
check(T::highlight('WEACT',['weact'])==='<mark>WEACT</mark>','Case insensitive literal');
$excerpt=T::excerpt(str_repeat('가',300).' 구조된 동물 '.str_repeat('나',300),['구조']);
check(mb_strlen($excerpt)<=183 && str_contains($excerpt,'구조'),'Bounded matching excerpt');
echo "Search text assertions passed\n";
