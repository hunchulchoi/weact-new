<?php
declare(strict_types=1);
$file=__DIR__.'/../../scripts/search/native-search-query-dry-run.php';
if(!is_file($file))throw new RuntimeException('Native search query dry-run missing');
define('WEACT_NATIVE_SEARCH_QUERY_DRY_RUN_LIBRARY_ONLY',true);require_once $file;
require_once __DIR__.'/../../wp-content/plugins/weact-core/src/NativeSearchTokenPlan.php';
ob_start();require __DIR__.'/native-corpus-source-dry-run.php';$fixtureProof=ob_get_clean();
if(!preg_match('/^native corpus dry-run assertions passed: [0-9]+\n$/D',$fixtureProof))throw new RuntimeException('Typed fixture qualification failed');
$checks=0;
function refused(callable $call): void {++$GLOBALS['checks'];ob_start();try{$call();}catch(Throwable $error){$output=ob_get_clean();ok($error instanceof RuntimeException&&$error->getMessage()==='Search query dry-run unavailable'&&$error->getPrevious()===null&&$output==='');return;}ob_end_clean();throw new RuntimeException('Missing query refusal');}
class QueryPDO extends CorpusPDO {
    public bool $withdraw=false,$changed=false;
    public function rowsFor(string $sql,array $bound): array {
        if(str_contains($sql,'weact_contents')&&isset($bound[':publicId0'])){
            $ids=[];foreach($bound as$key=>[$value,$type])if(str_starts_with($key,':publicId'))$ids[]=$value;
            $rows=array_values(array_filter($this->contents,fn($r)=>in_array($r['public_id'],$ids,true)));
            if($this->withdraw)return [];if($this->changed&&$rows)$rows[0]['native_body']='changed current source';return array_slice($rows,0,$bound[':limit'][0]);
        }
        $rows=parent::rowsFor($sql,$bound);if($this->changed&&str_contains($sql,'weact_contents')&&$rows)$rows[0]['native_body']='changed current source';return$rows;
    }
}
class QueryAmbiguousBeginPDO extends QueryPDO {
    public function beginTransaction():bool {++$this->begins;$this->active=true;if($this->fault==='beginThrowActive')throw new RuntimeException('PRIVATE BEGIN');return false;}
}
function analyzer(?callable $during=null,?array &$calls=null): Closure {
    $calls=[];return static function($endpoint)use($during,&$calls){ok($endpoint==='http://opensearch-nori:9200');return new Weact\Nori($endpoint,new Weact\NativeNoriTransport($endpoint,static function($url,$options)use($during,&$calls){
        $calls[]=[$url,$options];ok($url==='http://opensearch-nori:9200/_analyze'&&$options[CURLOPT_FOLLOWLOCATION]===false&&$options[CURLOPT_TIMEOUT_MS]<=3000);
        if($during!==null)$during();$body='{"tokens":[{"token":"구조"}]}';ok($options[CURLOPT_WRITEFUNCTION](null,$body)===strlen($body));return ['status'=>200,'contentType'=>'application/json'];
    },true));};
}
function clean(string $path): void {if(is_link($path)||is_file($path)){unlink($path);return;}if(is_dir($path)){foreach(scandir($path)as$n)if($n!=='.'&&$n!=='..')clean($path.'/'.$n);rmdir($path);}}
$directory='/tmp/weact-query-dry-run-'.bin2hex(random_bytes(12));mkdir($directory,0700);chmod($directory,0700);
try{
    $env=array_replace($env,['WEACT_SEARCH_QUERY_DRY_RUN_ALLOW'=>'1','WEACT_SEARCH_ENDPOINT'=>'http://opensearch-nori:9200','WEACT_ALLOW_STAGE_HTTP'=>'1','WEACT_SEARCH_QUERY'=>' 구조 ','WEACT_SEARCH_QUERY_PAGE'=>'1','WEACT_SEARCH_QUERY_MODE'=>'results','WEACT_SEARCH_SNAPSHOT_DIRECTORY'=>$directory]);
    foreach([['WEACT_SEARCH_QUERY_DRY_RUN_ALLOW','0'],['WEACT_SEARCH_ENDPOINT','https://external.invalid/PRIVATE'],['WEACT_SEARCH_ENDPOINT','http://opensearch-nori:9200/'],['WEACT_ALLOW_STAGE_HTTP','0'],['WEACT_SEARCH_QUERY',''],['WEACT_SEARCH_QUERY',"bad\nquery"],['WEACT_SEARCH_QUERY',"\xff"],['WEACT_SEARCH_QUERY',str_repeat('가',121)],['WEACT_SEARCH_QUERY',str_repeat('x',481)],['WEACT_SEARCH_QUERY_PAGE','01'],['WEACT_SEARCH_QUERY_PAGE','1.0'],['WEACT_SEARCH_QUERY_PAGE','1001'],['WEACT_SEARCH_QUERY_PAGE',''],['WEACT_SEARCH_QUERY_MODE','suggestions'],['WEACT_SEARCH_SOURCE_ENVIRONMENT','production'],['WEACT_DATA_SCOPE','other'],['WEACT_SEARCH_SOURCE_DB_HOST','localhost']]as[$key,$value]){
        $connected=false;$calls=[];refused(fn()=>NativeSearchQueryDryRun::execute(array_replace($env,[$key=>$value]),function()use(&$connected){$connected=true;return new QueryPDO;},analyzer(null,$calls)));ok(!$connected&&$calls===[]&&!file_exists($directory.'/.native-search-snapshot.lock'));
    }
    $db=new QueryPDO;$db->contents=[row()];$db->pages=[pageRow()];
    $clock=new DateTimeImmutable('2026-10-11T00:00:00Z');$documents=(new Weact\NativeContentsSearchSource('weactnew_',fn()=>[row()]))->current(['12345678-1234-4234-8234-123456789abc'],$clock);
    $documents=array_merge($documents,(new Weact\NativePagesSearchSource('weactnew_',fn()=>[pageRow()]))->documents($clock));$records=[];
    foreach($documents as$d)$records[]=Weact\NativeSearchIndexRecord::fromPlan((new Weact\NativeSearchTokenPlan(analyzer()($env['WEACT_SEARCH_ENDPOINT'])))->prepare($d));
    $snapshot=(new Weact\NativeSearchIndexSnapshot)->replace($records);$store=new Weact\NativeSearchFileSnapshotStore($directory);$store->save($snapshot,null);$fileHash=hash_file('sha256',$directory.'/native-search-snapshot.json');$calls=[];$factory=[];
    ob_start();$result=NativeSearchQueryDryRun::execute($env,function($dsn,$user,$password,$options)use($db,&$factory){$factory=[$dsn,$user,$password,$options];return$db;},analyzer(null,$calls));ok(ob_get_clean()==='');
    ok(array_keys($result)===['summary','receipt']);$summary=$result['summary'];$receipt=$result['receipt'];
    ok(array_keys($receipt)===['query','items','page','has_more','terms']&&$receipt['query']==='구조'&&$receipt['terms']===['구조']&&count($receipt['items'])===2&&!$receipt['has_more']);
    ok($summary['checkpoint']==='cp225'&&$summary['result']==='PASS'&&$summary['dryRun']&&$summary['wordPressBootstrap']===false&&$summary['indexWrites']===0&&$summary['customerWrites']===0&&$summary['ddlWrites']===0&&$summary['transactionClosed']);
    ok($summary['recordCount']===2&&$summary['returnedItemCount']===2&&$summary['termCount']===1);
    foreach($receipt['items']as$item)ok(array_keys($item)===['title','excerpt','label','url','title_html','excerpt_html']&&!isset($item['id'],$item['digest'],$item['sourceIdentity']));
    ok(!preg_match('/PRIVATE|SYNTHETIC|mysql:|stage.devfor|page:|content:|snapshotDigest|recordDigest|generation|token/',json_encode($summary)));
    ok($db->rollbacks===1&&!$db->active&&$db->verifications===2&&count($calls)===1);ok($factory[3][PDO::ATTR_PERSISTENT]===false&&$factory[3][PDO::ATTR_TIMEOUT]===5);ok(hash_file('sha256',$directory.'/native-search-snapshot.json')===$fileHash);
    foreach($db->statements as$s){ok($s->closed);if(!$s->verification)ok(str_starts_with($s->sql,'SELECT ')&&!preg_match('/\b(?:INSERT|UPDATE|DELETE|CREATE|DROP|ALTER|FOR UPDATE|LOCK)\b/i',$s->sql));}
    $nativeClock=null;foreach($db->statements as$s){if($s->verification)continue;$stamp=(new DateTimeImmutable($s->bound[':nativeAsOf'][0],new DateTimeZone('UTC')))->format('Y-m-d H:i:s.u');$nativeClock??=$stamp;ok($stamp===$nativeClock);foreach($s->bound as[$value,$type])ok($type===(is_int($value)?PDO::PARAM_INT:PDO::PARAM_STR));}
    foreach([['results','2',0],['results','1000',0],['suggest','1',2]]as[$mode,$page,$count]){$db=new QueryPDO;$db->contents=[row()];$db->pages=[pageRow()];$r=NativeSearchQueryDryRun::execute(array_replace($env,['WEACT_SEARCH_QUERY_PAGE'=>$page,'WEACT_SEARCH_QUERY_MODE'=>$mode]),fn()=>$db,analyzer());ok($r['receipt']['page']===(int)$page&&count($r['receipt']['items'])===$count&&$db->rollbacks===1);}
    $defaults=$env;unset($defaults['WEACT_SEARCH_QUERY_PAGE'],$defaults['WEACT_SEARCH_QUERY_MODE']);$db=new QueryPDO;$r=NativeSearchQueryDryRun::execute($defaults,fn()=>$db,analyzer());ok($r['receipt']['page']===1&&$r['receipt']['items']===[]);
    $db=new QueryPDO;$r=NativeSearchQueryDryRun::execute(array_replace($env,['WEACT_SEARCH_SOURCE_REMOTE_ALLOW'=>'0','WEACT_SEARCH_SOURCE_INTERNAL_ALLOW'=>'1','WEACT_SEARCH_SOURCE_DB_HOST'=>'mariadb']),fn()=>$db,analyzer());ok($r['summary']['transactionClosed']);
    // Changed/withdrawn content is omitted before output; current page survives.
    foreach(['withdraw','changed']as$flag){$db=new QueryPDO;$db->contents=[row()];$db->pages=[pageRow()];$db->$flag=true;$r=NativeSearchQueryDryRun::execute($env,fn()=>$db,analyzer());ok(count($r['receipt']['items'])===1&&$r['receipt']['items'][0]['url']==='/?view=about'&&$db->rollbacks===1);}
    foreach(['session','begin','readonly','lateReadonly','isolation','deadline','lateDeadline','verifyQuery','verifyExtra','driver','attributes','prepare','bind','execute','fetch','silent','close','rollback','rollbackThrow','contentChanged','pageChanged']as$fault){$db=new QueryPDO;$db->fault=$fault;$db->contents=[row()];$db->pages=[pageRow()];refused(fn()=>NativeSearchQueryDryRun::execute($env,fn()=>$db,analyzer()));if(!in_array($fault,['session','begin'],true))ok($db->rollbacks===1);ok(hash_file('sha256',$directory.'/native-search-snapshot.json')===$fileHash);}
    foreach([true,1,'0',null]as$persistent){$db=new QueryPDO;$db->persistent=$persistent;refused(fn()=>NativeSearchQueryDryRun::execute($env,fn()=>$db,analyzer()));ok($db->begins===0&&$db->rollbacks===0);}
    $db=new QueryPDO;$db->active=true;refused(fn()=>NativeSearchQueryDryRun::execute($env,fn()=>$db,analyzer()));ok($db->commands===[]&&$db->rollbacks===0);
    foreach(['beginFalseActive','beginThrowActive']as$fault){$db=new QueryAmbiguousBeginPDO;$db->fault=$fault;refused(fn()=>NativeSearchQueryDryRun::execute($env,fn()=>$db,analyzer()));ok($db->rollbacks===1&&!$db->active);}
    $db=new QueryPDO;refused(fn()=>NativeSearchQueryDryRun::execute($env,fn()=>$db,fn()=>null));ok($db->rollbacks===1&&!$db->active);
    $db=new QueryPDO;refused(fn()=>NativeSearchQueryDryRun::execute($env,fn()=>$db,analyzer(static function(){throw new RuntimeException('PRIVATE ANALYZER');})));ok($db->rollbacks===1&&!$db->active);
    $db=new QueryPDO;refused(fn()=>NativeSearchQueryDryRun::execute($env,fn()=>$db,analyzer(),fn()=>true));ok($db->begins===0&&$db->rollbacks===0);
    $db=new QueryPDO;$db->contents=[row()];$stop=false;refused(fn()=>NativeSearchQueryDryRun::execute($env,fn()=>$db,analyzer(static function()use(&$stop){$stop=true;}),static function()use(&$stop){return$stop;}));ok($db->rollbacks===1&&!$db->active&&count($db->statements)===1&&hash_file('sha256',$directory.'/native-search-snapshot.json')===$fileHash);
    $db=new QueryPDO;refused(fn()=>NativeSearchQueryDryRun::execute($env,fn()=>$db,analyzer(),static function()use($db){if($db->rollbacks>0)throw new RuntimeException('PRIVATE CANCEL');return false;}));ok($db->rollbacks===1&&!$db->active);
    foreach([5,5.0,'5','5.000000']as$limit){$db=new QueryPDO;$db->limitReport=$limit;ok(NativeSearchQueryDryRun::execute($env,fn()=>$db,analyzer())['summary']['transactionClosed']);}
    foreach(['05',true,6,'5.0000000']as$limit){$db=new QueryPDO;$db->limitReport=$limit;refused(fn()=>NativeSearchQueryDryRun::execute($env,fn()=>$db,analyzer()));ok($db->rollbacks===1&&!$db->active);}
    $db=new QueryPDO;$db->persistent=0;ok(NativeSearchQueryDryRun::execute($env,fn()=>$db,analyzer())['summary']['transactionClosed']);
    // A deliberately persisted valid empty generation is different from a
    // corrupt/missing file, and never gains invented source rows.
    $empty=(new Weact\NativeSearchIndexSnapshot)->snapshot();$store->save($empty,$snapshot['generation']);$db=new QueryPDO;$db->contents=[row()];$r=NativeSearchQueryDryRun::execute($env,fn()=>$db,analyzer());ok($r['summary']['recordCount']===0&&$r['receipt']['items']===[]&&count($db->statements)===2);$store->save($snapshot,$empty['generation']);
    // Invalid/deleted files are failures; no fake empty result or file repair.
    $path=$directory.'/native-search-snapshot.json';$raw=file_get_contents($path);foreach(['','{}',substr($raw,0,-1)]as$body){file_put_contents($path,$body);$db=new QueryPDO;refused(fn()=>NativeSearchQueryDryRun::execute($env,fn()=>$db,analyzer()));ok($db->rollbacks===1&&!$db->active&&file_get_contents($path)===$body);}
    unlink($path);$db=new QueryPDO;refused(fn()=>NativeSearchQueryDryRun::execute($env,fn()=>$db,analyzer()));ok($db->rollbacks===1&&!file_exists($path));
    $method=new ReflectionMethod(NativeSearchQueryDryRun::class,'check');refused(fn()=>$method->invoke(null,0,null));
    ok(!defined('ABSPATH')&&!class_exists('WP_Post')&&!function_exists('get_post')&&!function_exists('wp_remote_post'));
}finally{clean($directory);}
ok(!file_exists($directory));echo "Native search query dry-run assertions passed: $checks\n";
