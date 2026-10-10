<?php
declare(strict_types=1);
namespace Weact;
require_once __DIR__.'/NativeSearchHttpRuntime.php';

/** Standalone fixed-path HTTP port. No WordPress route registration or bootstrap. */
final class NativeSearchHttpEntrypoint
{
    private const ENV=['WEACT_SEARCH_HTTP_SERVE_ALLOW','WEACT_SEARCH_HTTP_RUNTIME_ALLOW','WEACT_SEARCH_SOURCE_DRY_RUN_ALLOW',
        'WEACT_SEARCH_SOURCE_REMOTE_ALLOW','WEACT_SEARCH_SOURCE_INTERNAL_ALLOW','WEACT_SEARCH_SOURCE_ENVIRONMENT','WEACT_DATA_SCOPE',
        'WEACT_SEARCH_SOURCE_TABLE_PREFIX','WEACT_SEARCH_SOURCE_DB_HOST','WEACT_SEARCH_SOURCE_DB_PORT','WEACT_SEARCH_SOURCE_DB_NAME',
        'WEACT_SEARCH_SOURCE_DB_USER','WEACT_SEARCH_SOURCE_DB_PASSWORD','WEACT_SEARCH_SOURCE_LIMIT','WEACT_SEARCH_SOURCE_MAX_BATCHES',
        'WEACT_SEARCH_SOURCE_MAX_DOCUMENTS','WEACT_SEARCH_ENDPOINT','WEACT_ALLOW_STAGE_HTTP','WEACT_SEARCH_SNAPSHOT_DIRECTORY'];
    /** Preserve duplicate/raw encoded keys; never use parse_str, $_GET or a
     * normalized request URL. Only the fixed literal path is served. */
    private static function preflight($method,$uri):array
    {
        if(!is_string($uri))return['response'=>NativeSearchHttpController::invalidResponse()];
        $position=strpos($uri,'?');$path=$position===false?$uri:substr($uri,0,$position);
        if($path!=='/native-search'){
            $headers=['Cache-Control'=>'private, no-store','X-Content-Type-Options'=>'nosniff','X-Robots-Tag'=>'noindex, nofollow, noarchive'];
            $body=$method==='HEAD'?null:['code'=>'weact_search_not_found','message'=>'검색 경로를 찾을 수 없습니다.','data'=>['status'=>404]];
            if($body!==null){$headers['Content-Type']='application/json; charset=utf-8';$headers['Content-Length']=(string)strlen(json_encode($body,JSON_THROW_ON_ERROR));}
            return['response'=>['status'=>404,'headers'=>$headers,'body'=>$body]];
        }
        if($method!=='GET')return['response'=>NativeSearchHttpController::preflight($method,[])];
        $raw=$position===false?'':substr($uri,$position+1);
        if(strlen($uri)>4128||strlen($raw)>4096)return['response'=>NativeSearchHttpController::invalidResponse()];
        $pairs=[];
        if($raw!=='')foreach(explode('&',$raw)as$part){$equals=strpos($part,'=');if($equals===false)return['response'=>NativeSearchHttpController::invalidResponse()];$pairs[]=[substr($part,0,$equals),substr($part,$equals+1)];}
        $request=NativeSearchHttpController::preflight($method,$pairs);
        return isset($request['status'])?['response'=>$request]:['pairs'=>$pairs];
    }
    private static function pdo($dsn,$user,$password,$options):\PDO{return new \PDO($dsn,$user,$password,$options);}
    private static function emit(array$response):void
    {
        // Fully encode before changing status/headers. The controller bounds
        // the ready receipt; errors use fixed small bodies.
        $body=$response['body']===null?'':json_encode($response['body'],JSON_THROW_ON_ERROR);
        if($response['body']===null){ini_set('default_mimetype','');header_remove('Content-Type');header_remove('Content-Length');}
        header_remove('X-Powered-By');http_response_code($response['status']);
        foreach($response['headers']as$key=>$value)header($key.': '.$value,true);
        if($response['body']!==null)echo$body;
    }
    /** Factories/getenv/cancel are trusted embedding/test ports, never HTTP
     * parameters. Production supplies only PHP's original server request. */
    public static function serve(array$server,?callable$trustedGetenv=null,?callable$trustedPdoFactory=null,?callable$trustedAnalyzerFactory=null,?callable$trustedCancel=null):void
    {
        try{
            $method=$server['REQUEST_METHOD']??null;$request=self::preflight($method,$server['REQUEST_URI']??null);
            // Pure malformed/method/path responses precede even getenv calls.
            if(isset($request['response']))$response=$request['response'];
            else{
                $getenv=$trustedGetenv??static fn($name)=>getenv($name);$env=[];
                foreach(self::ENV as$key){$value=$getenv($key);$env[$key]=$value===false?null:$value;}
                if(($env['WEACT_SEARCH_HTTP_SERVE_ALLOW']??null)!=='1')$response=NativeSearchHttpController::unavailableResponse();
                else $response=NativeSearchHttpRuntime::handle($method,$request['pairs'],$env,$trustedPdoFactory??[self::class,'pdo'],$trustedAnalyzerFactory,
                    $trustedCancel??static fn()=>connection_aborted()!==0);
                unset($env,$getenv);
            }
        }catch(\Throwable$error){$response=NativeSearchHttpController::unavailableResponse();}
        self::emit($response);
    }
}
