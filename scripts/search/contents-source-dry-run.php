<?php
declare(strict_types=1);
require_once dirname(__DIR__,2).'/wp-content/plugins/weact-core/src/PdoContentsSearchReader.php';
require_once dirname(__DIR__,2).'/wp-content/plugins/weact-core/src/ContentsSearchSource.php';

/** Independent tool, deliberately no wp-load.php, index writes or customer DML. */
final class ContentsSourceDryRun
{
    private static string $phase='configuration';
    private const ENV=['WEACT_SEARCH_SOURCE_DRY_RUN_ALLOW','WEACT_SEARCH_SOURCE_REMOTE_ALLOW','WEACT_SEARCH_SOURCE_INTERNAL_ALLOW',
        'WEACT_SEARCH_SOURCE_ENVIRONMENT','WEACT_DATA_SCOPE','WEACT_SEARCH_SOURCE_TABLE_PREFIX','WEACT_SEARCH_SOURCE_DB_HOST',
        'WEACT_SEARCH_SOURCE_DB_PORT','WEACT_SEARCH_SOURCE_DB_NAME','WEACT_SEARCH_SOURCE_DB_USER','WEACT_SEARCH_SOURCE_DB_PASSWORD',
        'WEACT_SEARCH_SOURCE_LIMIT','WEACT_SEARCH_SOURCE_MAX_BATCHES','WEACT_SEARCH_SOURCE_MAX_DOCUMENTS'];
    private static function require(bool $ok): void {if(!$ok)throw new RuntimeException('Search source dry-run refused');}
    private static function bound($value,int $default,int $maximum): int
    {
        if($value===null||$value==='')return$default;
        self::require(is_string($value)&&preg_match('/^[1-9][0-9]*$/D',$value)===1&&strlen($value)<=6&&(int)$value<=$maximum);return(int)$value;
    }
    /** Private configuration return value: callers must never log/serialize it. */
    public static function config(array $env): array
    {
        self::require(($env['WEACT_SEARCH_SOURCE_DRY_RUN_ALLOW']??null)==='1'&&($env['WEACT_SEARCH_SOURCE_ENVIRONMENT']??null)==='staging'
            &&($env['WEACT_DATA_SCOPE']??null)==='weact-new'&&($env['WEACT_SEARCH_SOURCE_TABLE_PREFIX']??null)==='weactnew_weact_');
        $remote=$env['WEACT_SEARCH_SOURCE_REMOTE_ALLOW']??'0';$internal=$env['WEACT_SEARCH_SOURCE_INTERNAL_ALLOW']??'0';
        self::require(in_array($remote,['0','1',null],true)&&in_array($internal,['0','1',null],true)&&(($remote==='1')!==($internal==='1')));
        $host=$env['WEACT_SEARCH_SOURCE_DB_HOST']??null;$port=self::bound($env['WEACT_SEARCH_SOURCE_DB_PORT']??null,3306,65535);
        self::require($remote==='1'?$host==='stage.devfor.link':$host==='mariadb'&&$port===3306);
        $name=$env['WEACT_SEARCH_SOURCE_DB_NAME']??null;$user=$env['WEACT_SEARCH_SOURCE_DB_USER']??null;$password=$env['WEACT_SEARCH_SOURCE_DB_PASSWORD']??null;
        self::require(is_string($name)&&preg_match('/^[a-zA-Z][a-zA-Z0-9_]{0,63}$/D',$name)===1&&is_string($user)&&$user!==''&&strlen($user)<=128
            &&!preg_match('/[\x00-\x1f\x7f]/',$user)&&is_string($password)&&$password!==''&&strlen($password)<=4096&&!str_contains($password,"\0"));
        return['host'=>$host,'port'=>$port,'name'=>$name,'user'=>$user,'password'=>$password,'prefix'=>'weactnew_weact_',
            'limit'=>self::bound($env['WEACT_SEARCH_SOURCE_LIMIT']??null,100,100),'maxBatches'=>self::bound($env['WEACT_SEARCH_SOURCE_MAX_BATCHES']??null,100,1000),
            'maxDocuments'=>self::bound($env['WEACT_SEARCH_SOURCE_MAX_DOCUMENTS']??null,10000,100000)];
    }
    /** The injected factory is a trusted test/connection seam, never external input. */
    public static function execute(array $env,callable $factory): array
    {
        self::$phase='configuration';$c=self::config($env);$pdo=null;$began=false;$beginAttempted=false;$failed=false;$closed=false;$result=null;
        try{
            self::$phase='connection';$pdo=$factory('mysql:host='.$c['host'].';port='.$c['port'].';dbname='.$c['name'].';charset=utf8mb4',$c['user'],$c['password'],
                [PDO::ATTR_ERRMODE=>PDO::ERRMODE_EXCEPTION,PDO::ATTR_EMULATE_PREPARES=>false,PDO::ATTR_PERSISTENT=>false,PDO::ATTR_TIMEOUT=>5]);
            if(!$pdo instanceof PDO)throw new RuntimeException();$reader=new Weact\PdoContentsSearchReader($pdo);
            self::$phase='transaction';if($pdo->inTransaction())throw new RuntimeException();
            foreach(['SET SESSION TRANSACTION ISOLATION LEVEL READ COMMITTED','SET SESSION TRANSACTION READ ONLY','SET SESSION max_statement_time=5']as$sql)
                if($pdo->exec($sql)===false)throw new RuntimeException();
            $beginAttempted=true;if(!$pdo->beginTransaction())throw new RuntimeException();$began=true;self::verifyTransaction($pdo);
            self::$phase='source';$source=new Weact\ContentsSearchSource($c['prefix'],$reader);$cursor=0;$batches=0;$count=0;$unknown=0;$identities=0;$h=hash_init('sha256');
            $now=new DateTimeImmutable('now',new DateTimeZone('UTC'));
            do{
                if(++$batches>$c['maxBatches'])throw new RuntimeException();$page=$source->batch($cursor,$c['limit'],$now);
                foreach($page['documents']as$doc){if(++$count>$c['maxDocuments'])throw new RuntimeException();hash_update($h,$doc['digest']."\n");if($doc['publishedAt']===null)++$unknown;if($doc['sourceIdentity']!==null)++$identities;}
                $next=$page['nextCursor'];if($next!==null&&(!is_int($next)||$next<=$cursor))throw new RuntimeException();$cursor=$next;
                // No documents/payloads are retained across batches or emitted.
                unset($page,$doc);
            }while($cursor!==null);
            self::verifyTransaction($pdo);
            $result=['checkpoint'=>'cp111','result'=>'PASS','dryRun'=>true,'complete'=>true,'wordPressBootstrap'=>false,'indexWrites'=>0,'customerWrites'=>0,'ddlWrites'=>0,
                'documentCount'=>$count,'unknownPublishedAtCount'=>$unknown,'sourceIdentityCount'=>$identities,'batches'=>$batches,'aggregateDigest'=>hash_final($h)];
        }catch(Throwable $e){$failed=true;}
        finally{
            if($beginAttempted){self::$phase=$failed?self::$phase:'cleanup';try{$active=$pdo->inTransaction();$closed=$active?$pdo->rollBack()&&!$pdo->inTransaction():!$began;}catch(Throwable $e){$closed=false;}}
        }
        if($failed||!$closed)throw new RuntimeException('Search source dry-run unavailable');$result['transactionClosed']=true;return$result;
    }
    private static function verifyTransaction(PDO $pdo): void
    {
        $stmt=null;$closed=false;$row=null;
        try{$stmt=$pdo->query('SELECT @@session.in_transaction AS active,@@session.tx_read_only AS read_only,@@session.tx_isolation AS isolation');
            if(!$stmt instanceof PDOStatement)throw new RuntimeException();$row=$stmt->fetch(PDO::FETCH_ASSOC);self::require(is_array($row)&&array_keys($row)===['active','read_only','isolation']
                &&in_array($row['active'],[1,'1'],true)&&in_array($row['read_only'],[1,'1'],true)&&$row['isolation']==='READ-COMMITTED'&&$stmt->fetch(PDO::FETCH_ASSOC)===false&&$stmt->errorCode()==='00000');}
        finally{if($stmt instanceof PDOStatement)$closed=$stmt->closeCursor();}
        self::require($closed);
    }
    public static function main(): void
    {
        ini_set('display_errors','0');error_reporting(0);$env=[];foreach(self::ENV as$key){$value=getenv($key);$env[$key]=$value===false?null:$value;}
        try{$result=self::execute($env,static fn($dsn,$user,$password,$options)=>new PDO($dsn,$user,$password,$options));$exit=0;}
        catch(Throwable $e){$result=['result'=>'FAIL','phase'=>self::$phase];$exit=1;}
        echo json_encode($result,JSON_THROW_ON_ERROR)."\n";exit($exit);
    }
}
if(!defined('WEACT_CONTENTS_SEARCH_DRY_RUN_LIBRARY_ONLY'))ContentsSourceDryRun::main();
