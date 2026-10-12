<?php
declare(strict_types=1);
namespace Weact;
if(!defined('WEACT_NATIVE_CONTENTS_SEARCH_DRY_RUN_LIBRARY_ONLY'))define('WEACT_NATIVE_CONTENTS_SEARCH_DRY_RUN_LIBRARY_ONLY',true);
// Fixed deployment layouts only; neither environment nor request can select a
// library path. The CLI library's module loader owns its native dependency graph.
$nativeSearchConfig=null;
foreach([dirname(__DIR__,4).'/scripts/search/native-contents-source-dry-run.php','/workspace/scripts/search/native-contents-source-dry-run.php']as$nativeSearchCandidate){
    if(is_file($nativeSearchCandidate)){$nativeSearchConfig=$nativeSearchCandidate;break;}
}
if($nativeSearchConfig===null)throw new \RuntimeException('Search HTTP unavailable');
require_once $nativeSearchConfig;
unset($nativeSearchConfig,$nativeSearchCandidate);
foreach(['NativePdoPagesSearchSource','NativeSearchFileSnapshotStore','NativeNoriTransport','NativeSearchHttpController']as$nativeClass)require_once __DIR__.'/'.$nativeClass.'.php';
unset($nativeClass);

/** Unregistered, anonymous request lifecycle. Only trusted embedding code may
 * supply environment/factories; public inputs are method and encoded pairs. */
