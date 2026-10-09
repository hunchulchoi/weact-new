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
$input['collection_source_url']='https://weactkorea.org/base/board/news_read.php?com_board_basic=read_form&com_board_idx=63&com_board_id=7';
$input['collection_observed_at']='2026-10-09 01:19:07';
$actual=Contents::projection($input);
if(($actual['source_reference']['url']??null)!==$input['collection_source_url'] || $actual['published_at']!==null)throw new RuntimeException('Source link/unknown publication date lost');
$input['collection_source_url']='javascript:alert(1)';
if(isset(Contents::projection($input)['source_reference']))throw new RuntimeException('Unsafe source URL exposed');
$probe=new class {
    public string $prefix='weact_test_'; public string $last_error=''; public string $query='';
    public function prepare($query,...$values){foreach($values as$value)$query=preg_replace('/%[ds]/',is_int($value)?(string)$value:"'".$value."'",$query,1);return $query;}
    public function get_results($query,$format){$this->query=$query;return [];}
};
if(!defined('ARRAY_A'))define('ARRAY_A','ARRAY_A');
(new Contents($probe))->publicList(3);
foreach(["c.author_ref NOT LIKE 'wp:%'",'weact_test_posts','weact_test_postmeta',"native.post_status='publish'","native.post_password=''","identity.meta_key='_weact_public_id'",'identity.meta_value=c.public_id','native.post_date_gmt<=UTC_TIMESTAMP()',"source_meta.meta_key='_weact_source_url'","source_meta.meta_key='_weact_source_observed_at'"]as$fence)if(!str_contains($probe->query,$fence))throw new RuntimeException('Native CMS authority fence missing: '.$fence);
echo "contents assertions passed\n";
