<?php
declare(strict_types=1);
require __DIR__.'/../../wp-content/plugins/weact-core/src/Contents.php';
use Weact\Contents;
$input=['public_id'=>'test','kind'=>'story','title'=>'<unsafe>','summary'=>'<b>합성 요약</b>',
    'body_html'=>'<p>첫 문장</p><script>alert(1)</script><style>body{display:none}</style><p>다음 &amp; 문장<img src="https://evil.example/a"></p>',
    'source_published_at'=>null,'created_at'=>'2026-10-09 00:00:00','id'=>99,'author_ref'=>'private','version'=>4];
$result=Contents::projection($input);
if(array_keys($result)!==['public_id','kind','title','summary','body_text','published_at'])throw new RuntimeException('Explicit public content projection required');
if($result['summary']!=='합성 요약' || str_contains($result['body_text'],'alert') || str_contains($result['body_text'],'display') || str_contains($result['body_text'],'evil.example') || str_contains($result['body_text'],'<'))throw new RuntimeException('Content must contain text only');
if(!str_contains($result['body_text'],"첫 문장\n") || !str_contains($result['body_text'],'다음 & 문장'))throw new RuntimeException('Paragraph boundaries/entities expected');
foreach(['../','bad;DROP_',''] as$prefix){$db=(object)['prefix'=>$prefix];try{new Contents($db);throw new RuntimeException('Unsafe prefix accepted');}catch(DomainException $expected){}}
$db=(object)['prefix'=>'weact_test_'];$contents=new Contents($db);
foreach([0,7,-1,'3',[],true] as$limit){try{$contents->publicList($limit);throw new RuntimeException('Unsafe list limit accepted');}catch(DomainException $expected){}}
if($contents->publicGet('../')!==null)throw new RuntimeException('Invalid content identity must be absent');
echo "contents assertions passed\n";