final class NativeSearchHttpRuntime
{
    private const ENDPOINT='http://opensearch-nori:9200',SECONDS=15;
    private static function require(bool$valid):void{if(!$valid)throw new \RuntimeException('Search HTTP unavailable');}
    private static function check(int$deadline,?callable$cancel):void
    {
        self::require(hrtime(true)<$deadline);if($cancel!==null)self::require($cancel()===false);self::require(hrtime(true)<$deadline);
    }
    private static function verifyTransaction(\PDO$pdo):void
    {
        $statement=null;$closed=false;
        try{
            $statement=$pdo->query('SELECT @@session.in_transaction AS active,@@session.tx_read_only AS read_only,@@session.tx_isolation AS isolation,@@session.max_statement_time AS statement_limit');
            self::require($statement instanceof \PDOStatement);$row=$statement->fetch(\PDO::FETCH_ASSOC);
            self::require(is_array($row)&&array_keys($row)===['active','read_only','isolation','statement_limit']);$limit=$row['statement_limit'];
            $five=in_array($limit,[5,5.0],true)||is_string($limit)&&preg_match('/^5(?:\.0{1,6})?$/D',$limit)===1;
            self::require(in_array($row['active'],[1,'1'],true)&&in_array($row['read_only'],[1,'1'],true)&&$row['isolation']==='READ-COMMITTED'&&$five
                &&$statement->fetch(\PDO::FETCH_ASSOC)===false&&$statement->errorCode()==='00000');
        }finally{if($statement instanceof \PDOStatement)$closed=$statement->closeCursor();}
        self::require($closed);
    }
    private static function analyzer(string$endpoint):Nori{return new Nori($endpoint,new NativeNoriTransport($endpoint,null,true));}
    /** Returns Controller's exact status/headers/body only after the owned
     * transaction is rolled back. This method registers no route or listener. */
    public static function handle($method,$encodedPairs,array$trustedEnv,callable$pdoFactory,?callable$analyzerFactory=null,?callable$cancel=null):array
    {
        $deadline=hrtime(true)+self::SECONDS*1000000000;
        $request=NativeSearchHttpController::preflight($method,$encodedPairs);
        if(isset($request['status']))return$request;
        $pdo=null;$began=false;$attempted=false;$failed=false;$closed=false;$receipt=null;$queryFailure=false;
        try{
            self::require(($trustedEnv['WEACT_SEARCH_HTTP_RUNTIME_ALLOW']??null)==='1'&&($trustedEnv['WEACT_SEARCH_ENDPOINT']??null)===self::ENDPOINT
                &&($trustedEnv['WEACT_ALLOW_STAGE_HTTP']??null)==='1');
            $config=\NativeContentsSourceDryRun::config($trustedEnv);$directory=$trustedEnv['WEACT_SEARCH_SNAPSHOT_DIRECTORY']??null;
            self::require(is_string($directory));self::check($deadline,$cancel);
            $store=new NativeSearchFileSnapshotStore($directory);self::check($deadline,$cancel);
            $pdo=$pdoFactory('mysql:host='.$config['host'].';port='.$config['port'].';dbname='.$config['name'].';charset=utf8mb4',$config['user'],$config['password'],
                [\PDO::ATTR_ERRMODE=>\PDO::ERRMODE_EXCEPTION,\PDO::ATTR_EMULATE_PREPARES=>false,\PDO::ATTR_PERSISTENT=>false,\PDO::ATTR_TIMEOUT=>5]);
            self::require($pdo instanceof \PDO&&in_array($pdo->getAttribute(\PDO::ATTR_PERSISTENT),[false,0],true));self::check($deadline,$cancel);
            self::require(!$pdo->inTransaction());
            foreach(['SET SESSION TRANSACTION ISOLATION LEVEL READ COMMITTED','SET SESSION TRANSACTION READ ONLY','SET SESSION max_statement_time=5']as$sql){
                self::check($deadline,$cancel);self::require($pdo->exec($sql)!==false);self::check($deadline,$cancel);
            }
            $attempted=true;self::require($pdo->beginTransaction());$began=true;self::check($deadline,$cancel);self::verifyTransaction($pdo);self::check($deadline,$cancel);
            $clock=new \DateTimeImmutable(gmdate('Y-m-d H:i:s'),new \DateTimeZone('UTC'));
            $contents=new NativePdoContentsSearchSource($pdo,$config['prefix']);$pages=new NativePdoPagesSearchSource($pdo,$config['prefix']);self::check($deadline,$cancel);
            $projector=new NativeSearchCandidateProjector(
                static function($ids,$asOf)use($contents,$deadline,$cancel){self::check($deadline,$cancel);$documents=$contents->current($ids,$asOf);self::check($deadline,$cancel);return$documents;},
                static function($asOf)use($pages,$deadline,$cancel){self::check($deadline,$cancel);$documents=$pages->documents($asOf);self::check($deadline,$cancel);return$documents;},
            );
            $loader=static function()use($store,$deadline,$cancel){self::check($deadline,$cancel);$snapshot=$store->load();self::check($deadline,$cancel);return$snapshot;};
            self::check($deadline,$cancel);$analyzer=($analyzerFactory??[self::class,'analyzer'])(self::ENDPOINT);
            self::require($analyzer instanceof Nori);self::check($deadline,$cancel);
            $service=new NativeSearchService($loader,$analyzer,new NativeSearchIndexReader($projector));
            try{$receipt=$service->search($request['query'],$request['page'],$request['mode'],$clock);}
            catch(\DomainException$error){$queryFailure=true;}
            self::check($deadline,$cancel);self::verifyTransaction($pdo);self::check($deadline,$cancel);
            unset($service,$analyzer,$loader,$projector,$contents,$pages,$store,$config);
        }catch(\Throwable$error){$failed=true;}
        finally{
            if($attempted){try{
                // begin may throw/return false after opening a transaction.
                // Never roll back a transaction inherited from the caller.
                if($pdo->inTransaction())$closed=$pdo->rollBack()&&!$pdo->inTransaction();else$closed=!$began;
            }catch(\Throwable$error){$closed=false;}}
        }
        if($failed||!$closed)return NativeSearchHttpController::unavailableResponse();
        try{
            self::check($deadline,$cancel);
            if($queryFailure)return NativeSearchHttpController::invalidResponse();
            $response=NativeSearchHttpController::complete($receipt,$request);self::check($deadline,$cancel);return$response;
        }catch(\Throwable$error){return NativeSearchHttpController::unavailableResponse();}
    }
}
