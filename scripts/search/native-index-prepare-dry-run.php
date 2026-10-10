<?php
declare(strict_types=1);
if(!defined('WEACT_NATIVE_CONTENTS_SEARCH_DRY_RUN_LIBRARY_ONLY'))define('WEACT_NATIVE_CONTENTS_SEARCH_DRY_RUN_LIBRARY_ONLY',true);
require_once __DIR__.'/native-contents-source-dry-run.php';
$nativeDirectory=NativeSearchModuleLoader::directory();
foreach(['NativePdoPagesSearchSource','NativeSearchTokenPlan','NativeNoriTransport','NativeSearchIndexRecord','NativeSearchIndexSnapshot','NativeSearchCandidateProjector']as$nativeClass)require_once $nativeDirectory.$nativeClass.'.php';
unset($nativeDirectory,$nativeClass);

/** SELECT/analyze/prepare in memory only. No WordPress, persistent index or alias. */
final class NativeIndexPrepareDryRun
{
    private static string $phase='configuration';
    private static bool $stopped=false;
    private const ENDPOINT='http://opensearch-nori:9200';
    private const SECONDS=300;
    private const ENV=['WEACT_SEARCH_SOURCE_DRY_RUN_ALLOW','WEACT_SEARCH_SOURCE_REMOTE_ALLOW','WEACT_SEARCH_SOURCE_INTERNAL_ALLOW',
        'WEACT_SEARCH_SOURCE_ENVIRONMENT','WEACT_DATA_SCOPE','WEACT_SEARCH_SOURCE_TABLE_PREFIX','WEACT_SEARCH_SOURCE_DB_HOST',
        'WEACT_SEARCH_SOURCE_DB_PORT','WEACT_SEARCH_SOURCE_DB_NAME','WEACT_SEARCH_SOURCE_DB_USER','WEACT_SEARCH_SOURCE_DB_PASSWORD',
        'WEACT_SEARCH_SOURCE_LIMIT','WEACT_SEARCH_SOURCE_MAX_BATCHES','WEACT_SEARCH_SOURCE_MAX_DOCUMENTS',
        'WEACT_SEARCH_INDEX_PREPARE_DRY_RUN_ALLOW','WEACT_SEARCH_ENDPOINT','WEACT_ALLOW_STAGE_HTTP'];
    private static function require(bool $valid): void {if(!$valid)throw new RuntimeException('Search index preparation unavailable');}
    private static function check(int $deadline,?callable $shouldStop): void
    {
        self::require(hrtime(true)<$deadline);
        if($shouldStop!==null)self::require($shouldStop()===false);
    }
    private static function verifyTransaction(PDO $pdo): void
    {
        $statement=null;$closed=false;
        try{
            $statement=$pdo->query('SELECT @@session.in_transaction AS active,@@session.tx_read_only AS read_only,@@session.tx_isolation AS isolation,@@session.max_statement_time AS statement_limit');
            self::require($statement instanceof PDOStatement);$row=$statement->fetch(PDO::FETCH_ASSOC);
            self::require(is_array($row)&&array_keys($row)===['active','read_only','isolation','statement_limit']);$limit=$row['statement_limit'];
            $five=in_array($limit,[5,5.0],true)||is_string($limit)&&preg_match('/^5(?:\.0{1,6})?$/D',$limit)===1;
            self::require(in_array($row['active'],[1,'1'],true)&&in_array($row['read_only'],[1,'1'],true)&&$row['isolation']==='READ-COMMITTED'&&$five
                &&$statement->fetch(PDO::FETCH_ASSOC)===false&&$statement->errorCode()==='00000');
        }finally{if($statement instanceof PDOStatement)$closed=$statement->closeCursor();}
        self::require($closed);
    }
    private static function sources(PDO $pdo,string $prefix): array
    {
        $contents=new Weact\NativePdoContentsSearchSource($pdo,$prefix);$pages=new Weact\NativePdoPagesSearchSource($pdo,$prefix);
        return ['contentsBatch'=>[$contents,'batch'],'contentsCurrent'=>[$contents,'current'],'pagesDocuments'=>[$pages,'documents']];
    }
    private static function analyzer(string $endpoint): Weact\Nori
    {
        return new Weact\Nori($endpoint,new Weact\NativeNoriTransport($endpoint,null,true));
    }
    /** The factories and cancellation predicate are trusted test/embedding seams,
     * never environment-selected classes, endpoints, SQL or document input. */
    public static function execute(array $env,callable $pdoFactory,?callable $sourceFactory=null,?callable $analyzerFactory=null,?callable $shouldStop=null): array
    {
        self::$phase='configuration';$pdo=null;$began=false;$beginAttempted=false;$failed=false;$closed=false;$summary=null;
        $deadline=hrtime(true)+self::SECONDS*1000000000;
        try{
            self::require(($env['WEACT_SEARCH_INDEX_PREPARE_DRY_RUN_ALLOW']??null)==='1'&&($env['WEACT_SEARCH_ENDPOINT']??null)===self::ENDPOINT&&($env['WEACT_ALLOW_STAGE_HTTP']??null)==='1');
            $config=NativeContentsSourceDryRun::config($env);$config['maxDocuments']=min(1000,$config['maxDocuments']);self::check($deadline,$shouldStop);
            self::$phase='connection';$pdo=$pdoFactory('mysql:host='.$config['host'].';port='.$config['port'].';dbname='.$config['name'].';charset=utf8mb4',$config['user'],$config['password'],
                [PDO::ATTR_ERRMODE=>PDO::ERRMODE_EXCEPTION,PDO::ATTR_EMULATE_PREPARES=>false,PDO::ATTR_PERSISTENT=>false,PDO::ATTR_TIMEOUT=>5]);
            self::require($pdo instanceof PDO&&in_array($pdo->getAttribute(PDO::ATTR_PERSISTENT),[false,0],true));self::check($deadline,$shouldStop);
            self::$phase='transaction';self::require(!$pdo->inTransaction());
            foreach(['SET SESSION TRANSACTION ISOLATION LEVEL READ COMMITTED','SET SESSION TRANSACTION READ ONLY','SET SESSION max_statement_time=5']as$sql){self::check($deadline,$shouldStop);self::require($pdo->exec($sql)!==false);}
            $beginAttempted=true;self::require($pdo->beginTransaction());$began=true;self::verifyTransaction($pdo);self::check($deadline,$shouldStop);
            $clock=new DateTimeImmutable(gmdate('Y-m-d H:i:s'),new DateTimeZone('UTC'));
            $callbacks=($sourceFactory??[self::class,'sources'])($pdo,$config['prefix']);
            self::require(is_array($callbacks)&&array_keys($callbacks)===['contentsBatch','contentsCurrent','pagesDocuments']);foreach($callbacks as$callback)self::require(is_callable($callback));
            $projector=new Weact\NativeSearchCandidateProjector($callbacks['contentsCurrent'],$callbacks['pagesDocuments']);
            $index=new Weact\NativeSearchIndexSnapshot();$seen=[];$batches=0;$contentsCount=0;$pagesCount=0;$contentUnknown=0;$pageUnknown=0;$identities=0;$tokens=0;$terms=0;$tokenBytes=0;
            $prepare=static function(array $documents,bool $pages)use(&$seen,&$contentsCount,&$pagesCount,&$contentUnknown,&$pageUnknown,&$identities,&$tokens,&$terms,&$tokenBytes,$analyzerFactory,$clock,$projector,$index,$config,$deadline,$shouldStop): void {
                self::require(array_is_list($documents)&&count($documents)<=($pages?4:$config['limit']));$records=[];$candidates=[];
                foreach($documents as$document){
                    self::check($deadline,$shouldStop);self::require(is_array($document)&&isset($document['id'])&&is_string($document['id'])&&!isset($seen[$document['id']]));
                    self::require(str_starts_with($document['id'],$pages?'page:':'content:'));$seen[$document['id']]=true;
                    self::require(count($seen)<=$config['maxDocuments']);self::$phase='analysis';
                    // Bound Nori memo lifetime to this document, not the corpus.
                    $analyzer=($analyzerFactory??[self::class,'analyzer'])(self::ENDPOINT);self::require($analyzer instanceof Weact\Nori);
                    $plan=(new Weact\NativeSearchTokenPlan($analyzer))->prepare($document);unset($analyzer);self::check($deadline,$shouldStop);
                    $record=Weact\NativeSearchIndexRecord::fromPlan($plan);unset($plan);$records[]=$record;$candidates[]=['id'=>$document['id'],'digest'=>$document['digest']];
                    if($pages){++$pagesCount;if($document['publishedAt']===null)++$pageUnknown;}
                    else{++$contentsCount;if($document['publishedAt']===null)++$contentUnknown;if($document['sourceIdentity']!==null)++$identities;}
                    foreach(['title','summary','body']as$field){$raw=$record[$field.'Tokens'];$tokenBytes+=strlen($raw);$tokens+=($raw===''?0:substr_count($raw,' ')+1);$terms+=count($record[$field.'Terms']);}
                    unset($record,$document);
                }
                self::$phase='recheck';self::check($deadline,$shouldStop);$current=$projector->project($candidates,$clock);self::check($deadline,$shouldStop);
                // A missing or changed candidate makes this whole dry-run fail.
                self::require($current===$documents);unset($current);
                self::$phase='storage';self::check($deadline,$shouldStop);$index->upsert($records);unset($records,$candidates);
            };
            $cursor=0;
            do{
                self::$phase='contents';self::check($deadline,$shouldStop);self::require(++$batches<=$config['maxBatches']);$batch=($callbacks['contentsBatch'])($cursor,$config['limit'],$clock);self::check($deadline,$shouldStop);
                self::require(is_array($batch)&&array_keys($batch)===['documents','nextCursor']&&is_array($batch['documents']));$next=$batch['nextCursor'];
                self::require($next===null||is_int($next)&&$next>$cursor&&$next<=9007199254740991);$prepare($batch['documents'],false);$cursor=$next;unset($batch);
            }while($cursor!==null);
            self::$phase='pages';self::check($deadline,$shouldStop);$pages=($callbacks['pagesDocuments'])($clock);self::require(is_array($pages));self::check($deadline,$shouldStop);$prepare($pages,true);unset($pages);
            self::$phase='transaction';self::check($deadline,$shouldStop);self::verifyTransaction($pdo);self::check($deadline,$shouldStop);$snapshot=$index->snapshot();
            self::require($snapshot['recordCount']===$contentsCount+$pagesCount);
            $summary=['checkpoint'=>'cp210','source'=>'native-index-prepare','result'=>'PASS','dryRun'=>true,'complete'=>true,'wordPressBootstrap'=>false,
                'indexWrites'=>0,'customerWrites'=>0,'ddlWrites'=>0,'contentsCount'=>$contentsCount,'pagesCount'=>$pagesCount,'documentCount'=>$snapshot['recordCount'],
                'unknownDateCounts'=>['contents'=>$contentUnknown,'pages'=>$pageUnknown,'total'=>$contentUnknown+$pageUnknown],
                'sourceIdentityCount'=>$identities,'batches'=>$batches,'tokenCount'=>$tokens,'termCount'=>$terms,'tokenBytes'=>$tokenBytes,'recordBytes'=>$snapshot['totalBytes'],'generationDigest'=>$snapshot['generation']];
            unset($snapshot,$index,$prepare,$projector,$callbacks);
        }catch(Throwable $error){$failed=true;}
        finally{
            // This connection had no inherited transaction before BEGIN was attempted.
            // PDO may report failure after BEGIN reached the server; clean up owned state.
            if($beginAttempted){if(!$failed)self::$phase='cleanup';try{$active=$pdo->inTransaction();$closed=$active?$pdo->rollBack()&&!$pdo->inTransaction():!$began;}catch(Throwable $error){$closed=false;}}
        }
        if($failed||!$closed)throw new RuntimeException('Search index preparation unavailable');self::check($deadline,$shouldStop);$summary['transactionClosed']=true;return $summary;
    }
    public static function main(): void
    {
        ini_set('display_errors','0');error_reporting(0);$env=[];foreach(self::ENV as$key){$value=getenv($key);$env[$key]=$value===false?null:$value;}
        self::$stopped=false;
        if(function_exists('pcntl_async_signals')&&function_exists('pcntl_signal')){
            pcntl_async_signals(true);foreach([SIGINT,SIGTERM]as$signal)pcntl_signal($signal,static function(){self::$stopped=true;});
        }
        try{$summary=self::execute($env,static fn($dsn,$user,$password,$options)=>new PDO($dsn,$user,$password,$options),null,null,static fn()=>self::$stopped);$exit=0;}
        catch(Throwable $error){$summary=['result'=>'FAIL','phase'=>self::$phase];$exit=1;}
        echo json_encode($summary,JSON_THROW_ON_ERROR)."\n";exit($exit);
    }
}
if(!defined('WEACT_NATIVE_INDEX_PREPARE_DRY_RUN_LIBRARY_ONLY'))NativeIndexPrepareDryRun::main();
