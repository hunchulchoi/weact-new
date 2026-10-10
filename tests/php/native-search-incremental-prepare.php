<?php
declare(strict_types=1);
$file=__DIR__.'/../../wp-content/plugins/weact-core/src/NativeSearchIncrementalPrepare.php';
if(!is_file($file))throw new RuntimeException('Native incremental preparation missing');require_once $file;
use Weact\NativeSearchIncrementalPrepare as I;
use Weact\NativeSearchIndexSnapshot as S;
$checks=0;
function ok(bool $value): void {++$GLOBALS['checks'];if(!$value)throw new RuntimeException('Incremental preparation contract failed');}
function refused(callable $call): void {++$GLOBALS['checks'];try{$call();}catch(Throwable $error){ok($error instanceof RuntimeException&&$error->getMessage()==='Search incremental preparation unavailable'&&$error->getPrevious()===null);return;}throw new RuntimeException('Missing incremental refusal');}
function digest(array $value): string {return hash('sha256',json_encode($value,JSON_UNESCAPED_UNICODE|JSON_UNESCAPED_SLASHES|JSON_THROW_ON_ERROR));}
function doc(int $number=1,string $body='현재 공개 본문',?string $page=null): array {
    if($page!==null)$d=['id'=>'page:'.$page,'page'=>$page,'label'=>'위액트 안내','title'=>'위액트 소개','summary'=>"활동\n안내",'bodyText'=>$body,'url'=>'/?view='.$page,'publishedAt'=>null,'modifiedAt'=>'2026-10-10T01:00:00Z','snapshotDigest'=>str_repeat('a',64)];
    else{$uuid='abcdef12-1234-4234-8234-'.str_pad((string)$number,12,'0',STR_PAD_LEFT);$d=['id'=>'content:'.$uuid,'publicId'=>$uuid,'projectionVersion'=>3,'kind'=>'story','category'=>'rescue','label'=>'구조 소식','title'=>'구조 소식','summary'=>'원문 안내','bodyText'=>$body,'url'=>'/?content='.$uuid,'publishedAt'=>null,'modifiedAt'=>'2026-10-10T01:00:00.123456Z','sourceIdentity'=>['board'=>16,'idx'=>70],'snapshotDigest'=>str_repeat('b',64)];}
    $d['digest']=digest($d);return $d;
}
function analyzer(?callable $during=null,?int &$calls=null): Closure {
    $calls=0;return static function()use($during,&$calls){return new Weact\Nori('https://search.example',static function()use($during,&$calls){++$calls;if($during!==null)$during();return ['tokens'=>[['token'=>'동물'],['token'=>'구조'],['token'=>'동물']]];});};
}
function record(array $document): array {return Weact\NativeSearchIndexRecord::fromPlan((new Weact\NativeSearchTokenPlan(analyzer()()))->prepare($document));}
function prepare(S $index,$contents=[],$pages=[],?array &$calls=null,?callable $analyze=null): I {
    $calls=[];return new I($index,static function($ids,$clock)use($contents,&$calls){$calls[]=['contents',$ids,$clock];return $contents;},static function($clock)use($pages,&$calls){$calls[]=['pages',$clock];return $pages;},$analyze??analyzer());
}
$now=new DateTimeImmutable('2026-10-11T00:00:00Z');$a=doc();$b=doc(2);$page=doc(1,"안내\n본문",'about');$aRecord=record($a);$bRecord=record($b);$pageRecord=record($page);$index=new S;$index->replace([$aRecord,$bRecord]);$before=$index->snapshot();
$calls=[];$counter=0;$prep=prepare($index,[$a],[$page],$calls,analyzer(null,$counter));$result=$prep->prepare([$page['id'],$a['id']],$now);ok($result['records']===[$aRecord,$bRecord,$pageRecord]&&$counter===3);ok(count($calls)===4&&$calls[0][1]===[$a['publicId']]&&$calls[0][2]===$calls[1][1]&&$calls[2][2]===$calls[0][2]);
$calls=[];$counter=0;$prep=prepare($index,[$a],[$page],$calls,analyzer(null,$counter));ok($prep->prepare([$a['id'],$page['id']],$now)===$result&&$counter===0&&count($calls)===4);
$calls=[];ok(prepare($index,[],[],$calls)->prepare([],$now)===$result&&$calls===[]);
// Missing current documents remove only requested identities, together with updates.
$changed=doc(1,'최신 변경된 본문');$calls=[];$prep=prepare($index,[$changed],[],$calls);$next=$prep->prepare([$a['id'],$b['id'],$page['id']],$now);ok($next['records']===[record($changed)]&&count($calls)===4&&$result['records']===[$aRecord,$bRecord,$pageRecord]);
ok(prepare($index,[$changed])->prepare([$a['id']],$now)===$next);ok(prepare($index)->prepare([$a['id']],$now)['recordCount']===0);ok(prepare($index)->prepare([$a['id']],$now)['recordCount']===0);
// An older notification contains no old payload and can only index the latest source.
$index->replace([$aRecord]);$latest=doc(1,'현재 최신 원문');$prep=prepare($index,[$latest]);$latestSnapshot=$prep->prepare([$a['id']],$now);ok($latestSnapshot['records']===[record($latest)]);ok($prep->prepare([$a['id']],$now)===$latestSnapshot);
foreach([[$a['id'],$a['id']],['wp:1'],['page:ABOUT'],['content:'.strtoupper($a['publicId'])],['page:../about'],[null],[1],['key'=>$a['id']],[['id'=>$a['id'],'body'=>'old payload']]]as$ids){$calls=[];$p=prepare($index,[],[],$calls);refused(fn()=>$p->prepare($ids,$now));ok($calls===[]&&$index->snapshot()===$latestSnapshot);}
$ids=[];for($i=1;$i<=101;$i++)$ids[]=doc($i)['id'];$calls=[];$p=prepare($index,[],[],$calls);refused(fn()=>$p->prepare($ids,$now));ok($calls===[]&&$index->snapshot()===$latestSnapshot);
// One current-source failure or malformed full page receipt aborts all changes.
foreach([null,false,'PRIVATE',[null],[$a,$a],['key'=>$a],[$b]]as$bad){$p=prepare($index,$bad);refused(fn()=>$p->prepare([$a['id']],$now));ok($index->snapshot()===$latestSnapshot);}
foreach([null,false,'PRIVATE',[null],[$page,$page],['key'=>$page]]as$bad){$p=prepare($index,[$changed],$bad);refused(fn()=>$p->prepare([$a['id'],$page['id']],$now));ok($index->snapshot()===$latestSnapshot);}
$bad=$a;$bad['privateExtra']='PRIVATE';$p=prepare($index,[$bad]);refused(fn()=>$p->prepare([$a['id']],$now));ok($index->snapshot()===$latestSnapshot);
$bad=doc(1,'body','donate');$bad['url']='https://private.invalid';unset($bad['digest']);$bad['digest']=digest($bad);$p=prepare($index,[$changed],[$page,$bad]);refused(fn()=>$p->prepare([$a['id'],$page['id']],$now));ok($index->snapshot()===$latestSnapshot);
foreach(['source','analyzer','missingLate','changedLate','republishedLate','pageChangedLate']as$case){$index->replace([$aRecord,$bRecord,$pageRecord]);$baseline=$index->snapshot();$contentReads=0;$pageReads=0;
    $c=static function()use(&$contentReads,$case,$changed,$a){++$contentReads;if($case==='source')throw new RuntimeException('PRIVATE SQL');if($case==='republishedLate')return $contentReads===1?[]:[$a];if($case==='missingLate'&&$contentReads===2)return [];if($case==='changedLate'&&$contentReads===2)return [$a];return [$changed];};
    $p=static function()use(&$pageReads,$case,$page){++$pageReads;return $case==='pageChangedLate'&&$pageReads===2?[doc(1,'later page','about')]:[$page];};
    $analyze=analyzer($case==='analyzer'?static function(){throw new RuntimeException('PRIVATE ANALYZER');}:null);$prep=new I($index,$c,$p,$analyze);
    refused(fn()=>$prep->prepare([$a['id'],$b['id'],$page['id']],$now));ok($index->snapshot()===$baseline);
}
// Local callback reentrancy must not overwrite a newly committed generation.
$index->replace([$aRecord]);$external=record($b);$once=false;$analyze=analyzer(static function()use($index,$external,&$once){if(!$once){$once=true;$index->upsert([$external]);}});
$prep=prepare($index,[$changed],[], $calls,$analyze);refused(fn()=>$prep->prepare([$a['id']],$now));ok($index->snapshot()['records']===[$aRecord,$external]);
// The source request boundary is 100; every returned original DTO is preserved.
$hundred=[];for($i=1;$i<=100;$i++)$hundred[]=doc($i);$index=new S;$calls=[];$prep=prepare($index,$hundred,[],$calls);$snapshot=$prep->prepare(array_column($hundred,'id'),$now);ok($snapshot['recordCount']===100&&count($calls)===2&&count($calls[0][1])===100);ok(array_column($snapshot['records'],'document')===$hundred);
// 100 notifications can coexist with the page source's four-owner read receipt.
$mixedContents=array_slice($hundred,0,99);$fourPages=[];foreach(['about','volunteer','donate','stories']as$slug)$fourPages[]=doc(1,'현재 안내',$slug);
$mixedIds=array_merge(array_column($mixedContents,'id'),['page:about']);$mixedIndex=new S;$mixed=prepare($mixedIndex,$mixedContents,$fourPages)->prepare($mixedIds,$now);ok($mixed['recordCount']===100&&$mixed['records'][99]['id']==='page:about');
// Capacity failure must not apply the removal portion of a mixed operation.
$thousand=[];for($i=1;$i<=1000;$i++)$thousand[]=record(doc($i));$index->replace($thousand);$full=$index->snapshot();$new=doc(1001);$prep=prepare($index,[$new]);refused(fn()=>$prep->prepare([$new['id']],$now));ok($index->snapshot()===$full);
$another=doc(1002);$mixedFailure=prepare($index,[$new,$another]);refused(fn()=>$mixedFailure->prepare([$new['id'],$another['id'],$a['id']],$now));ok($index->snapshot()===$full);
$replacement=$prep->prepare([$new['id'],$a['id']],$now);ok($replacement['recordCount']===1000&&!in_array($a['id'],array_column($replacement['records'],'id'),true)&&in_array($new['id'],array_column($replacement['records'],'id'),true));
// Both current namespaces share one conservative 8 MiB read budget.
$largeContents=[];for($i=1;$i<=30;$i++)$largeContents[]=doc($i,str_repeat('x',260000));$largePages=[];foreach(['about','volunteer','donate','stories']as$slug)$largePages[]=doc(1,str_repeat('x',260000),$slug);
$index=new S;$zero=$index->snapshot();$counter=0;$prep=prepare($index,$largeContents,$largePages,$calls,analyzer(null,$counter));refused(fn()=>$prep->prepare(array_merge(array_column($largeContents,'id'),['page:about']),$now));ok($index->snapshot()===$zero&&$counter===0);
// Real native source callbacks retain their own raw two-read fences.
require_once __DIR__.'/../../wp-content/plugins/weact-core/src/NativeContentsSearchSource.php';require_once __DIR__.'/../../wp-content/plugins/weact-core/src/NativePagesSearchSource.php';
function rawMeta(array $map): array {$items=[];$bytes=0;$largest=0;foreach($map as$key=>$value){$items[]=['id'=>(string)(count($items)+1),'key'=>$key,'value'=>$value];$bytes+=strlen($key)+strlen($value);$largest=max($largest,strlen($value));}return ['metadata_count'=>(string)count($items),'metadata_bytes'=>(string)$bytes,'metadata_largest'=>(string)$largest,'metadata_json'=>json_encode($items,JSON_THROW_ON_ERROR)];}
$rawContent=['id'=>'1','public_id'=>$a['publicId'],'projection_version'=>'3','kind'=>'story','publication_status'=>'published','deleted_at'=>null,'author_ref'=>'wp:7','source_published_at'=>null,'created_at'=>'2026-10-09 00:00:00','updated_at'=>'2026-10-09 01:00:00','category_code'=>'rescue','domain_title_sha'=>str_repeat('a',64),'domain_summary_sha'=>str_repeat('b',64),'domain_body_sha'=>str_repeat('c',64),'native_id'=>'12','native_type'=>'weact_story','native_status'=>'publish','native_password'=>'','native_author'=>'7','native_date'=>'2026-10-09 00:00:00','native_modified'=>'2026-10-09 01:00:00','native_slug'=>'original','native_title'=>'현재 구조 소식','native_excerpt'=>'<p>안내</p>','native_body'=>'<p>공개 본문</p><script>PRIVATE</script>','identity_count'=>'1','owner_count'=>'1','row_oversized'=>'0','batch_oversized'=>'0']+rawMeta(['_weact_public_id'=>$a['publicId'],'_weact_board_tab'=>'rescue','_weact_content_kind'=>'story','_weact_cms_imported'=>'1','_weact_source_published_at'=>'']);
$rawPage=['ID'=>'20','post_type'=>'weact_page','post_status'=>'publish','post_password'=>'','post_author'=>'0','post_date'=>'2026-10-09 09:00:00','post_date_gmt'=>'2026-10-09 00:00:00','post_modified_gmt'=>'2026-10-09 01:00:00','post_name'=>'about','post_title'=>'현재 안내','post_excerpt'=>'<p>소개</p>','post_content'=>'<p>공개 안내</p>','text_oversized'=>'0','owner_count'=>'1','metadata_oversized'=>'0','batch_oversized'=>'0']+rawMeta(['_weact_cms_imported'=>'1','_weact_source_published_at'=>'']);
$sqlCalls=[];$reader=static function($sql,$params)use(&$sqlCalls,$rawContent,$rawPage){$sqlCalls[]=[$sql,$params];return str_contains($sql,'weact_contents')?[$rawContent]:[$rawPage];};
$contents=new Weact\NativeContentsSearchSource('weactnew_',$reader);$pages=new Weact\NativePagesSearchSource('weactnew_',$reader);$index=new S;$prep=new I($index,[$contents,'current'],[$pages,'documents'],analyzer());$real=$prep->prepare([$a['id'],'page:about'],$now);ok($real['recordCount']===2&&count($sqlCalls)===8);
foreach($sqlCalls as[$sql,$params])ok(str_starts_with($sql,'SELECT ')&&!preg_match('/\b(?:INSERT|UPDATE|DELETE|ALTER|CREATE|DROP|FOR UPDATE|LOCK)\b/i',$sql));
ok($real['records'][0]['document']['publishedAt']===null&&$real['records'][1]['document']['publishedAt']===null&&!str_contains($real['records'][0]['document']['bodyText'],'PRIVATE'));
$reads=0;$withdrawal=new Weact\NativeContentsSearchSource('weactnew_',static function()use(&$reads,$rawContent){++$reads;$row=$rawContent;if($reads===4)$row['native_status']='private';return [$row];});
$prep=new I($index,[$withdrawal,'current'],[$pages,'documents'],analyzer());refused(fn()=>$prep->prepare([$a['id']],$now));ok($index->snapshot()===$real);
// Unchanged retry still fails a final withdrawal; cached records grant nothing.
$firstRead=true;$withdrawn=static function()use(&$firstRead,$real){$result=$firstRead?[$real['records'][0]['document']]:[];$firstRead=false;return $result;};
$prep=new I($index,$withdrawn,[$pages,'documents'],analyzer());refused(fn()=>$prep->prepare([$a['id']],$now));ok($index->snapshot()===$real);
// The fixed cooperative deadline uses a monotonic clock, with no public timer
// injection and no five-minute sleep in the offline suite.
$budget=new ReflectionMethod(I::class,'budget');
refused(static fn()=> $budget->invoke(null,hrtime(true)-1));
ok($index->snapshot()===$real);
$budget->invoke(null,hrtime(true)+300000000000);
ok((new ReflectionClass(I::class))->getConstant('BUDGET_NANOSECONDS')===300000000000);
ok(!defined('ABSPATH')&&!function_exists('get_post')&&!function_exists('wp_remote_post'));
echo "Native incremental preparation assertions passed: $checks\n";
