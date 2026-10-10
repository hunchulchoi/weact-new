<?php
declare(strict_types=1);
$file=__DIR__.'/../../wp-content/plugins/weact-core/src/NativeSearchCandidateProjector.php';
if(!is_file($file))throw new RuntimeException('Current candidate projector missing');
require $file;
use Weact\NativeSearchCandidateProjector as P;
$checks=0;
function ok(bool $value): void {$GLOBALS['checks']++;if(!$value)throw new RuntimeException('Candidate projection contract failed');}
function denied(callable $call,string $class=RuntimeException::class): void {
    $GLOBALS['checks']++;try{$call();}catch(Throwable $error){
        if(!($error instanceof $class)||$error->getMessage()!==($class===DomainException::class?'Invalid search candidates':'Search candidate projection unavailable'))throw new RuntimeException('Unsafe candidate refusal');
        return;
    }throw new RuntimeException('Missing candidate refusal');
}
function digest(array $doc): array {unset($doc['digest']);$doc['digest']=hash('sha256',json_encode($doc,JSON_UNESCAPED_UNICODE|JSON_UNESCAPED_SLASHES|JSON_THROW_ON_ERROR));return $doc;}
function content(int $number=1): array {
    $uuid='abcdef12-1234-4234-8234-'.str_pad((string)$number,12,'0',STR_PAD_LEFT);
    return digest(['id'=>'content:'.$uuid,'publicId'=>$uuid,'projectionVersion'=>3,'kind'=>'story','category'=>'rescue','label'=>'구조 소식','title'=>'구조 소식','summary'=>'안내','bodyText'=>'현재 공개 본문 <문자>','url'=>'/?content='.$uuid,'publishedAt'=>null,'modifiedAt'=>'2026-10-10T01:00:00.100000Z','sourceIdentity'=>['board'=>16,'idx'=>70],'snapshotDigest'=>str_repeat('a',64)]);
}
function page(string $slug='about'): array {return digest(['id'=>'page:'.$slug,'page'=>$slug,'label'=>'위액트 안내','title'=>'위액트 안내','summary'=>'안내','bodyText'=>'현재 공개 안내','url'=>'/?view='.$slug,'publishedAt'=>null,'modifiedAt'=>'2026-10-10T01:00:00Z','snapshotDigest'=>str_repeat('b',64)]);}
function candidate(array $doc): array {return ['id'=>$doc['id'],'digest'=>$doc['digest']];}
function projector($contents=[],$pages=[],?array &$calls=null): P {
    $calls=[];return new P(static function($ids,$clock)use($contents,&$calls){$calls[]=['contents',$ids,$clock];return $contents;},static function($clock)use($pages,&$calls){$calls[]=['pages',$clock];return $pages;});
}
$now=new DateTimeImmutable('2026-10-11T03:04:05.123456Z');$a=content();$b=content(2);$about=page();$donate=page('donate');
$candidates=[candidate($b),candidate($about),candidate($a),candidate($donate)];$calls=[];
ok(projector([$b,$a],[$about,$donate],$calls)->project($candidates,$now)===[$b,$about,$a,$donate]);
ok(count($calls)===2&&$calls[0][1]===[$b['publicId'],$a['publicId']]);ok($calls[0][2]===$calls[1][1]&&$calls[0][2]->format('U.u')===$now->format('U.u'));
ok(projector()->project([],$now)===[]);$calls=[];projector([$a],[],$calls)->project([candidate($a)],$now);ok(count($calls)===1&&$calls[0][0]==='contents');
$calls=[];projector([],[$about,$donate],$calls)->project([candidate($donate)],$now);ok(count($calls)===1&&$calls[0][0]==='pages');
ok(projector()->project($candidates,$now)===[]);ok(projector([$a],[$donate])->project($candidates,$now)===[$a,$donate]);
foreach(['title'=>'새 제목','bodyText'=>'새 본문','projectionVersion'=>4,'snapshotDigest'=>str_repeat('c',64),'publishedAt'=>'2021-01-01T00:00:00Z','sourceIdentity'=>null]as$key=>$value){$changed=$a;$changed[$key]=$value;$changed=digest($changed);ok(projector([$changed])->project([candidate($a)],$now)===[]);}
$changed=$about;$changed['bodyText']='변경';$changed=digest($changed);ok(projector([],[$changed])->project([candidate($about)],$now)===[]);
$nowElsewhere=$now->setTimezone(new DateTimeZone('Asia/Seoul'));$calls=[];projector([$a],[],$calls)->project([candidate($a)],$nowElsewhere);ok($calls[0][2]->getTimezone()->getName()==='UTC');
// Validate all inputs before either trusted callback is invoked.
foreach([[candidate($a),candidate($a)],['id'=>$a['id'],'digest'=>$a['digest']],[1=>candidate($a)],[null],['secret'],[['id'=>$a['id'],'digest'=>$a['digest'],'body'=>'secret']],[['id'=>$a['id']]],[['id'=>'wp:1','digest'=>$a['digest']]],[['id'=>'content:'.strtoupper($a['publicId']),'digest'=>$a['digest']]],[['id'=>'page:ABOUT','digest'=>$a['digest']]],[['id'=>'page:../about','digest'=>$a['digest']]],[['id'=>$a['id'],'digest'=>str_repeat('A',64)]],[['id'=>$a['id'],'digest'=>'sha256:'.$a['digest']]],[['id'=>$a['id'],'digest'=>1]]]as$bad){$calls=[];$p=projector([$a],[$about],$calls);denied(fn()=>$p->project($bad,$now),DomainException::class);ok($calls===[]);}
$many=[];for($i=1;$i<=100;$i++)$many[]=content($i);$list=array_map('candidate',$many);$calls=[];ok(count(projector($many,[],$calls)->project($list,$now))===100&&count($calls[0][1])===100);
$tooMany=$list;$tooMany[]=candidate(content(101));$calls=[];$p=projector($many,[],$calls);denied(fn()=>$p->project($tooMany,$now),DomainException::class);ok($calls===[]);
// Callback exceptions and malformed complete receipts never expose partial output or causes.
foreach([null,false,'secret',[null],[$a,$a],[$a,$b],['key'=>$a]]as$bad)denied(fn()=>projector($bad)->project([candidate($a)],$now));
foreach([null,false,'secret',[null],[$about,$about],[$donate,$about],['key'=>$about]]as$bad)denied(fn()=>projector([], $bad)->project([candidate($about)],$now));
$p=new P(fn()=>[$a],static function(){throw new RuntimeException('PRIVATE DSN');});denied(fn()=>$p->project([candidate($a),candidate($about)],$now));
$p=new P(static function(){throw new RuntimeException('PRIVATE SQL');},fn()=>[$about]);denied(fn()=>$p->project($candidates,$now));
foreach(['publicId'=>'22345678-1234-4234-8234-123456789abc','projectionVersion'=>'3','kind'=>'page','category'=>'unknown','label'=>'개인','url'=>'https://private.invalid/','title'=>'','summary'=>"\xff",'bodyText'=>"bad\0",'publishedAt'=>'2999-01-01T00:00:00Z','modifiedAt'=>'2026-02-30T00:00:00Z','snapshotDigest'=>'bad','digest'=>str_repeat('f',64),'sourceIdentity'=>['board'=>999,'idx'=>1]]as$key=>$value){$bad=$a;$bad[$key]=$value;if($key!=='digest'&&$value!=="\xff")$bad=digest($bad);denied(fn()=>projector([$bad])->project([candidate($a)],$now));}
foreach(['title','projectionVersion','sourceIdentity','digest','snapshotDigest']as$key){$bad=$a;unset($bad[$key]);denied(fn()=>projector([$bad])->project([candidate($a)],$now));}
$bad=$a;$bad['sourceUrl']='https://private.invalid/';denied(fn()=>projector([$bad])->project([candidate($a)],$now));
foreach(['page'=>'stories','label'=>'비공개','url'=>'//external.invalid/','publishedAt'=>'0000-01-01T00:00:00Z','modifiedAt'=>'2026-10-10T01:00:00.100000Z']as$key=>$value){$bad=$about;$bad[$key]=$value;$bad=digest($bad);denied(fn()=>projector([],[$bad])->project([candidate($about)],$now));}
$bad=$about;$bad['author']='wp:1';denied(fn()=>projector([],[$bad])->project([candidate($about)],$now));
foreach([['board'=>16,'idx'=>0],['board'=>'16','idx'=>1],['board'=>16,'idx'=>9007199254740992],['board'=>16,'idx'=>1,'url'=>'secret']]as$identity){$bad=$a;$bad['sourceIdentity']=$identity;$bad=digest($bad);denied(fn()=>projector([$bad])->project([candidate($bad)],$now));}
// Bounds apply even to current docs not selected from the four-page receipt.
$large=$a;$large['bodyText']=str_repeat('x',262144-strlen($large['title'].$large['summary']));$large=digest($large);ok(projector([$large])->project([candidate($large)],$now)===[$large]);
$large['bodyText'].='x';$large=digest($large);denied(fn()=>projector([$large])->project([candidate($large)],$now));
$large=$about;$large['title']=str_repeat('x',1201);$large=digest($large);denied(fn()=>projector([],[$large,$donate])->project([candidate($donate)],$now));
$oversized=[];foreach($many as$item){$item['bodyText']=str_repeat('x',250000);$oversized[]=digest($item);}denied(fn()=>projector($oversized)->project(array_map('candidate',$oversized),$now));
// Original unknown dates and legitimate year 0001/microseconds are retained.
$old=$a;$old['publishedAt']='0001-01-01T00:00:00.100000Z';$old=digest($old);ok(projector([$old])->project([candidate($old)],$now)===[$old]);
$old=$about;$old['publishedAt']='0001-01-01T00:00:00Z';$old=digest($old);ok(projector([],[$old])->project([candidate($old)],$now)===[$old]);
ok(projector([$a])->project([candidate($a)],$now)[0]['publishedAt']===null);
foreach(Weact\CmsCategory::TABS as$category=>$label){$doc=$a;$doc['category']=$category;$doc['label']=$label;$doc['kind']=Weact\CmsCategory::kind($category);$doc=digest($doc);ok(projector([$doc])->project([candidate($doc)],$now)===[$doc]);}
foreach([0,1.0,9007199254740992]as$version){$bad=$a;$bad['projectionVersion']=$version;$bad=digest($bad);denied(fn()=>projector([$bad])->project([candidate($bad)],$now));}
$max=$a;$max['projectionVersion']=9007199254740991;$max=digest($max);ok(projector([$max])->project([candidate($max)],$now)===[$max]);
foreach(['2026-10-10T01:00:60Z','2026-10-10T24:00:00Z','2026-10-10T01:00:00.1Z','2026-10-10T01:00:00+00:00','0000-01-01T00:00:00Z']as$date){$bad=$a;$bad['modifiedAt']=$date;$bad=digest($bad);denied(fn()=>projector([$bad])->project([candidate($bad)],$now));}
// Key order has no visibility meaning; source field values and canonical digests do.
$unordered=array_reverse($a,true);$unordered['sourceIdentity']=['idx'=>70,'board'=>16];ok(projector([$unordered])->project([candidate($a)],$now)===[$a]);
// Actual native adapters, not merely DTO doubles: generated SELECT, two-read fences.
require_once __DIR__.'/../../wp-content/plugins/weact-core/src/NativeContentsSearchSource.php';
require_once __DIR__.'/../../wp-content/plugins/weact-core/src/NativePagesSearchSource.php';
function rawMeta(array $map): array {
    $items=[];$bytes=0;$largest=0;foreach($map as$key=>$value){$items[]=['id'=>(string)(count($items)+1),'key'=>$key,'value'=>$value];$bytes+=strlen($key)+strlen($value);$largest=max($largest,strlen($value));}
    return ['metadata_count'=>(string)count($items),'metadata_bytes'=>(string)$bytes,'metadata_largest'=>(string)$largest,'metadata_json'=>json_encode($items,JSON_THROW_ON_ERROR)];
}
$nativeRow=['id'=>'1','public_id'=>$a['publicId'],'projection_version'=>'3','kind'=>'story','publication_status'=>'published','deleted_at'=>null,'author_ref'=>'wp:7','source_published_at'=>null,'created_at'=>'2026-10-09 00:00:00','updated_at'=>'2026-10-09 01:00:00','category_code'=>'rescue','domain_title_sha'=>str_repeat('a',64),'domain_summary_sha'=>str_repeat('b',64),'domain_body_sha'=>str_repeat('c',64),'native_id'=>'12','native_type'=>'weact_story','native_status'=>'publish','native_password'=>'','native_author'=>'7','native_date'=>'2026-10-09 00:00:00','native_modified'=>'2026-10-09 01:00:00','native_slug'=>'original','native_title'=>'현재 구조 소식','native_excerpt'=>'<p>안내</p>','native_body'=>'<p>공개 본문</p><script>PRIVATE</script>','identity_count'=>'1','owner_count'=>'1','row_oversized'=>'0','batch_oversized'=>'0']+rawMeta(['_weact_public_id'=>$a['publicId'],'_weact_board_tab'=>'rescue','_weact_content_kind'=>'story','_weact_cms_imported'=>'1','_weact_source_published_at'=>'']);
$pageRow=['ID'=>'20','post_type'=>'weact_page','post_status'=>'publish','post_password'=>'','post_author'=>'0','post_date'=>'2026-10-09 09:00:00','post_date_gmt'=>'2026-10-09 00:00:00','post_modified_gmt'=>'2026-10-09 01:00:00','post_name'=>'about','post_title'=>'현재 안내','post_excerpt'=>'<p>소개</p>','post_content'=>'<p>공개 안내</p>','text_oversized'=>'0','owner_count'=>'1','metadata_oversized'=>'0','batch_oversized'=>'0']+rawMeta(['_weact_cms_imported'=>'1','_weact_source_published_at'=>'']);
$sqlCalls=[];$reader=static function($sql,$params)use(&$sqlCalls,$nativeRow,$pageRow){$sqlCalls[]=[$sql,$params];return str_contains($sql,'weactnew_weact_contents')?[$nativeRow]:[$pageRow];};
$contents=new Weact\NativeContentsSearchSource('weactnew_',$reader);$pages=new Weact\NativePagesSearchSource('weactnew_',$reader);
$realContent=$contents->current([$a['publicId']],$now)[0];$realPage=$pages->documents($now)[0];$sqlCalls=[];
$p=new P([$contents,'current'],[$pages,'documents']);ok($p->project([candidate($realPage),candidate($realContent)],$now)===[$realPage,$realContent]);ok(count($sqlCalls)===4);
foreach($sqlCalls as[$sql,$params]){ok(str_starts_with($sql,'SELECT ')&&!preg_match('/\b(?:INSERT|UPDATE|DELETE|ALTER|CREATE|DROP|FOR UPDATE|LOCK)\b/i',$sql));}
ok($realContent['publishedAt']===null&&$realPage['publishedAt']===null&&!str_contains($realContent['bodyText'],'PRIVATE'));
$readCount=0;$changedReader=static function($sql,$params)use(&$readCount,$nativeRow){$row=$nativeRow;if(++$readCount===2)$row['native_status']='private';return [$row];};
$changedSource=new Weact\NativeContentsSearchSource('weactnew_',$changedReader);$p=new P([$changedSource,'current'],[$pages,'documents']);denied(fn()=>$p->project([candidate($realContent),candidate($realPage)],$now));
$hidden=$nativeRow;$hidden['native_status']='private';$hiddenSource=new Weact\NativeContentsSearchSource('weactnew_',fn()=>[$hidden]);$p=new P([$hiddenSource,'current'],[$pages,'documents']);ok($p->project([candidate($realContent),candidate($realPage)],$now)===[$realPage]);
$readCount=0;$changedPageReader=static function()use(&$readCount,$pageRow){$row=$pageRow;if(++$readCount===2)$row['post_content']='changed';return [$row];};
$changedPages=new Weact\NativePagesSearchSource('weactnew_',$changedPageReader);$p=new P([$contents,'current'],[$changedPages,'documents']);denied(fn()=>$p->project([candidate($realContent),candidate($realPage)],$now));
// Page plain text permits only LF/TAB/CR; it is never reparsed as markup.
$multiline=$realPage;$multiline['summary']="안내\n다음\t칸\r마지막";$multiline['bodyText']="첫 문단\n<문자>\t다음 칸";$multiline=digest($multiline);
ok(projector([],[$multiline])->project([candidate($multiline)],$now)===[$multiline]);
foreach(["bad\0", "bad\x0b", "bad\x7f"]as$text){$bad=$realPage;$bad['bodyText']=$text;$bad=digest($bad);denied(fn()=>projector([],[$bad])->project([candidate($bad)],$now));}
$nativeMultiline=$pageRow;$nativeMultiline['post_excerpt']="<p>첫 안내</p>\n<p>다음 안내 &lt;문자&gt;</p>";$nativeMultiline['post_content']="<p>첫 문단</p>\n<table><tr><td>가</td><td>나</td></tr></table><p>&lt;문자&gt;</p>";
$multilinePages=new Weact\NativePagesSearchSource('weactnew_',fn()=>[$nativeMultiline]);$receipt=$multilinePages->documents($now)[0];
$p=new P([$contents,'current'],[$multilinePages,'documents']);ok($p->project([candidate($receipt)],$now)===[$receipt]);ok(str_contains($receipt['bodyText'],'<문자>')&&str_contains($receipt['bodyText'],'가')&&str_contains($receipt['summary'],'<문자>'));
ok(!defined('ABSPATH')&&!class_exists('WP_Post')&&!function_exists('get_post'));
echo "native search candidate projector assertions passed: $checks\n";
