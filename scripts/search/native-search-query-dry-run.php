<?php
declare(strict_types=1);
if(!defined('WEACT_NATIVE_CONTENTS_SEARCH_DRY_RUN_LIBRARY_ONLY'))define('WEACT_NATIVE_CONTENTS_SEARCH_DRY_RUN_LIBRARY_ONLY',true);
require_once __DIR__.'/native-contents-source-dry-run.php';
$nativeDirectory=dirname(__DIR__,2).'/wp-content/plugins/weact-core/src/';
foreach(['NativePdoPagesSearchSource','NativeSearchFileSnapshotStore','NativeNoriTransport','NativeSearchService']as$nativeClass)require_once $nativeDirectory.$nativeClass.'.php';
unset($nativeDirectory,$nativeClass);

/** Private file/query/native-current composition, not an activated search API. */
final class NativeSearchQueryDryRun
{
    private static string $phase='configuration';
    private static bool $stopped=false;
    private const ENDPOINT='http://opensearch-nori:9200',SECONDS=300;
    private const ENV=['WEACT_SEARCH_SOURCE_DRY_RUN_ALLOW','WEACT_SEARCH_SOURCE_REMOTE_ALLOW','WEACT_SEARCH_SOURCE_INTERNAL_ALLOW',
        'WEACT_SEARCH_SOURCE_ENVIRONMENT','WEACT_DATA_SCOPE','WEACT_SEARCH_SOURCE_TABLE_PREFIX','WEACT_SEARCH_SOURCE_DB_HOST',
        'WEACT_SEARCH_SOURCE_DB_PORT','WEACT_SEARCH_SOURCE_DB_NAME','WEACT_SEARCH_SOURCE_DB_USER','WEACT_SEARCH_SOURCE_DB_PASSWORD',
        'WEACT_SEARCH_SOURCE_LIMIT','WEACT_SEARCH_SOURCE_MAX_BATCHES','WEACT_SEARCH_SOURCE_MAX_DOCUMENTS',
        'WEACT_SEARCH_QUERY_DRY_RUN_ALLOW','WEACT_SEARCH_ENDPOINT','WEACT_ALLOW_STAGE_HTTP','WEACT_SEARCH_QUERY',
        'WEACT_SEARCH_QUERY_PAGE','WEACT_SEARCH_QUERY_MODE','WEACT_SEARCH_SNAPSHOT_DIRECTORY'];
    private static function require(bool $valid): void {if(!$valid)throw new RuntimeException('Search query dry-run unavailable');}
    private static function check(int $deadline,?callable $shouldStop): void
    {
        self::require(hrtime(true)<$deadline);if($shouldStop!==null)self::require($shouldStop()===false);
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
    private static function analyzer(string $endpoint): Weact\Nori {return new Weact\Nori($endpoint,new Weact\NativeNoriTransport($endpoint,null,true));}
    /** Factories/cancellation are trusted embedding seams, not CLI request data. */
    public static function execute(array $env,callable $pdoFactory,?callable $analyzerFactory=null,?callable $shouldStop=null): array
    {
        self::$phase='configuration';$pdo=null;$began=false;$attempted=false;$failed=false;$closed=false;$result=null;$deadline=hrtime(true)+self::SECONDS*1000000000;
        try{
            self::require(($env['WEACT_SEARCH_QUERY_DRY_RUN_ALLOW']??null)==='1'&&($env['WEACT_SEARCH_ENDPOINT']??null)===self::ENDPOINT&&($env['WEACT_ALLOW_STAGE_HTTP']??null)==='1');
            // Deterministic request-error priority before PDO/Nori/file activity.
            $query=Weact\SearchText::query($env['WEACT_SEARCH_QUERY']??null);$page=$env['WEACT_SEARCH_QUERY_PAGE']??'1';$mode=$env['WEACT_SEARCH_QUERY_MODE']??'results';
            self::require(is_string($page)&&strlen($page)<=4&&preg_match('/^[1-9][0-9]*$/D',$page)===1&&(int)$page<=1000&&in_array($mode,['results','suggest'],true));
            $config=NativeContentsSourceDryRun::config($env);$directory=$env['WEACT_SEARCH_SNAPSHOT_DIRECTORY']??null;self::require(is_string($directory));self::check($deadline,$shouldStop);
            $store=new Weact\NativeSearchFileSnapshotStore($directory);self::check($deadline,$shouldStop);
            self::$phase='connection';$pdo=$pdoFactory('mysql:host='.$config['host'].';port='.$config['port'].';dbname='.$config['name'].';charset=utf8mb4',$config['user'],$config['password'],
                [PDO::ATTR_ERRMODE=>PDO::ERRMODE_EXCEPTION,PDO::ATTR_EMULATE_PREPARES=>false,PDO::ATTR_PERSISTENT=>false,PDO::ATTR_TIMEOUT=>5]);
            self::require($pdo instanceof PDO&&in_array($pdo->getAttribute(PDO::ATTR_PERSISTENT),[false,0],true));self::check($deadline,$shouldStop);
            self::$phase='transaction';self::require(!$pdo->inTransaction());
            foreach(['SET SESSION TRANSACTION ISOLATION LEVEL READ COMMITTED','SET SESSION TRANSACTION READ ONLY','SET SESSION max_statement_time=5']as$sql){self::check($deadline,$shouldStop);self::require($pdo->exec($sql)!==false);}
            $attempted=true;self::require($pdo->beginTransaction());$began=true;self::verifyTransaction($pdo);self::check($deadline,$shouldStop);
            $clock=new DateTimeImmutable(gmdate('Y-m-d H:i:s'),new DateTimeZone('UTC'));
            $contents=new Weact\NativePdoContentsSearchSource($pdo,$config['prefix']);$pages=new Weact\NativePdoPagesSearchSource($pdo,$config['prefix']);
            $projector=new Weact\NativeSearchCandidateProjector(
                static function($ids,$asOf)use($contents,$deadline,$shouldStop){self::$phase='recheck';self::check($deadline,$shouldStop);$documents=$contents->current($ids,$asOf);self::check($deadline,$shouldStop);return$documents;},
                static function($asOf)use($pages,$deadline,$shouldStop){self::$phase='recheck';self::check($deadline,$shouldStop);$documents=$pages->documents($asOf);self::check($deadline,$shouldStop);return$documents;},
            );
            $recordCount=null;$loader=static function()use($store,$deadline,$shouldStop,&$recordCount){self::$phase='storage';self::check($deadline,$shouldStop);$snapshot=$store->load();self::check($deadline,$shouldStop);$recordCount=$snapshot['recordCount'];return$snapshot;};
            self::$phase='analysis';self::check($deadline,$shouldStop);$analyzer=($analyzerFactory??[self::class,'analyzer'])(self::ENDPOINT);self::require($analyzer instanceof Weact\Nori);self::check($deadline,$shouldStop);
            $service=new Weact\NativeSearchService($loader,$analyzer,new Weact\NativeSearchIndexReader($projector));
            $receipt=$service->search($query,(int)$page,$mode,$clock);self::check($deadline,$shouldStop);
            self::require(array_keys($receipt)===['query','items','page','has_more','terms']&&is_int($recordCount));
            self::$phase='transaction';self::verifyTransaction($pdo);self::check($deadline,$shouldStop);
            $result=['summary'=>['checkpoint'=>'cp225','source'=>'native-search-query','result'=>'PASS','dryRun'=>true,'wordPressBootstrap'=>false,
                'indexWrites'=>0,'customerWrites'=>0,'ddlWrites'=>0,'recordCount'=>$recordCount,'returnedItemCount'=>count($receipt['items']),'termCount'=>count($receipt['terms'])],
                'receipt'=>$receipt];
            unset($service,$analyzer,$loader,$projector,$contents,$pages,$store,$receipt);
        }catch(Throwable $error){$failed=true;}
        finally{
            if($attempted){if(!$failed)self::$phase='cleanup';try{
                if($pdo->inTransaction())$closed=$pdo->rollBack()&&!$pdo->inTransaction();else$closed=!$began;
            }catch(Throwable $error){$closed=false;}}
        }
        if($failed||!$closed)throw new RuntimeException('Search query dry-run unavailable');
        try{self::check($deadline,$shouldStop);}catch(Throwable $error){throw new RuntimeException('Search query dry-run unavailable');}
        $result['summary']['transactionClosed']=true;return$result;
    }
    public static function main(): void
    {
        ini_set('display_errors','0');error_reporting(0);$env=[];foreach(self::ENV as$key){$value=getenv($key);$env[$key]=$value===false?null:$value;}
        self::$stopped=false;if(function_exists('pcntl_async_signals')&&function_exists('pcntl_signal')){pcntl_async_signals(true);foreach([SIGINT,SIGTERM]as$signal)pcntl_signal($signal,static function(){self::$stopped=true;});}
        try{$result=self::execute($env,static fn($dsn,$user,$password,$options)=>new PDO($dsn,$user,$password,$options),null,static fn()=>self::$stopped);$exit=0;}
        catch(Throwable $error){$result=['result'=>'FAIL','phase'=>self::$phase];$exit=1;}
        echo json_encode($result,JSON_THROW_ON_ERROR)."\n";exit($exit);
    }
}
if(!defined('WEACT_NATIVE_SEARCH_QUERY_DRY_RUN_LIBRARY_ONLY'))NativeSearchQueryDryRun::main();
