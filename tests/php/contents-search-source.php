<?php
declare(strict_types=1);
require __DIR__.'/../../wp-content/plugins/weact-core/src/ContentsSearchSource.php';
use Weact\ContentsSearchSource;
$count=0;
function ok(bool $v): void {global $count;++$count;if(!$v)throw new RuntimeException('Search source assertion failed');}
function refuses(callable $f,string $class=RuntimeException::class): void {global $count;++$count;try{$f();}catch(Throwable $e){if($e instanceof $class)return;throw new RuntimeException('Unexpected safe failure');}throw new RuntimeException('Missing safe failure');}
$now=new DateTimeImmutable('2026-10-10T00:00:00Z');
function row(int $id=1): array {return ['id'=>(string)$id,'public_id'=>sprintf('%08d-1234-5234-8234-123456789abc',$id),'version'=>'3','kind'=>'story','title'=>'위액트 구조 소식',
 'summary'=>'<p>새로운 가족 &amp; 친구</p>','body_html'=>'<!-- wp:paragraph --><p>한글 구조</p><table><tr><td>동물</td><td>입양</td></tr></table><script>PRIVATE</script><style>PRIVATE</style>',
 'publication_status'=>'published','author_ref'=>'weact-public-import-2026-10-09','deleted_at'=>null,'source_published_at'=>null,'created_at'=>'2026-10-09 00:00:00.000001','updated_at'=>'2026-10-09 01:00:00.000001',
 'source_count'=>'1','source_system'=>'weact_public','source_key'=>'board:16:70','source_url'=>'https://weactkorea.org/base/board/act_read.php?com_board_basic=read_form&com_board_idx=70&com_board_id=16',
 'source_observed_at'=>'2026-10-09 02:00:00.123456','source_mapping_status'=>'mapped','source_entity_kind'=>'content','source_animal_id'=>null];}
