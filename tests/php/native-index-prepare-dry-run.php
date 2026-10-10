<?php
declare(strict_types=1);
$file=__DIR__.'/../../scripts/search/native-index-prepare-dry-run.php';
if(!is_file($file))throw new RuntimeException('Native index preparation missing');
define('WEACT_NATIVE_INDEX_PREPARE_DRY_RUN_LIBRARY_ONLY',true);require_once $file;
// Reuse the frozen typed PDO fixture, consuming its fixed proof privately.
ob_start();require __DIR__.'/native-corpus-source-dry-run.php';$prior=ob_get_clean();
if(!preg_match('/^native corpus dry-run assertions passed: [0-9]+\n$/D',$prior))throw new RuntimeException('Typed fixture qualification failed');
$checks=0;
function refused(callable $call): void {
    ++$GLOBALS['checks'];ob_start();try{$call();}catch(Throwable $error){
        $output=ob_get_clean();ok($error instanceof RuntimeException&&$error->getMessage()==='Search index preparation unavailable'&&$error->getPrevious()===null&&$output==='');return;
    }ob_end_clean();throw new RuntimeException('Missing preparation refusal');
}
class PreparePDO extends CorpusPDO {
    public bool $withdrawAfterAnalysis=false,$changeAfterAnalysis=false,$withdrawPageAfterAnalysis=false,$changePageAfterAnalysis=false;
    public function beginTransaction(): bool {
        if(in_array($this->fault,['beginActiveFalse','beginActiveThrow'],true)){++$this->begins;$this->active=true;if($this->fault==='beginActiveThrow')throw new RuntimeException('PRIVATE BEGIN');return false;}
        return parent::beginTransaction();
    }
    public function rowsFor(string $sql,array $bound): array {
        if(str_contains($sql,'weact_contents')&&isset($bound[':publicId0'])){
            $ids=[];foreach($bound as$key=>[$value,$type])if(str_starts_with($key,':publicId'))$ids[]=$value;
            $rows=array_values(array_filter($this->contents,fn($row)=>in_array($row['public_id'],$ids,true)));
            if($this->withdrawAfterAnalysis)return [];
            if($this->changeAfterAnalysis&&$rows)$rows[0]['native_body']='changed after analyzer';return array_slice($rows,0,$bound[':limit'][0]);
        }
        $rows=parent::rowsFor($sql,$bound);
        if(!str_contains($sql,'weact_contents')){if($this->withdrawPageAfterAnalysis)return [];if($this->changePageAfterAnalysis&&$rows)$rows[0]['post_content']='page changed after analyzer';}
        if(str_contains($sql,'weact_contents')&&$this->changeAfterAnalysis&&isset($bound[':owner0'])&&$rows)$rows[0]['native_body']='changed after analyzer';
        return $rows;
    }
}
function analyzer(?callable $during=null,?array &$calls=null): Closure {
    $calls=[];return static function($endpoint)use($during,&$calls){
        ok($endpoint==='http://opensearch-nori:9200');
        $wire=static function($url,$options)use($during,&$calls){
            $calls[]=[$url,$options];ok($url==='http://opensearch-nori:9200/_analyze'&&$options[CURLOPT_FOLLOWLOCATION]===false&&$options[CURLOPT_TIMEOUT_MS]<=3000);
            if($during!==null)$during();$raw='{"tokens":[{"token":"동물"},{"token":"구조"},{"token":"동물"}]}';
            ok($options[CURLOPT_WRITEFUNCTION](null,$raw)===strlen($raw));return ['status'=>200,'contentType'=>'application/json'];
        };
        return new Weact\Nori($endpoint,new Weact\NativeNoriTransport($endpoint,$wire,true));
    };
}
$env=array_replace($env,['WEACT_SEARCH_INDEX_PREPARE_DRY_RUN_ALLOW'=>'1','WEACT_SEARCH_ENDPOINT'=>'http://opensearch-nori:9200','WEACT_ALLOW_STAGE_HTTP'=>'1']);
foreach([['WEACT_SEARCH_INDEX_PREPARE_DRY_RUN_ALLOW','0'],['WEACT_SEARCH_ENDPOINT','https://external.invalid'],['WEACT_SEARCH_ENDPOINT','http://opensearch-nori:9200/'],['WEACT_SEARCH_ENDPOINT','http://user:secret@opensearch-nori:9200'],['WEACT_ALLOW_STAGE_HTTP','0'],['WEACT_SEARCH_SOURCE_ENVIRONMENT','production'],['WEACT_DATA_SCOPE','other'],['WEACT_SEARCH_SOURCE_DB_HOST','localhost']]as[$key,$value]){$called=false;refused(fn()=>NativeIndexPrepareDryRun::execute(array_replace($env,[$key=>$value]),function()use(&$called){$called=true;return new PreparePDO;},null,analyzer()));ok(!$called);}
$db=new PreparePDO;$calls=[];ob_start();$empty=NativeIndexPrepareDryRun::execute($env,fn()=>$db,null,analyzer(null,$calls));ok(ob_get_clean()==='');ok($empty['documentCount']===0&&$empty['contentsCount']===0&&$empty['pagesCount']===0&&$empty['recordBytes']===0&&$empty['tokenCount']===0&&$calls===[]);ok($empty['generationDigest']===(new Weact\NativeSearchIndexSnapshot())->snapshot()['generation']);ok($empty['transactionClosed']&&$db->rollbacks===1&&!$db->active&&$db->verifications===2);
$db=new PreparePDO;$db->contents=[row()];$meta=[['id'=>'1','key'=>'_weact_cms_imported','value'=>'1']];$db->pages=[pageRow('about',40,$meta),pageRow('volunteer',41),pageRow('donate',42),pageRow('stories',43)];$calls=[];$factory=[];
ob_start();$summary=NativeIndexPrepareDryRun::execute($env,function($dsn,$user,$password,$options)use($db,&$factory){$factory=[$dsn,$user,$password,$options];return $db;},null,analyzer(null,$calls));ok(ob_get_clean()==='');
ok($summary['contentsCount']===1&&$summary['pagesCount']===4&&$summary['documentCount']===5&&$summary['batches']===1);ok($summary['unknownDateCounts']===['contents'=>1,'pages'=>1,'total'=>2]&&$summary['sourceIdentityCount']===1);ok($summary['tokenCount']===45&&$summary['termCount']===30&&$summary['tokenBytes']===300&&$summary['recordBytes']>0);ok(count($calls)===15);
ok($summary['checkpoint']==='cp210'&&$summary['complete']&&$summary['dryRun']&&$summary['indexWrites']===0&&$summary['customerWrites']===0&&$summary['ddlWrites']===0&&$summary['wordPressBootstrap']===false);ok(!preg_match('/PRIVATE|SYNTHETIC|mysql:|stage.devfor|한국어|12345678|page:|content:|source_url|opensearch/',json_encode($summary)));ok($factory[3][PDO::ATTR_PERSISTENT]===false&&$factory[3][PDO::ATTR_TIMEOUT]===5);ok($db->rollbacks===1&&!$db->active&&$db->verifications===2);
$clock=null;$sourceReads=0;foreach($db->statements as$s){ok($s->closed);if($s->verification)continue;++$sourceReads;ok(str_starts_with($s->sql,'SELECT ')&&!preg_match('/\b(?:INSERT|UPDATE|DELETE|ALTER|CREATE|DROP|FOR UPDATE|LOCK)\b/i',$s->sql));$stamp=(new DateTimeImmutable($s->bound[':nativeAsOf'][0],new DateTimeZone('UTC')))->format('Y-m-d H:i:s.u');$clock??=$stamp;ok($stamp===$clock);}ok($sourceReads===8);
// Expected generation comes from the real source/plan/record/snapshot classes.
$now=new DateTimeImmutable('2026-10-11T00:00:00Z');$docs=(new Weact\NativeContentsSearchSource('weactnew_',fn()=>[row()]))->batch(0,100,$now)['documents'];$docs=array_merge($docs,(new Weact\NativePagesSearchSource('weactnew_',fn()=>$db->pages))->documents($now));$records=[];foreach($docs as$d)$records[]=Weact\NativeSearchIndexRecord::fromPlan((new Weact\NativeSearchTokenPlan(analyzer()($env['WEACT_SEARCH_ENDPOINT'])))->prepare($d));$expected=(new Weact\NativeSearchIndexSnapshot())->replace($records);ok($summary['generationDigest']===$expected['generation']&&$summary['recordBytes']===$expected['totalBytes']);
// Streaming cursor and current lookup are separate native prepared reads.
$db=new PreparePDO;$first=row();$second=row(2,metadata(['_weact_public_id'=>'22345678-1234-4234-8234-123456789abc']));$second['public_id']='22345678-1234-4234-8234-123456789abc';$second['native_id']='13';$db->contents=[$first,$second];$result=NativeIndexPrepareDryRun::execute(array_replace($env,['WEACT_SEARCH_SOURCE_LIMIT'=>'1']),fn()=>$db,null,analyzer());ok($result['contentsCount']===2&&$result['batches']===3&&$db->rollbacks===1);
foreach(['withdraw','change','cancel','analysisError']as$case){$db=new PreparePDO;$db->contents=[row()];$stop=false;$during=static function()use($db,$case,&$stop){if($case==='withdraw')$db->withdrawAfterAnalysis=true;if($case==='change')$db->changeAfterAnalysis=true;if($case==='cancel')$stop=true;if($case==='analysisError')throw new RuntimeException('PRIVATE ANALYZER');};$cancelled=static function()use(&$stop){return $stop;};refused(fn()=>NativeIndexPrepareDryRun::execute($env,fn()=>$db,null,analyzer($during),$cancelled));ok($db->rollbacks===1&&!$db->active);}
foreach(['session','begin','readonly','lateReadonly','isolation','deadline','lateDeadline','verifyQuery','verifyExtra','driver','attributes','prepare','bind','execute','fetch','silent','close','rollback','rollbackThrow','contentChanged','pageChanged']as$fault){$db=new PreparePDO;$db->fault=$fault;$db->contents=[row()];$db->pages=[pageRow()];refused(fn()=>NativeIndexPrepareDryRun::execute($env,fn()=>$db,null,analyzer()));if(!in_array($fault,['session','begin'],true))ok($db->rollbacks===1);}
// A failed BEGIN can still leave this owned connection active; never leak it.
foreach(['beginActiveFalse','beginActiveThrow']as$fault){$db=new PreparePDO;$db->fault=$fault;refused(fn()=>NativeIndexPrepareDryRun::execute($env,fn()=>$db,null,analyzer()));ok($db->begins===1&&$db->rollbacks===1&&!$db->active);}
foreach([true,1,'0',null]as$persistent){$db=new PreparePDO;$db->persistent=$persistent;refused(fn()=>NativeIndexPrepareDryRun::execute($env,fn()=>$db,null,analyzer()));ok($db->begins===0&&$db->rollbacks===0);}
$db=new PreparePDO;$db->active=true;refused(fn()=>NativeIndexPrepareDryRun::execute($env,fn()=>$db,null,analyzer()));ok($db->commands===[]&&$db->rollbacks===0);
$db=new PreparePDO;$db->contents=[row()];$db->pages=[pageRow()];refused(fn()=>NativeIndexPrepareDryRun::execute(array_replace($env,['WEACT_SEARCH_SOURCE_MAX_DOCUMENTS'=>'1']),fn()=>$db,null,analyzer()));ok($db->rollbacks===1&&!$db->active);
$db=new PreparePDO;$db->contents=[row()];refused(fn()=>NativeIndexPrepareDryRun::execute(array_replace($env,['WEACT_SEARCH_SOURCE_LIMIT'=>'1','WEACT_SEARCH_SOURCE_MAX_BATCHES'=>'1']),fn()=>$db,null,analyzer()));ok($db->rollbacks===1&&!$db->active);
// Trusted factory seam still obeys exact callbacks and whole-batch conservation.
$sourceFactory=static function($pdo,$prefix){ok($pdo instanceof PDO&&$prefix==='weactnew_');$c=new Weact\NativePdoContentsSearchSource($pdo,$prefix);$p=new Weact\NativePdoPagesSearchSource($pdo,$prefix);return ['contentsBatch'=>[$c,'batch'],'contentsCurrent'=>[$c,'current'],'pagesDocuments'=>[$p,'documents']];};
$db=new PreparePDO;$db->contents=[row()];ok(NativeIndexPrepareDryRun::execute($env,fn()=>$db,$sourceFactory,analyzer())['documentCount']===1);
foreach([null,[],['contentsBatch'=>fn()=>[]]]as$value){$db=new PreparePDO;refused(fn()=>NativeIndexPrepareDryRun::execute($env,fn()=>$db,fn()=>$value,analyzer()));ok($db->rollbacks===1&&!$db->active);}
$db=new PreparePDO;$db->contents=[row()];refused(fn()=>NativeIndexPrepareDryRun::execute($env,fn()=>$db,null,fn()=>null));ok($db->rollbacks===1&&!$db->active);
// Late fixed-page withdrawal/change discards the earlier content generation too.
foreach(['withdraw','change']as$case){$db=new PreparePDO;$db->contents=[row()];$db->pages=[pageRow()];$during=static function()use($db,$case){if($db->verifications===1&&count($db->statements)>=7){if($case==='withdraw')$db->withdrawPageAfterAnalysis=true;else $db->changePageAfterAnalysis=true;}};refused(fn()=>NativeIndexPrepareDryRun::execute($env,fn()=>$db,null,analyzer($during)));ok($db->rollbacks===1&&!$db->active);}
// Configuration readbacks remain exact; an inherited transaction is untouched.
foreach([5,5.0,'5','5.000000']as$value){$db=new PreparePDO;$db->limitReport=$value;ok(NativeIndexPrepareDryRun::execute($env,fn()=>$db,null,analyzer())['transactionClosed']);}
foreach(['05',4,6,true,'5.0000000']as$value){$db=new PreparePDO;$db->limitReport=$value;refused(fn()=>NativeIndexPrepareDryRun::execute($env,fn()=>$db,null,analyzer()));ok($db->rollbacks===1&&!$db->active);}
$db=new PreparePDO;$db->persistent=0;ok(NativeIndexPrepareDryRun::execute($env,fn()=>$db,null,analyzer())['complete']);
$internal=array_replace($env,['WEACT_SEARCH_SOURCE_REMOTE_ALLOW'=>'0','WEACT_SEARCH_SOURCE_INTERNAL_ALLOW'=>'1','WEACT_SEARCH_SOURCE_DB_HOST'=>'mariadb']);$db=new PreparePDO;ok(NativeIndexPrepareDryRun::execute($internal,fn()=>$db,null,analyzer())['complete']);
$db=new PreparePDO;refused(fn()=>NativeIndexPrepareDryRun::execute($env,fn()=>$db,null,analyzer(),fn()=>true));ok($db->begins===0&&$db->commands===[]);
// A trusted seam may not supply duplicates, private extras or moving cursors.
$sourceDoc=$docs[0];foreach(['duplicate','badCursor','extraBatch','invalidDoc','missingCurrent']as$case){$db=new PreparePDO;$step=0;$factory=static function()use($sourceDoc,$case,&$step){return [
    'contentsBatch'=>static function()use($sourceDoc,$case,&$step){++$step;if($case==='badCursor')return ['documents'=>[$sourceDoc],'nextCursor'=>0];if($case==='extraBatch')return ['documents'=>[],'nextCursor'=>null,'privateExtra'=>'PRIVATE'];$doc=$sourceDoc;if($case==='invalidDoc')$doc['privateExtra']='PRIVATE';return ['documents'=>[$doc],'nextCursor'=>$case==='duplicate'&&$step===1?1:null];},
    'contentsCurrent'=>static fn()=>$case==='missingCurrent'?[]:[$sourceDoc],
    'pagesDocuments'=>static fn()=>[],
];};refused(fn()=>NativeIndexPrepareDryRun::execute($env,fn()=>$db,$factory,analyzer()));ok($db->rollbacks===1&&!$db->active);}
// The shared hard corpus limit rejects 1001, without returning a truncated PASS.
$counter=0;$db=new PreparePDO;$factory=static function()use(&$counter,$sourceDoc){$latest=[];return [
    'contentsBatch'=>static function()use(&$counter,$sourceDoc,&$latest){$latest=[];for($i=0;$i<100&&$counter<1001;$i++){$doc=$sourceDoc;$uuid='abcdef12-1234-4234-8234-'.str_pad((string)++$counter,12,'0',STR_PAD_LEFT);$doc['publicId']=$uuid;$doc['id']='content:'.$uuid;$doc['url']='/?content='.$uuid;unset($doc['digest']);$doc['digest']=hash('sha256',json_encode($doc,JSON_UNESCAPED_UNICODE|JSON_UNESCAPED_SLASHES|JSON_THROW_ON_ERROR));$latest[]=$doc;}return ['documents'=>$latest,'nextCursor'=>$counter<1001?$counter:null];},
    'contentsCurrent'=>static function()use(&$latest){return $latest;},'pagesDocuments'=>static fn()=>[],
];};refused(fn()=>NativeIndexPrepareDryRun::execute($env,fn()=>$db,$factory,analyzer()));ok($counter===1001&&$db->rollbacks===1&&!$db->active);
// Existing 16 MiB snapshot bound is enforced by the actual integrated store.
$counter=0;$db=new PreparePDO;$largeDoc=$sourceDoc;$largeDoc['bodyText']=str_repeat('x',260000);$factory=static function()use(&$counter,$largeDoc){$latest=[];return [
    'contentsBatch'=>static function()use(&$counter,$largeDoc,&$latest){$latest=[];for($i=0;$i<20&&$counter<75;$i++){$doc=$largeDoc;$uuid='abcdef12-1234-4234-8234-'.str_pad((string)++$counter,12,'0',STR_PAD_LEFT);$doc['publicId']=$uuid;$doc['id']='content:'.$uuid;$doc['url']='/?content='.$uuid;unset($doc['digest']);$doc['digest']=hash('sha256',json_encode($doc,JSON_UNESCAPED_UNICODE|JSON_UNESCAPED_SLASHES|JSON_THROW_ON_ERROR));$latest[]=$doc;}return ['documents'=>$latest,'nextCursor'=>$counter<75?$counter:null];},
    'contentsCurrent'=>static function()use(&$latest){return $latest;},'pagesDocuments'=>static fn()=>[],
];};refused(fn()=>NativeIndexPrepareDryRun::execute(array_replace($env,['WEACT_SEARCH_SOURCE_LIMIT'=>'20']),fn()=>$db,$factory,analyzer()));ok($counter===75&&$db->rollbacks===1&&!$db->active);
// Monotonic expired-budget refusal is tested without a 300-second sleep.
$method=new ReflectionMethod(NativeIndexPrepareDryRun::class,'check');refused(fn()=>$method->invoke(null,0,null));
ok(defined('WEACT_NATIVE_CONTENTS_SEARCH_DRY_RUN_LIBRARY_ONLY')&&!defined('ABSPATH')&&!function_exists('get_post')&&!function_exists('wp_remote_post'));echo "Native index preparation assertions passed: $checks\n";
