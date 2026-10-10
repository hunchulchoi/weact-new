<?php
declare(strict_types=1);
$file=__DIR__.'/../../wp-content/plugins/weact-core/src/NativeSearchHttpEntrypoint.php';
if(!is_file($file))throw new RuntimeException('Native HTTP entrypoint missing');
require_once $file;
require_once __DIR__.'/../../wp-content/plugins/weact-core/src/NativeSearchTokenPlan.php';
ob_start();require __DIR__.'/native-corpus-source-dry-run.php';$prior=ob_get_clean();
if(!preg_match('/^native corpus dry-run assertions passed: [0-9]+\n$/D',$prior))throw new RuntimeException('Typed fixture failed');
$checks=0;
class ServingPDO extends CorpusPDO {
    public function rowsFor(string $sql,array $bound):array {
        if(str_contains($sql,'weact_contents')&&isset($bound[':publicId0'])){$ids=[];foreach($bound as$key=>[$value,$type])if(str_starts_with($key,':publicId'))$ids[]=$value;return array_slice(array_values(array_filter($this->contents,fn($r)=>in_array($r['public_id'],$ids,true))),0,$bound[':limit'][0]);}
        return parent::rowsFor($sql,$bound);
    }
}
function servingAnalyzer(string$endpoint):Weact\Nori {
    return new Weact\Nori($endpoint,new Weact\NativeNoriTransport($endpoint,static function($url,$options){if($url!=='http://opensearch-nori:9200/_analyze'||$options[CURLOPT_FOLLOWLOCATION]!==false)throw new RuntimeException('Synthetic transport contract');$body='{"tokens":[{"token":"구조"}]}';$options[CURLOPT_WRITEFUNCTION](null,$body);return['status'=>200,'contentType'=>'application/json'];},true));
}
// Only this synthetic router has a PDO test port. Production script has no
// fixture/cookie/header/query-based connection or analyzer selection.
if(getenv('WEACT_SYNTHETIC_HTTP_ENTRYPOINT_ROUTER')==='1'){
    $db=new ServingPDO;$db->contents=[row()];$db->pages=[pageRow()];$db->fault=getenv('WEACT_SYNTHETIC_HTTP_FAULT')?:'';$connected=0;$reads=[];
    Weact\NativeSearchHttpEntrypoint::serve($_SERVER,static function($key)use(&$reads){$reads[]=$key;return getenv($key);},static function($dsn,$user,$password,$options)use($db,&$connected){++$connected;return$db;},'servingAnalyzer');
    file_put_contents(getenv('WEACT_SYNTHETIC_HTTP_PROOF'),json_encode(['connections'=>$connected,'rollbacks'=>$db->rollbacks,'active'=>$db->active,'envKeys'=>$reads,'bootstrap'=>defined('ABSPATH')||function_exists('get_post'),'selectCount'=>count($db->statements)],JSON_THROW_ON_ERROR));
    return;
}
function servingClean(string$path):void {if(is_file($path)||is_link($path)){unlink($path);return;}if(is_dir($path)){foreach(scandir($path)as$name)if($name!=='.'&&$name!=='..')servingClean($path.'/'.$name);rmdir($path);}}
function startHttp(string$router,array$env,string$directory):array {
    $socket=stream_socket_server('tcp://127.0.0.1:0',$errno,$errstr);if(!$socket)throw new RuntimeException('Synthetic listener failed');$port=(int)substr(strrchr(stream_socket_get_name($socket,false),':'),1);fclose($socket);
    $proc=proc_open([PHP_BINARY,'-d','display_errors=0','-S','127.0.0.1:'.$port,$router],[0=>['pipe','r'],1=>['file',$directory.'/server-output.log','a'],2=>['file',$directory.'/server-private.log','a']],$pipes,dirname(__DIR__,2),$env);
    if(!is_resource($proc))throw new RuntimeException('Synthetic server failed');fclose($pipes[0]);
    for($i=0;$i<100;$i++){$ready=@stream_socket_client('tcp://127.0.0.1:'.$port,$errno,$errstr,0.1);if($ready){fclose($ready);return[$proc,$port];}usleep(10000);}
    proc_terminate($proc);proc_close($proc);throw new RuntimeException('Synthetic server unavailable');
}
function stopHttp(array$server):void {proc_terminate($server[0]);proc_close($server[0]);}
function httpRequest(int$port,string$method,string$target):array {
    $socket=stream_socket_client('tcp://127.0.0.1:'.$port,$errno,$errstr,2);if(!$socket)throw new RuntimeException('Synthetic client failed');stream_set_timeout($socket,5);
    fwrite($socket,$method.' '.$target." HTTP/1.1\r\nHost: ignored.example.invalid\r\nCookie: PRIVATE_IGNORED_COOKIE\r\nConnection: close\r\n\r\n");$raw=stream_get_contents($socket,1048576);$meta=stream_get_meta_data($socket);fclose($socket);ok(!$meta['timed_out']&&is_string($raw));
    [$head,$body]=explode("\r\n\r\n",$raw,2);$lines=explode("\r\n",$head);ok(preg_match('~^HTTP/1\.[01] ([0-9]{3}) ~',$lines[0],$m)===1);$headers=[];foreach(array_slice($lines,1)as$line){[$key,$value]=explode(':',$line,2);$headers[strtolower($key)]=trim($value);}return['status'=>(int)$m[1],'headers'=>$headers,'body'=>$body];
}
function httpResponse(array$r,int$status,bool$head=false):void {
    ok($r['status']===$status&&$r['headers']['cache-control']==='private, no-store'&&$r['headers']['x-content-type-options']==='nosniff'&&$r['headers']['x-robots-tag']==='noindex, nofollow, noarchive');
    if($head){ok($r['body']===''&&!isset($r['headers']['content-length'])&&!isset($r['headers']['content-type']));return;}
    ok($r['headers']['content-type']==='application/json; charset=utf-8'&&$r['headers']['content-length']===(string)strlen($r['body']));$body=json_decode($r['body'],true,512,JSON_THROW_ON_ERROR);
    if($status!==200)ok($body['data']['status']===$status&&!preg_match('/PRIVATE|mysql:|synthetic_db|opensearch|password|generation|snapshot/', $r['body']));
}
$directory='/tmp/weact-http-serving-'.bin2hex(random_bytes(12));mkdir($directory,0700);chmod($directory,0700);$servers=[];
try{
    $env=array_replace($env,['WEACT_SEARCH_HTTP_SERVE_ALLOW'=>'1','WEACT_SEARCH_HTTP_RUNTIME_ALLOW'=>'1','WEACT_SEARCH_ENDPOINT'=>'http://opensearch-nori:9200','WEACT_ALLOW_STAGE_HTTP'=>'1','WEACT_SEARCH_SNAPSHOT_DIRECTORY'=>$directory,
        'WEACT_SYNTHETIC_HTTP_ENTRYPOINT_ROUTER'=>'1','WEACT_SYNTHETIC_HTTP_PROOF'=>$directory.'/proof.json']);
    $clock=new DateTimeImmutable('2026-10-11T00:00:00Z');$docs=(new Weact\NativeContentsSearchSource('weactnew_',fn()=>[row()]))->current(['12345678-1234-4234-8234-123456789abc'],$clock);$docs=array_merge($docs,(new Weact\NativePagesSearchSource('weactnew_',fn()=>[pageRow()]))->documents($clock));$records=[];
    foreach($docs as$d)$records[]=Weact\NativeSearchIndexRecord::fromPlan((new Weact\NativeSearchTokenPlan(servingAnalyzer('http://opensearch-nori:9200')))->prepare($d));$snapshot=(new Weact\NativeSearchIndexSnapshot)->replace($records);(new Weact\NativeSearchFileSnapshotStore($directory))->save($snapshot,null);$path=$directory.'/native-search-snapshot.json';$hash=hash_file('sha256',$path);
    $server=startHttp(__FILE__,$env,$directory);$servers[]=$server;$port=$server[1];$query='q='.urlencode(' 구조 ').'&mode=results';
    $r=httpRequest($port,'GET','/native-search?'.$query);httpResponse($r,200);$body=json_decode($r['body'],true);ok(array_keys($body)===['query','items','page','has_more','terms']&&$body['query']==='구조'&&count($body['items'])===2&&$body['terms']===['구조']);
    $proof=json_decode(file_get_contents($directory.'/proof.json'),true);ok($proof['connections']===1&&$proof['rollbacks']===1&&!$proof['active']&&!$proof['bootstrap']);ok(!in_array('HTTP_COOKIE',$proof['envKeys'],true));
    foreach([['HEAD','/native-search?'.$query,405,true],['POST','/native-search?'.$query,405,false],['OPTIONS','/native-search',405,false],['GET','/other?'.$query,404,false],['HEAD','/other',404,true],['GET','/%6eative-search?'.$query,404,false],['GET','/scripts/search/native-search-http.php',404,false],['GET','/../native-search?'.$query,404,false],['GET','/native-search',400,false],['GET','/native-search?q=a&q=b',400,false],['GET','/native-search?%71=a',400,false],['GET','/native-search?q=%ff',400,false],['GET','/native-search?q=%',400,false],['GET','/native-search?q=a%00b',400,false],['GET','/native-search?q[]=a',400,false],['GET','/native-search?q=a&page=%31',400,false],['GET','/native-search?q=a&mode=re%73ults',400,false],['GET','/native-search?q=a&page=01',400,false],['GET','/native-search?q=a&path=%2Ftmp',400,false],['GET','/native-search?q=a&endpoint=evil',400,false],['GET','/native-search?q='.str_repeat('x',4100),400,false]]as[$method,$target,$status,$head]){
        $r=httpRequest($port,$method,$target);httpResponse($r,$status,$head);$proof=json_decode(file_get_contents($directory.'/proof.json'),true);ok($proof['connections']===0&&$proof['envKeys']===[]&&!$proof['bootstrap']);if($status===405)ok($r['headers']['allow']==='GET');
    }
    $r=httpRequest($port,'GET','/native-search?q=a%26b%3Dc%2Bd%25');httpResponse($r,200);ok(json_decode($r['body'],true)['query']==='a&b=c+d%');
    // Real file authority failures never become fake empty HTTP success.
    $raw=file_get_contents($path);file_put_contents($path,'{"invalid":"PRIVATE"}');httpResponse(httpRequest($port,'GET','/native-search?'.$query),503);ok(file_get_contents($path)==='{"invalid":"PRIVATE"}');
    unlink($path);httpResponse(httpRequest($port,'GET','/native-search?'.$query),503);ok(!file_exists($path));file_put_contents($path,$raw);chmod($path,0600);
    $empty=(new Weact\NativeSearchIndexSnapshot)->snapshot();$store=new Weact\NativeSearchFileSnapshotStore($directory);$store->save($empty,$snapshot['generation']);$r=httpRequest($port,'GET','/native-search?'.$query);httpResponse($r,200);ok(json_decode($r['body'],true)['items']===[]);$store->save($snapshot,$empty['generation']);
    foreach(['rollback','lateReadonly','contentChanged']as$fault){$s=startHttp(__FILE__,array_replace($env,['WEACT_SYNTHETIC_HTTP_FAULT'=>$fault]),$directory);$servers[]=$s;$r=httpRequest($s[1],'GET','/native-search?'.$query);httpResponse($r,503);$proof=json_decode(file_get_contents($directory.'/proof.json'),true);ok($proof['rollbacks']===1&&!$proof['bootstrap']);ok(!str_contains($r['body'],'PRIVATE'));}
    $s=startHttp(__FILE__,array_replace($env,['WEACT_SEARCH_HTTP_SERVE_ALLOW'=>'0']),$directory);$servers[]=$s;httpResponse(httpRequest($s[1],'GET','/native-search?'.$query),503);$proof=json_decode(file_get_contents($directory.'/proof.json'),true);ok($proof['connections']===0);
    $s=startHttp(__FILE__,array_replace($env,['WEACT_SEARCH_SOURCE_DB_HOST'=>'localhost']),$directory);$servers[]=$s;httpResponse(httpRequest($s[1],'GET','/native-search?'.$query),503);$proof=json_decode(file_get_contents($directory.'/proof.json'),true);ok($proof['connections']===0);
    // Exercise the actual deployed script, with no fixture PDO/analyzer seam.
    $s=startHttp(__DIR__.'/../../scripts/search/native-search-http.php',[],$directory);$servers[]=$s;httpResponse(httpRequest($s[1],'GET','/native-search?'.$query),503);httpResponse(httpRequest($s[1],'GET','/native-search?q=a&q=b'),400);httpResponse(httpRequest($s[1],'HEAD','/native-search?'.$query),405,true);httpResponse(httpRequest($s[1],'GET','/unknown'),404);
    ok(hash_file('sha256',$path)===$hash&&!defined('ABSPATH')&&!function_exists('get_post')&&!class_exists('WP_Post'));
}finally{foreach(array_reverse($servers)as$server)stopHttp($server);servingClean($directory);}
ok(!file_exists($directory));echo "Native search HTTP entrypoint assertions passed: $checks\n";
