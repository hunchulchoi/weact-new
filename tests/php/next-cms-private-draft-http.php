<?php
declare(strict_types=1);
// Exercise actual native creation in a separate, in-memory harness namespace.
// Only date/grant observations cross the child boundary; no session bytes do.
if (($argv[1]??'')==='--native-create-date') {
 $argv[1]='create';ob_start();require __DIR__.'/next-cms-draft-pilot.php';ob_end_clean();
 resetPilot();$native=Weact\CmsCreate::create(createInput());
 if(!is_array($native)||$inserts!==1||$wpdb->active!==0)throw new RuntimeException('Synthetic native create failed');
 echo json_encode(['publishedAt'=>$native['publishedAt'],'status'=>$native['status'],'publicUrl'=>$native['publicUrl'],'operations'=>$native['operations']],JSON_THROW_ON_ERROR);exit;
} else {
define('WEACT_PRIVATE_DRAFT_HTTP_LIBRARY_ONLY',true);
require __DIR__.'/../../scripts/fixtures/next-cms-private-draft-http.php';
require __DIR__.'/../../wp-content/plugins/weact-core/src/CmsEditorBody.php';
require __DIR__.'/../../wp-content/plugins/weact-core/src/CmsEditorTable.php';
$assertions=0;
function check(bool $ok,string $label):void{global $assertions;$assertions++;if(!$ok)throw new RuntimeException($label);}
function context():array{static $expires=null;$expires??=time()+600;return['run'=>'11111111-1111-4111-8111-111111111111','origin'=>'http://weact-cms-fixture-11111111-1111-4111-8111-111111111111-next:3000','publicOrigin'=>'https://weact-new.devfor.link','cookieName'=>'wordpress_logged_in_'.str_repeat('a',32),'cookieValue'=>'nextcms_write_11111111111141118111111111111111|'.$expires.'|CREDENTIAL_CANARY|'.str_repeat('a',64),'actorId'=>7,'rootId'=>10,'publicId'=>'22222222-2222-4222-8222-222222222222','expiresAt'=>$expires];}
function document(int $id=10):array{return['id'=>'wp:'.$id,'source'=>'wordpress','sourceId'=>$id,'publicId'=>$id===10?context()['publicId']:'33333333-3333-4333-8333-333333333333','resource'=>'stories.rescue','title'=>'합성 CMS 초안','status'=>'draft','category'=>'rescue','author'=>'합성 CMS 작성 계정','createdAt'=>'2026-10-10T06:00:00Z','modifiedAt'=>'2026-10-10T06:00:00Z','publishedAt'=>null,'publicUrl'=>null,'version'=>'sha256:'.str_repeat('a',64),'operations'=>['view'=>true,'create'=>false,'edit'=>true,'delete'=>false],'html'=>'<p>합성 CMS 작성 검수</p>','compatibility'=>['editable'=>true,'warnings'=>[]],'featuredPhoto'=>null,'lifecycle'=>['publish'=>false,'unpublish'=>false],'trash'=>['trash'=>false,'untrash'=>false],'visibility'=>['private'=>false,'draft'=>false,'schedule'=>false,'cancelSchedule'=>false],'scheduledAt'=>null];}
function response(array $value,array $extra=[]):array{return['status'=>200,'headers'=>['content-type'=>'application/json; charset=utf-8','cache-control'=>'private, no-store','vary'=>'Cookie','x-content-type-options'=>'nosniff']+$extra,'body'=>json_encode($value,JSON_THROW_ON_ERROR|JSON_UNESCAPED_UNICODE|JSON_UNESCAPED_SLASHES)];}
function adapter(array &$calls,?callable $transform=null):callable{
 $root=document();$created=null;
 return static function(array $request)use(&$calls,&$created,$root,$transform):array{
  $calls[]=$request;$path=parse_url($request['url'],PHP_URL_PATH);$body=$request['body']===null?null:json_decode($request['body'],true,32,JSON_THROW_ON_ERROR);
  if($path==='/api/cms/workspace')$value=['actor'=>['id'=>7,'label'=>'합성 CMS 작성 계정'],'writesEnabled'=>true,'resources'=>[['id'=>'stories.rescue','label'=>'구조 소식','group'=>'소식','type'=>'stories','placement'=>'소식','publicUrl'=>'https://weact-new.devfor.link/?view=stories&tab=rescue','bulkPublication'=>false,'operations'=>['view'=>true,'create'=>true,'edit'=>false,'delete'=>false]]]];
  elseif($path==='/api/cms/items'){$docs=$created===null?[$root]:[$root,$created];$value=['items'=>array_map(static function($d){foreach(['html','compatibility','featuredPhoto','lifecycle','trash','visibility','scheduledAt']as$k)unset($d[$k]);return$d;},$docs),'total'=>count($docs),'page'=>1,'perPage'=>20,'hasMore'=>false];}
  elseif($path==='/api/cms/detail')$value=str_contains($request['url'],'wp%3A10')?$root:$created;
  elseif($path==='/api/cms/create'){$created=document(11);$created['title']=$body['title'];$value=$created;}
  elseif($path==='/api/cms/save'){$created['title']=$body['title'];$created['html']=$body['html'];$created['version']='sha256:'.str_repeat('b',64);$value=$created;}
  elseif($path==='/api/cms/content/wp%3A11/preview'){$value=array_intersect_key($created,array_flip(['resource','id','version','title','html']));$value['html']=str_replace(' data-weact-table="1"','',$value['html']);}
  else throw new RuntimeException('CREDENTIAL_CANARY');
  $result=response($value,$path==='/api/cms/content/wp%3A11/preview'?['x-robots-tag'=>'noindex, nofollow, noarchive']:[]);
  return$transform?$transform($result,$request,count($calls)):$result;
 };
}
function refused(array $ctx,?callable $change=null):void{$calls=[];try{NextCmsPrivateDraftHttp::qualify($ctx,adapter($calls,$change));check(false,'invalid workflow accepted');}catch(Throwable $e){check($e->getMessage()==='Private CMS draft HTTP refused'&&$e->getPrevious()===null,'fixed safe error');}if($change===null)check($calls===[],'invalid context refuses before HTTP');check(!str_contains(json_encode($calls?array_keys($calls):[]),'CREDENTIAL_CANARY'),'proof contains no credentials');}
require __DIR__.'/../../wp-content/plugins/weact-core/src/CmsBridge.php';
$method=new ReflectionMethod(Weact\CmsBridge::class,'ops');$nativeResourceOps=$method->invoke(null,null,'stories.rescue');check($nativeResourceOps['edit']===false,'actual native workspace without a selected post has no object edit grant');
$calls=[];$result=NextCmsPrivateDraftHttp::qualify(context(),adapter($calls));
check($result['result']==='PASS'&&$result['mockWorkflowVerified']===true&&$result['actualHttpAcceptance']===false,'synthetic scope explicit');
check(count($calls)===9&&$result['createRequests']===1&&$result['draftSaveRequests']===1&&$result['publishRequests']===0,'fixed nine request sequence');
check(!str_contains(json_encode($result),'CREDENTIAL_CANARY')&&!str_contains(json_encode($result),'합성 CMS'),'safe output no credential or title/body');
foreach($calls as$r){check(str_starts_with($r['url'],context()['origin'].'/api/cms/'),'only own Next origin');check($r['headers']['Cookie']===context()['cookieName'].'='.context()['cookieValue'],'current cookie only');check($r['timeoutMs']>0&&$r['timeoutMs']<=15000&&$r['maxBytes']===65536,'bounded wire contract');}
$posts=array_values(array_filter($calls,fn($r)=>$r['method']==='POST'));check(count($posts)===3,'create save preview only');$saved=json_decode($posts[1]['body'],true);check($saved['intent']==='draft'&&$saved['version']==='sha256:'.str_repeat('a',64),'actual BlogEditor draft input CAS');check(str_contains($saved['html'],'data-weact-table="1"'),'validated marked table payload');check($posts[0]['headers']['Origin']==='https://weact-new.devfor.link','public CSRF origin');check($saved['mutationId']!==json_decode($posts[0]['body'],true)['mutationId'],'independent operation UUIDs');
$table=substr($saved['html'],strpos($saved['html'],'<table'));$native=Weact\CmsEditorTable::fromWire($table);check(is_array($native)&&$native['blockName']==='core/table'&&$native['attrs']===['weactNextCms'=>1],'actual native table validator accepts exact payload');check($native['innerHTML']==="\n".'<figure class="wp-block-table">'.str_replace(' data-weact-table="1"','',$table).'</figure>'."\n",'actual native marked table bytes unchanged');
foreach([
 ['origin','https://foreign.invalid'],['origin','http://weact-cms-fixture-other-next:3000'],['run',strtoupper(context()['run'])],['publicOrigin','https://foreign.invalid'],['rootId',0],['actorId',1.0],['publicId','invalid'],['expiresAt',time()-1],['cookieName','wordpress_logged_in_bad'],['cookieValue',"a\r\nInjected: yes"]
]as[$key,$bad]){if($key==='run'&&$bad===context()['run'])$bad='11111111-1111-4111-8111-11111111111A';refused(array_replace(context(),[$key=>$bad]));}
refused(context()+['password'=>'CREDENTIAL_CANARY']);
foreach([
 static fn($r,$q,$n)=>$n===1?array_replace($r,['status'=>302,'headers'=>$r['headers']+['location'=>'https://foreign.invalid']]):$r,
 static fn($r,$q,$n)=>$n===1?array_replace($r,['body'=>str_repeat('x',65537)]):$r,
 static fn($r,$q,$n)=>$n===1?array_replace($r,['body'=>"\xef\xbb\xbf".$r['body']]):$r,
 static fn($r,$q,$n)=>$n===1?array_replace($r,['body'=>str_replace('"id":7','"id":7,"id":7',$r['body'])]):$r,
 static fn($r,$q,$n)=>$n===1?array_replace($r,['body'=>str_replace('"id":7','"id":7,"\\u0069d":7',$r['body'])]):$r,
 static fn($r,$q,$n)=>$n===1?array_replace($r,['body'=>str_replace('"id":7','"id":7.0',$r['body'])]):$r,
 static fn($r,$q,$n)=>$n===2?array_replace($r,['body'=>str_replace('22222222-2222-4222-8222-222222222222','44444444-4444-4444-8444-444444444444',$r['body'])]):$r,
 static fn($r,$q,$n)=>$n===4?array_replace($r,['body'=>str_replace('"draft"','"publish"',$r['body'])]):$r,
 static fn($r,$q,$n)=>$n===7?array_replace($r,['body'=>str_replace(str_repeat('b',64),str_repeat('a',64),$r['body'])]):$r,
 static fn($r,$q,$n)=>$n===8?array_replace($r,['body'=>str_replace('"version":"sha256:'.str_repeat('b',64).'"','"version":"sha256:'.str_repeat('c',64).'"',$r['body'])]):$r,
 static function($r,$q,$n){if($n===9){$v=json_decode($r['body'],true);$v['html']='<img src="https://foreign.invalid">';$r['body']=json_encode($v);}return$r;},
]as$change)refused(context(),$change);
refused(context(),static function($r,$q,$n){if($n===1){$v=json_decode($r['body'],true);$v['resources'][0]['operations']['edit']=true;$r['body']=json_encode($v);}return$r;});
refused(context(),static function($r,$q,$n){if($n===3){$v=json_decode($r['body'],true);$v['operations']['edit']=false;$r['body']=json_encode($v);}return$r;});
refused(context(),static function($r,$q,$n){if($n===3){$v=json_decode($r['body'],true);$v['operations']['create']=true;$r['body']=json_encode($v);}return$r;});
$calls=[];$wire=adapter($calls,static fn($r)=>array_replace($r,['headers'=>$r['headers']+['content-encoding'=>'gzip','content-length'=>'32']]));check(NextCmsPrivateDraftHttp::qualify(context(),$wire)['result']==='PASS','compressed wire length separate from decoded');
refused(context(),static fn($r)=>array_replace($r,['headers'=>$r['headers']+['content-length'=>'1']]));
refused(context(),static fn($r)=>array_replace($r,['headers'=>$r['headers']+['content-encoding'=>'Identity','content-length'=>'1']]));
foreach([401,403,409,503]as$status){$failedCalls=[];try{NextCmsPrivateDraftHttp::qualify(context(),adapter($failedCalls,static fn($r,$q,$n)=>$n===7?array_replace($r,['status'=>$status,'body'=>'CREDENTIAL_CANARY']):$r));check(false,'failed save accepted');}catch(Throwable $e){check($e->getMessage()==='Private CMS draft HTTP refused','save error safe');}check(count($failedCalls)===7,'failed save not retried or followed by reads');check(count(array_filter($failedCalls,fn($q)=>$q['method']==='POST'))===2,'only create and one attempted save');}
$failedCalls=[];try{NextCmsPrivateDraftHttp::qualify(context(),static function($q)use(&$failedCalls){$failedCalls[]=$q;throw new RuntimeException('CREDENTIAL_CANARY');});check(false,'callback exception accepted');}catch(Throwable $e){check($e->getMessage()==='Private CMS draft HTTP refused'&&$e->getPrevious()===null,'callback exception sanitized');}check(count($failedCalls)===1,'callback no retry');
$expiring=context();$expiring['expiresAt']=time()+1;$parts=explode('|',$expiring['cookieValue']);$parts[1]=(string)$expiring['expiresAt'];$expiring['cookieValue']=implode('|',$parts);$expiryCalls=[];$expiryWire=adapter($expiryCalls);try{NextCmsPrivateDraftHttp::qualify($expiring,static function($q)use($expiryWire){usleep(1100000);return$expiryWire($q);});check(false,'late expired session accepted');}catch(Throwable $e){check($e->getMessage()==='Private CMS draft HTTP refused','late response refused');}check(count($expiryCalls)===1,'expiry stops next request');
ob_start();$code=NextCmsPrivateDraftHttp::main();$safe=ob_get_clean();check($code===1&&!str_contains($safe,'CREDENTIAL_CANARY')&&!str_contains($safe,'cookie'),'ordinary CLI refuses safe output');

$baseFailure=['result'=>'FAIL','code'=>'SOURCE_UNAVAILABLE','actualHttpAcceptance'=>false,'cleanupVerified'=>false];
foreach(['0','yes','',false]as$flag){putenv($flag===false?'WEACT_NEXT_CMS_PRIVATE_DIAGNOSTICS':'WEACT_NEXT_CMS_PRIVATE_DIAGNOSTICS='.$flag);check(NextCmsPrivateDraftHttp::failure()===$baseFailure,'diagnostics default and noncanonical flags remain generic');}
putenv('WEACT_NEXT_CMS_PRIVATE_DIAGNOSTICS=1');
$phases=['workspace','items','root-detail','create','created-items','created-detail','save','reopen','preview'];
foreach($phases as$index=>$phase){
 $n=$index+1;$dc=[];try{NextCmsPrivateDraftHttp::qualify(context(),adapter($dc,static fn($r,$q,$at)=>$at===$n?array_replace($r,['status'=>503,'body'=>'CREDENTIAL_CANARY']):$r));check(false,'status failure accepted');}catch(Throwable $e){check($e->getMessage()==='Private CMS draft HTTP refused','status exception generic');}
 check(NextCmsPrivateDraftHttp::failure()===$baseFailure+['diagnostic'=>['phase'=>$phase,'reason'=>'status','status'=>503]],'each fixed HTTP phase and safe numeric status');check(count($dc)===$n,'diagnostic does not retry failed step');
}
foreach([
 ['transport',null,static function($r){throw new RuntimeException('CREDENTIAL_CANARY');}],
 ['headers',200,static fn($r)=>array_replace($r,['headers'=>$r['headers']+['location'=>'https://foreign.invalid/CREDENTIAL_CANARY']])],
 ['json',200,static fn($r)=>array_replace($r,['body'=>'CREDENTIAL_CANARY'])],
 ['dto',200,static function($r){$v=json_decode($r['body'],true);$v['actor']['id']=999;$r['body']=json_encode($v);return$r;}],
 ['status',null,static fn($r)=>array_replace($r,['status'=>true])],
 ['status',null,static fn($r)=>array_replace($r,['status'=>600])],
]as[$reason,$status,$change]){
 $dc=[];try{NextCmsPrivateDraftHttp::qualify(context(),adapter($dc,$change));check(false,'bad HTTP response accepted');}catch(Throwable $e){}
 $safe=NextCmsPrivateDraftHttp::failure();check($safe===$baseFailure+['diagnostic'=>['phase'=>'workspace','reason'=>$reason,'status'=>$status]],'only known reason and bounded status');check(!str_contains(json_encode($safe),'CREDENTIAL_CANARY')&&!str_contains(json_encode($safe),'foreign.invalid'),'no cause URL body cookie or exception in diagnostics');
}
$bad=context();$bad['cookieValue']='CREDENTIAL_CANARY';$dc=[];try{NextCmsPrivateDraftHttp::qualify($bad,adapter($dc));check(false,'bad cookie accepted');}catch(Throwable $e){}
check(NextCmsPrivateDraftHttp::failure()===$baseFailure+['diagnostic'=>['phase'=>'context','reason'=>'context','status'=>null]],'context failure has no HTTP status');check($dc===[],'diagnostics never authorizes request');
$late=context();$late['expiresAt']=time()+1;$parts=explode('|',$late['cookieValue']);$parts[1]=(string)$late['expiresAt'];$late['cookieValue']=implode('|',$parts);$dc=[];$dw=adapter($dc);try{NextCmsPrivateDraftHttp::qualify($late,static function($q)use($dw){usleep(1100000);return$dw($q);});check(false,'expired diagnostic response accepted');}catch(Throwable $e){}
check(NextCmsPrivateDraftHttp::failure()===$baseFailure+['diagnostic'=>['phase'=>'workspace','reason'=>'deadline','status'=>null]],'deadline failure enum no rejected body');
$dc=[];NextCmsPrivateDraftHttp::qualify(context(),adapter($dc));check(!str_contains(json_encode(NextCmsPrivateDraftHttp::failure()),'CREDENTIAL_CANARY'),'success cannot retain private data');
ob_start();$exit=NextCmsPrivateDraftHttp::main();$line=ob_get_clean();$envelope=json_decode(substr($line,strlen('WEACT_PRIVATE_DRAFT_HTTP_JSON=')),true);check($exit===1&&$envelope===$baseFailure+['diagnostic'=>['phase'=>'entry','reason'=>'context','status'=>null]],'main resets diagnostic after previous workflow');
putenv('WEACT_NEXT_CMS_PRIVATE_DIAGNOSTICS=0');

// CmsCreate sets post_date_gmt and CmsBridge projects it even for a draft.
$pipes=[];$child=proc_open([PHP_BINARY,__FILE__,'--native-create-date'],[['pipe','r'],['pipe','w'],['pipe','w']],$pipes);
check(is_resource($child),'actual native date harness started');fclose($pipes[0]);$raw=stream_get_contents($pipes[1]);$errors=stream_get_contents($pipes[2]);fclose($pipes[1]);fclose($pipes[2]);
check(proc_close($child)===0&&$errors==='','actual native create completed offline');$nativeDate=json_decode($raw,true,16,JSON_THROW_ON_ERROR);
check($nativeDate['status']==='draft'&&$nativeDate['publicUrl']===null&&is_string($nativeDate['publishedAt']),'actual draft has date but no public URL');
check($nativeDate['operations']===['view'=>true,'create'=>false,'edit'=>true,'delete'=>false],'actual object grants remain narrow');
$dated=function($r,$q,$n)use($nativeDate){
 $v=json_decode($r['body'],true);
 if($n===5){foreach($v['items']as&$item)if($item['sourceId']===11)$item['publishedAt']=$nativeDate['publishedAt'];unset($item);}
 elseif(in_array($n,[4,6,7,8],true))$v['publishedAt']=$nativeDate['publishedAt'];
 $r['body']=json_encode($v,JSON_THROW_ON_ERROR|JSON_UNESCAPED_UNICODE);return$r;
};
$datedCalls=[];try{$datedResult=NextCmsPrivateDraftHttp::qualify(context(),adapter($datedCalls,$dated));}catch(Throwable $e){echo "Actual native draft date rejected by HTTP oracle\n";throw$e;}
check($datedResult['result']==='PASS'&&count($datedCalls)===9,'native draft date accepted across create list save reopen');
check($datedResult['createRequests']===1&&$datedResult['publishRequests']===0,'dated draft causes no extra mutation');
foreach(['2026-02-30T00:00:00Z','2026-10-11T24:00:00Z','2026-10-11T00:00:00+00:00','0000-01-01T00:00:00Z',123,true]as$badDate){
 $dc=[];try{NextCmsPrivateDraftHttp::qualify(context(),adapter($dc,static function($r,$q,$n)use($badDate){if($n===4){$v=json_decode($r['body'],true);$v['publishedAt']=$badDate;$r['body']=json_encode($v);}return$r;}));check(false,'invalid draft date accepted');}catch(Throwable $e){check($e->getMessage()==='Private CMS draft HTTP refused','invalid date has fixed error');}
 check(count($dc)===4,'invalid create date stops after one create response');
}
foreach(['status'=>'publish','publicUrl'=>'https://weact-new.devfor.link/?content=33333333-3333-4333-8333-333333333333']as$key=>$bad){
 refused(context(),static function($r,$q,$n)use($dated,$key,$bad){$r=$dated($r,$q,$n);if($n===4){$v=json_decode($r['body'],true);$v[$key]=$bad;$r['body']=json_encode($v);}return$r;});
}
$dc=[];try{NextCmsPrivateDraftHttp::qualify(context(),adapter($dc,static function($r,$q,$n)use($dated){$r=$dated($r,$q,$n);if($n===7){$v=json_decode($r['body'],true);$v['publishedAt']='2026-10-12T00:00:00Z';$r['body']=json_encode($v);}return$r;}));check(false,'save changed original date accepted');}catch(Throwable $e){check($e->getMessage()==='Private CMS draft HTTP refused','changed saved date has fixed error');}
check(count($dc)===7,'date-changing save does not reopen or retry');

echo 'Private CMS draft HTTP '.$assertions." assertions passed\n";
}