function source(array $first,?array $fresh=null,?array &$calls=null): ContentsSearchSource {$calls=[];$n=0;return new ContentsSearchSource('domain_',static function($sql,$params)use($first,$fresh,&$calls,&$n){$calls[]=[$sql,$params];return ++$n===1?$first:($fresh??$first);});}
$first=row();$calls=[];$result=source([$first],null,$calls)->batch(0,2,$now);ok(count($calls)===2);ok($result['nextCursor']===null);$doc=$result['documents'][0];
ok(array_keys($doc)===['id','publicId','version','kind','category','label','title','summary','bodyText','url','publishedAt','modifiedAt','sourceIdentity','digest']);
ok($doc['id']==='content:'.$first['public_id'] && $doc['publicId']===$first['public_id']);ok($doc['url']==='/?content='.$first['public_id']);ok($doc['publishedAt']===null);
ok($doc['sourceIdentity']===['board'=>16,'idx'=>70]);ok($doc['category']==='rescue' && $doc['label']==='구조 소식');
ok($doc['modifiedAt']==='2026-10-09T01:00:00.000001Z');ok(str_contains($doc['bodyText'],'한글 구조') && str_contains($doc['bodyText'],'동물 입양'));
ok(!str_contains(json_encode($doc),'PRIVATE') && !str_contains(json_encode($doc),'source_url') && !str_contains(json_encode($doc),'weactkorea.org') && !str_contains(json_encode($doc),'author_ref'));
ok(preg_match('/^[a-f0-9]{64}$/D',$doc['digest'])===1);
foreach($calls as[$sql,$params]){ok(str_starts_with($sql,'SELECT '));ok(!preg_match('/\b(?:INSERT|DELETE|UPDATE|CREATE|ALTER|FOR UPDATE|wp_posts|postmeta)\b/i',$sql));ok(str_contains($sql,'domain_contents'));ok(str_contains($sql,'domain_source_records'));ok(!str_contains($sql,$first['public_id']));}
// Independent domain sources only: exact existing author formats, no WP read-model promotion.
foreach(['wp:7','WP:7','unknown-author','weact-public-import-2027-01-01']as$author){$r=$first;$r['author_ref']=$author;ok(source([$r])->batch(0,2,$now)['documents']===[]);}
foreach([null,'synthetic-content-seed']as$author){$r=$first;$r['author_ref']=$author;ok(count(source([$r])->batch(0,2,$now)['documents'])===1);}
foreach(['draft','hidden','archived','redacted']as$status){$r=$first;$r['publication_status']=$status;ok(source([$r])->batch(0,2,$now)['documents']===[]);}
foreach([['deleted_at','2026-10-09 00:00:00'],['source_published_at','2026-10-11 00:00:00'],['created_at','2026-10-11 00:00:00'],['source_mapping_status','excluded'],['source_mapping_status','needs_review']]as[$key,$value]){$r=$first;$r[$key]=$value;ok(source([$r])->batch(0,2,$now)['documents']===[]);}
foreach(['publication_status'=>'hidden','author_ref'=>'wp:2','deleted_at'=>'2026-10-09 00:00:00','version'=>'4','body_html'=>'changed','source_mapping_status'=>'excluded','source_key'=>'board:16:1','updated_at'=>'2026-10-09 01:00:00.000002']as$key=>$value){$r=$first;$r[$key]=$value;refuses(fn()=>source([$first],[$r])->batch(0,2,$now));}
refuses(fn()=>source([$first],[])->batch(0,2,$now));
foreach(['public_id'=>'../../evil','version'=>'1e0','id'=>'01','source_count'=>'2','source_key'=>'board:16:1','source_url'=>'https://evil.invalid/?x=1','source_published_at'=>'2026-02-30 00:00:00','title'=>"\xFF",'body_html'=>str_repeat('가',400000)]as$key=>$value){$r=$first;$r[$key]=$value;refuses(fn()=>source([$r])->batch(0,2,$now));}
foreach(['deleted_at','source_animal_id','source_published_at','updated_at']as$key){$r=$first;unset($r[$key]);refuses(fn()=>source([$r])->batch(0,2,$now));}
$r=$first;$r['source_key']='board:16:9007199254740992';$r['source_url']='https://weactkorea.org/base/board/act_read.php?com_board_basic=read_form&com_board_idx=9007199254740992&com_board_id=16';refuses(fn()=>source([$r])->batch(0,2,$now));
$r=$first;$r['source_published_at']='2021-01-01 00:00:00';ok(source([$r])->batch(0,2,$now)['documents'][0]['publishedAt']==='2021-01-01T00:00:00Z');
$r=$first;foreach(array_keys($r)as$key)if(str_starts_with($key,'source_') && $key!=='source_published_at')$r[$key]=$key==='source_count'?'0':null;
$r['author_ref']=null;ok(source([$r])->batch(0,2,$now)['documents'][0]['publishedAt']===null);ok(source([$r])->batch(0,2,$now)['documents'][0]['sourceIdentity']===null);
$r=row(2);$r['source_key']='board:16:1';$r['source_url']='https://weactkorea.org/base/board/act_read.php?com_board_basic=read_form&com_board_idx=1&com_board_id=16';
$batch=source([$first,$r])->batch(0,2,$now);ok($batch['nextCursor']===2);ok(array_column($batch['documents'],'publicId')===[$first['public_id'],$r['public_id']]);ok($batch['documents'][1]['publishedAt']===null);ok($batch['documents'][0]['sourceIdentity']['idx']===70);
refuses(fn()=>source([$first,$first])->batch(0,2,$now));refuses(fn()=>source([$r,$first])->batch(0,2,$now));refuses(fn()=>source([$first])->batch(1,2,$now));
foreach(['bad;DROP_','../','',str_repeat('a',65)]as$prefix)refuses(fn()=>new ContentsSearchSource($prefix,fn()=>[]),DomainException::class);
foreach([0,101,-1]as$limit)refuses(fn()=>source([])->batch(0,$limit,$now),DomainException::class);
refuses(fn()=>source([])->batch(-1,1,$now),DomainException::class);
foreach([null,false,'bad',[null],[$first,$r,row(3)]]as$bad){$s=new ContentsSearchSource('domain_',fn()=>$bad);refuses(fn()=>$s->batch(0,2,$now));}
$s=new ContentsSearchSource('domain_',static function(){throw new RuntimeException('PRIVATE DATABASE ERROR');});try{$s->batch(0,2,$now);}catch(RuntimeException $e){ok($e->getMessage()==='Search source unavailable');}
// Null publication, canonical decimal identities and exact plaintext bounds.
$r=$first;$r['summary']=null;$r['body_html']=str_repeat('a',262144-strlen($r['title']));ok(count(source([$r])->batch(0,2,$now)['documents'])===1);
$r['body_html'].='a';refuses(fn()=>source([$r])->batch(0,2,$now));
foreach(['2026-01-01 00:00:00.1'=>'2026-01-01T00:00:00.100000Z','0001-01-01 00:00:00'=>'0001-01-01T00:00:00Z']as$date=>$expected){$r=$first;$r['source_published_at']=$date;ok(source([$r])->batch(0,2,$now)['documents'][0]['publishedAt']===$expected);}
foreach(['0000-01-01 00:00:00','2026-01-01 00:00:60','2026-01-01 00:00:00.1234567']as$date){$r=$first;$r['source_published_at']=$date;refuses(fn()=>source([$r])->batch(0,2,$now));}
foreach([['version',1.0],['id',true],['version','9007199254740992'],['kind','page']]as[$key,$value]){$r=$first;$r[$key]=$value;if($key==='kind')ok(source([$r])->batch(0,2,$now)['documents']===[]);else refuses(fn()=>source([$r])->batch(0,2,$now));}
foreach([['source_key','board:16:1'],['source_count','0'],['title','Changed title'],['source_published_at','2021-01-01 00:00:00']]as[$key,$value]){$fresh=$first;$fresh[$key]=$value;refuses(fn()=>source([$first],[$fresh])->batch(0,2,$now));}
$r=$first;$r['body_html']='<p>구조&nbsp;동물</p><script>PRIVATE';$document=source([$r])->batch(0,2,$now)['documents'][0];ok($document['bodyText']==='구조 동물');
// No silent truncation of a bounded batch envelope.
$many=[];for($i=1;$i<=9;$i++){$r=row($i);$r['body_html']=str_repeat('x',1048576);$many[]=$r;}refuses(fn()=>source($many)->batch(0,10,$now));
ok(!defined('ABSPATH') && !class_exists('WP_Post') && !function_exists('get_post'));
echo "contents search source assertions passed: $count\n";
