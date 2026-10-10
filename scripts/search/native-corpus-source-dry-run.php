<?php
declare(strict_types=1);
// Reuse only the existing validated configuration; never run its CLI main.
if(!defined('WEACT_NATIVE_CONTENTS_SEARCH_DRY_RUN_LIBRARY_ONLY'))define('WEACT_NATIVE_CONTENTS_SEARCH_DRY_RUN_LIBRARY_ONLY',true);
require_once __DIR__.'/native-contents-source-dry-run.php';
require_once NativeSearchModuleLoader::directory().'NativePdoPagesSearchSource.php';

/** Private SELECT-only full native corpus diagnostic, not an index writer. */
final class NativeCorpusSourceDryRun
{
    private static string $phase='configuration';
    private const ENV=['WEACT_SEARCH_SOURCE_DRY_RUN_ALLOW','WEACT_SEARCH_SOURCE_REMOTE_ALLOW','WEACT_SEARCH_SOURCE_INTERNAL_ALLOW',
        'WEACT_SEARCH_SOURCE_ENVIRONMENT','WEACT_DATA_SCOPE','WEACT_SEARCH_SOURCE_TABLE_PREFIX','WEACT_SEARCH_SOURCE_DB_HOST',
        'WEACT_SEARCH_SOURCE_DB_PORT','WEACT_SEARCH_SOURCE_DB_NAME','WEACT_SEARCH_SOURCE_DB_USER','WEACT_SEARCH_SOURCE_DB_PASSWORD',
        'WEACT_SEARCH_SOURCE_LIMIT','WEACT_SEARCH_SOURCE_MAX_BATCHES','WEACT_SEARCH_SOURCE_MAX_DOCUMENTS'];
    private static function require(bool $ok): void {if(!$ok)throw new RuntimeException('Search corpus dry-run unavailable');}
    private static function verifyTransaction(PDO $pdo): void
    {
        $statement=null;$closed=false;
        try{
            $statement=$pdo->query('SELECT @@session.in_transaction AS active,@@session.tx_read_only AS read_only,@@session.tx_isolation AS isolation,@@session.max_statement_time AS statement_limit');
            self::require($statement instanceof PDOStatement);$row=$statement->fetch(PDO::FETCH_ASSOC);
            self::require(is_array($row)&&array_keys($row)===['active','read_only','isolation','statement_limit']);
            $limit=$row['statement_limit'];$five=in_array($limit,[5,5.0],true)||is_string($limit)&&preg_match('/^5(?:\.0{1,6})?$/D',$limit)===1;
            self::require(in_array($row['active'],[1,'1'],true)&&in_array($row['read_only'],[1,'1'],true)&&$row['isolation']==='READ-COMMITTED'&&$five
                &&$statement->fetch(PDO::FETCH_ASSOC)===false&&$statement->errorCode()==='00000');
        }finally{if($statement instanceof PDOStatement)$closed=$statement->closeCursor();}
        self::require($closed);
    }
    /** Trusted factory seam for offline tests; configuration and PDO stay private. */
    public static function execute(array $env,callable $factory): array
    {
        self::$phase='configuration';$config=NativeContentsSourceDryRun::config($env);$pdo=null;$began=false;$beginAttempted=false;$failed=false;$closed=false;$summary=null;
        try{
            self::$phase='connection';$pdo=$factory('mysql:host='.$config['host'].';port='.$config['port'].';dbname='.$config['name'].';charset=utf8mb4',$config['user'],$config['password'],
                [PDO::ATTR_ERRMODE=>PDO::ERRMODE_EXCEPTION,PDO::ATTR_EMULATE_PREPARES=>false,PDO::ATTR_PERSISTENT=>false,PDO::ATTR_TIMEOUT=>5]);
            self::require($pdo instanceof PDO&&in_array($pdo->getAttribute(PDO::ATTR_PERSISTENT),[false,0],true));
            self::$phase='transaction';self::require(!$pdo->inTransaction());
            foreach(['SET SESSION TRANSACTION ISOLATION LEVEL READ COMMITTED','SET SESSION TRANSACTION READ ONLY','SET SESSION max_statement_time=5']as$sql)self::require($pdo->exec($sql)!==false);
            $beginAttempted=true;self::require($pdo->beginTransaction());$began=true;self::verifyTransaction($pdo);
            // One UTC whole-second clock for both sources, never supplied by env.
            $clock=new DateTimeImmutable(gmdate('Y-m-d H:i:s'),new DateTimeZone('UTC'));
            self::$phase='contents';$contents=new Weact\NativePdoContentsSearchSource($pdo,$config['prefix']);$cursor=0;$batches=0;$contentsCount=0;$contentUnknown=0;$identities=0;$hash=hash_init('sha256');
            do{
                self::require(++$batches<=$config['maxBatches']);$batch=$contents->batch($cursor,$config['limit'],$clock);
                foreach($batch['documents']as$document){
                    self::require(++$contentsCount<=$config['maxDocuments']);hash_update($hash,"content\t".$document['digest']."\n");
                    if($document['publishedAt']===null)++$contentUnknown;if($document['sourceIdentity']!==null)++$identities;
                }
                $next=$batch['nextCursor'];self::require($next===null||is_int($next)&&$next>$cursor);$cursor=$next;
                unset($batch,$document);
            }while($cursor!==null);
            self::$phase='pages';$pagesSource=new Weact\NativePdoPagesSearchSource($pdo,$config['prefix']);$pages=$pagesSource->documents($clock);$pagesCount=0;$pageUnknown=0;
            foreach($pages as$document){
                ++$pagesCount;self::require($contentsCount+$pagesCount<=$config['maxDocuments']);hash_update($hash,"page\t".$document['digest']."\n");if($document['publishedAt']===null)++$pageUnknown;
            }
            unset($pages,$document);self::$phase='transaction';self::verifyTransaction($pdo);
            $summary=['checkpoint'=>'cp194','source'=>'native-public-corpus','result'=>'PASS','dryRun'=>true,'complete'=>true,'wordPressBootstrap'=>false,
                'indexWrites'=>0,'customerWrites'=>0,'ddlWrites'=>0,'contentsCount'=>$contentsCount,'pagesCount'=>$pagesCount,'documentCount'=>$contentsCount+$pagesCount,
                'unknownDateCounts'=>['contents'=>$contentUnknown,'pages'=>$pageUnknown,'total'=>$contentUnknown+$pageUnknown],
                'sourceIdentityCount'=>$identities,'batches'=>$batches,'aggregateDigest'=>hash_final($hash)];
        }catch(Throwable $error){$failed=true;}
        finally{
            if($beginAttempted){if(!$failed)self::$phase='cleanup';try{$active=$pdo->inTransaction();$closed=$active?$pdo->rollBack()&&!$pdo->inTransaction():!$began;}catch(Throwable$error){$closed=false;}}
        }
        if($failed||!$closed)throw new RuntimeException('Search corpus dry-run unavailable');$summary['transactionClosed']=true;return$summary;
    }
    public static function main(): void
    {
        ini_set('display_errors','0');error_reporting(0);$env=[];foreach(self::ENV as$key){$value=getenv($key);$env[$key]=$value===false?null:$value;}
        try{$summary=self::execute($env,static fn($dsn,$user,$password,$options)=>new PDO($dsn,$user,$password,$options));$exit=0;}
        catch(Throwable$error){$summary=['result'=>'FAIL','phase'=>self::$phase];$exit=1;}
        echo json_encode($summary,JSON_THROW_ON_ERROR)."\n";exit($exit);
    }
}
if(!defined('WEACT_NATIVE_CORPUS_SEARCH_DRY_RUN_LIBRARY_ONLY'))NativeCorpusSourceDryRun::main();
