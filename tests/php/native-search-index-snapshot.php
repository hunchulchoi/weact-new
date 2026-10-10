<?php
declare(strict_types=1);
$file=__DIR__.'/../../wp-content/plugins/weact-core/src/NativeSearchIndexSnapshot.php';
if(!is_file($file))throw new RuntimeException('Native index snapshot missing');require_once $file;
use Weact\NativeSearchIndexSnapshot as S;
use Weact\NativeSearchIndexRecord as R;
$checks=0;
function ok(bool $value): void {++$GLOBALS['checks'];if(!$value)throw new RuntimeException('Memory snapshot contract failed');}
function denied(callable $call): void {
    ++$GLOBALS['checks'];try{$call();}catch(Throwable $error){
        ok($error instanceof RuntimeException&&$error->getMessage()==='Search index snapshot unavailable'&&$error->getPrevious()===null);return;
    }throw new RuntimeException('Missing memory snapshot refusal');
}
function hashValue(array $value): string {return hash('sha256',json_encode($value,JSON_UNESCAPED_UNICODE|JSON_UNESCAPED_SLASHES|JSON_THROW_ON_ERROR));}
function record(int $number=1,string $body='공개 구조 본문',string $tokens='동물 구조 동물',?string $page=null): array {
    if($page!==null)$doc=['id'=>'page:'.$page,'page'=>$page,'label'=>'위액트 안내','title'=>'위액트 소개','summary'=>"활동\n안내",'bodyText'=>$body,'url'=>'/?view='.$page,'publishedAt'=>null,'modifiedAt'=>'2026-10-11T01:00:00Z','snapshotDigest'=>str_repeat('a',64)];
    else {$uuid='abcdef12-1234-4234-8234-'.str_pad((string)$number,12,'0',STR_PAD_LEFT);$doc=['id'=>'content:'.$uuid,'publicId'=>$uuid,'projectionVersion'=>3,'kind'=>'story','category'=>'rescue','label'=>'구조 소식','title'=>'구조 소식','summary'=>'원문 안내','bodyText'=>$body,'url'=>'/?content='.$uuid,'publishedAt'=>null,'modifiedAt'=>'2026-10-11T01:00:00.123456Z','sourceIdentity'=>['board'=>16,'idx'=>70],'snapshotDigest'=>str_repeat('b',64)];}
    $doc['digest']=hashValue($doc);$plan=['document'=>$doc,'sourceDigest'=>$doc['digest'],'snapshotDigest'=>$doc['snapshotDigest'],'titleTokens'=>'구조 소식','summaryTokens'=>'원문 안내','bodyTokens'=>$tokens];$plan['planDigest']=hashValue($plan);return R::fromPlan($plan);
}
function resign(array $value): array {unset($value['recordDigest']);$value['recordDigest']=hashValue($value);return $value;}
$s=new S();$empty=$s->snapshot();ok(array_keys($empty)===['generation','recordCount','totalBytes','records']);ok($empty['recordCount']===0&&$empty['totalBytes']===0&&$empty['records']===[]);ok(preg_match('/^[a-f0-9]{64}$/D',$empty['generation'])===1);
$a=record();$b=record(2);$p=record(1,"안내\n본문",'소개 안내','about');$before=$s->replace([$p,$b,$a]);ok($before['records']===[$a,$b,$p]);ok($before['recordCount']===3);
$bytes=0;foreach([$a,$b,$p]as$r)$bytes+=strlen(json_encode($r,JSON_UNESCAPED_UNICODE|JSON_UNESCAPED_SLASHES|JSON_THROW_ON_ERROR));ok($before['totalBytes']===$bytes);ok($before===$s->snapshot());
ok($s->replace([$b,$a,$p])===$before);ok($s->upsert([$p,$a])===$before);ok($s->remove(['page:stories'])===$before);ok($s->upsert([])===$before&&$s->remove([])===$before);
$changed=record(2,'실제 변경된 본문');$after=$s->upsert([$changed]);ok($after['records']===[$a,$changed,$p]&&$after['generation']!==$before['generation']);ok($before['records']===[$a,$b,$p]);ok($s->upsert([$changed])===$after);
$removed=$s->remove([$a['id']]);ok($removed['records']===[$changed,$p]&&$removed['recordCount']===2&&$removed['generation']!==$after['generation']);ok($s->remove([$a['id']])===$removed);
ok($s->replace([])===$empty);ok($s->replace([$a])['records']===[$a]);
// Input arrays, returned snapshots, and caller references cannot alter stored state.
$input=$a;$original=$s->replace([$input]);$input['document']['bodyText']='caller';ok($s->snapshot()===$original);
$copy=$s->snapshot();$copy['records'][0]['document']['title']='caller';$copy['records'][0]['titleTerms'][0]['count']=9;ok($s->snapshot()===$original);
$referenced=$a;$external=$referenced['document']['title'];$referenced['document']['title']=&$external;$externalTokens=$referenced['bodyTokens'];$referenced['bodyTokens']=&$externalTokens;
$original=$s->replace([$referenced]);$external='later private title';$externalTokens='later tokens';ok($s->snapshot()===$original&&$original['records']===[$a]);
$copy=$s->snapshot();$alias=&$copy['records'][0]['document']['bodyText'];$alias='caller reference';unset($alias);ok($s->snapshot()===$original);
// Every invalid operation leaves the complete prior generation unchanged.
foreach([[$a,$a],[$a,null],['key'=>$a],[1=>$a],['private'],[false]]as$bad){denied(fn()=>$s->replace($bad));ok($s->snapshot()===$original);denied(fn()=>$s->upsert($bad));ok($s->snapshot()===$original);}
foreach(['id','document','recordDigest','titleTerms','planDigest','bodyTokens']as$key){$bad=$a;unset($bad[$key]);denied(fn()=>$s->replace([$bad]));ok($s->snapshot()===$original);}
foreach(['id'=>'page:about','sourceDigest'=>str_repeat('a',64),'snapshotDigest'=>str_repeat('f',64),'planDigest'=>str_repeat('f',64),'bodyTokens'=>'다른 토큰','titleTerms'=>[['token'=>'구조','count'=>99]],'recordDigest'=>str_repeat('f',64),'privateExtra'=>'PRIVATE']as$key=>$value){$bad=$a;$bad[$key]=$value;if($key!=='recordDigest')$bad=resign($bad);denied(fn()=>$s->upsert([$p,$bad]));ok($s->snapshot()===$original);}
$bad=$a;$bad['document']['bodyText']='tampered';$bad=resign($bad);denied(fn()=>$s->replace([$bad]));ok($s->snapshot()===$original);
$bad=array_reverse($a,true);denied(fn()=>$s->replace([$bad]));ok($s->snapshot()===$original);
foreach([[$a['id'],$a['id']],['wp:1'],['page:ABOUT'],['page:../about'],['content:'.strtoupper($a['document']['publicId'])],[1],['key'=>$a['id']],[null],['content:'.$a['document']['publicId'].';DELETE']]as$ids){denied(fn()=>$s->remove($ids));ok($s->snapshot()===$original);}
// corpus boundary, atomic union bound, and byte cap: no silent truncation.
$thousand=[];for($i=1;$i<=1000;$i++)$thousand[]=record($i);$full=$s->replace(array_reverse($thousand));ok($full['recordCount']===1000&&$full['records']===$thousand);ok($s->upsert([$thousand[999]])===$full);
$over=$thousand;$over[]=record(1001);denied(fn()=>$s->replace($over));ok($s->snapshot()===$full);denied(fn()=>$s->upsert([record(1001)]));ok($s->snapshot()===$full);denied(fn()=>$s->remove(array_column($over,'id')));ok($s->snapshot()===$full);
$tokens=implode(' ',array_fill(0,3000,str_repeat('x',320)));$body=str_repeat('x',260000);$large=record(1,$body,$tokens);$size=strlen(json_encode($large,JSON_UNESCAPED_UNICODE|JSON_UNESCAPED_SLASHES|JSON_THROW_ON_ERROR));$limit=intdiv(16777216,$size);ok($limit>1&&$limit<1000);
$largeRecords=[];for($i=1;$i<=$limit;$i++)$largeRecords[]=record($i,$body,$tokens);$bounded=$s->replace($largeRecords);ok($bounded['totalBytes']===$size*$limit&&$bounded['totalBytes']<=16777216);ok($bounded['recordCount']===$limit);
$next=record($limit+1,$body,$tokens);denied(fn()=>$s->upsert([$next]));ok($s->snapshot()===$bounded);$over=$largeRecords;$over[]=$next;denied(fn()=>$s->replace($over));ok($s->snapshot()===$bounded);
// Default pinned 128 MiB heap, two distinct near-cap generations retained.
ok(ini_get('memory_limit')==='128M');$replacement=$largeRecords;$replacement[0]=record(1,'y'.substr($body,1),$tokens);$secondLarge=$s->replace($replacement);
ok($secondLarge['generation']!==$bounded['generation']&&$secondLarge['totalBytes']===$bounded['totalBytes']);ok($bounded['records'][0]===$largeRecords[0]);
denied(fn()=>$s->upsert([$next]));ok($s->snapshot()===$secondLarge&&$bounded['records']===$largeRecords);
// Logical generation depends on stable identity and the complete canonical record.
$s->replace([$a,$p]);$generation=$s->snapshot()['generation'];$tokenChanged=record(1,'공개 구조 본문','다른 토큰');ok($s->upsert([$tokenChanged])['generation']!==$generation);
ok($s->replace([$p,$a])['generation']===$generation&&$s->snapshot()['records'][0]['document']['sourceIdentity']===['board'=>16,'idx'=>70]);
ok($s->snapshot()['records'][0]['document']['publishedAt']===null&&$s->snapshot()['records'][1]['document']['bodyText']==="안내\n본문");
$reflection=new ReflectionClass(S::class);ok($reflection->isFinal());$methods=array_map(static fn($m)=>$m->getName(),$reflection->getMethods(ReflectionMethod::IS_PUBLIC));sort($methods);ok($methods===['__construct','remove','replace','snapshot','upsert']);
ok(!defined('ABSPATH')&&!function_exists('get_post')&&!function_exists('wp_remote_post'));
echo "Native search index snapshot assertions passed: $checks\n";
