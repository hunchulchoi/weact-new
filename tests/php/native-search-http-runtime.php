<?php
declare(strict_types=1);
$file=__DIR__.'/../../wp-content/plugins/weact-core/src/NativeSearchHttpRuntime.php';
if(!is_file($file))throw new RuntimeException('Native HTTP runtime missing');
require_once $file;
require_once __DIR__.'/../../wp-content/plugins/weact-core/src/NativeSearchTokenPlan.php';
ob_start();require __DIR__.'/native-corpus-source-dry-run.php';$prior=ob_get_clean();
if(!preg_match('/^native corpus dry-run assertions passed: [0-9]+\n$/D',$prior))throw new RuntimeException('Typed fixture failed');
$checks=0;
class HttpPDO extends CorpusPDO {
    public bool $withdraw=false,$changed=false;
    public function rowsFor(string $sql,array $bound): array {
        if(str_contains($sql,'weact_contents')&&isset($bound[':publicId0'])){
            $ids=[];foreach($bound as$key=>[$value,$type])if(str_starts_with($key,':publicId'))$ids[]=$value;
            $rows=array_values(array_filter($this->contents,fn($r)=>in_array($r['public_id'],$ids,true)));
            if($this->withdraw)return[];if($this->changed&&$rows)$rows[0]['native_body']='current changed';return array_slice($rows,0,$bound[':limit'][0]);
        }
        $rows=parent::rowsFor($sql,$bound);if($this->changed&&str_contains($sql,'weact_contents')&&$rows)$rows[0]['native_body']='current changed';return$rows;
    }
}
class HttpAmbiguousPDO extends HttpPDO {
    public function beginTransaction():bool {++$this->begins;$this->active=true;if($this->fault==='throw')throw new RuntimeException('PRIVATE BEGIN');return false;}
}
function httpAnalyzer(?callable $during=null,?array &$calls=null): Closure {
    $calls=[];return static function($endpoint)use($during,&$calls){ok($endpoint==='http://opensearch-nori:9200');return new Weact\Nori($endpoint,new Weact\NativeNoriTransport($endpoint,static function($url,$options)use($during,&$calls){
        $calls[]=$url;ok($url==='http://opensearch-nori:9200/_analyze'&&$options[CURLOPT_FOLLOWLOCATION]===false&&$options[CURLOPT_TIMEOUT_MS]<=3000);
        if($during!==null)$during();$body='{"tokens":[{"token":"구조"}]}';ok($options[CURLOPT_WRITEFUNCTION](null,$body)===strlen($body));return['status'=>200,'contentType'=>'application/json'];
    },true));};
}
function httpClean(string $path): void {if(is_link($path)||is_file($path)){unlink($path);return;}if(is_dir($path)){foreach(scandir($path)as$n)if($n!=='.'&&$n!=='..')httpClean($path.'/'.$n);rmdir($path);}}
function response(array $value,int $status): void {
    ok(array_keys($value)===['status','headers','body']&&$value['status']===$status);
    ok($value['headers']['Cache-Control']==='private, no-store'&&$value['headers']['X-Content-Type-Options']==='nosniff'&&$value['headers']['X-Robots-Tag']==='noindex, nofollow, noarchive');
    if($value['body']!==null)ok($value['headers']['Content-Length']===(string)strlen(json_encode($value['body'],JSON_THROW_ON_ERROR)));
    if($status===503)ok($value['body']===['code'=>'weact_search_unavailable','message'=>'검색을 잠시 사용할 수 없습니다. 잠시 후 다시 시도해 주세요.','data'=>['status'=>503]]);
}
$directory='/tmp/weact-http-runtime-'.bin2hex(random_bytes(12));mkdir($directory,0700);chmod($directory,0700);
try{
    $env=array_replace($env,['WEACT_SEARCH_HTTP_RUNTIME_ALLOW'=>'1','WEACT_SEARCH_ENDPOINT'=>'http://opensearch-nori:9200','WEACT_ALLOW_STAGE_HTTP'=>'1','WEACT_SEARCH_SNAPSHOT_DIRECTORY'=>$directory]);
    $valid=[['q',urlencode(' 구조 ')],['mode','results']];
    // Preflight must run before any configuration, factory or private path use.
    foreach([['HEAD',[],405],['POST',$valid,405],['get',$valid,405],['GET',[],400],['GET',[['q','a'],['q','b']],400],['GET',[['%71','a']],400],['GET',[['q','%ff']],400],['GET',[['q','%']],400],['GET',[['q','a'],['page','01']],400],['GET',[['q','a'],['mode','suggestions']],400],['GET',[['q','a'],['host','evil']],400]]as[$method,$pairs,$status]){
        $pdoCalls=0;$analyzerCalls=0;$r=Weact\NativeSearchHttpRuntime::handle($method,$pairs,[],function()use(&$pdoCalls){++$pdoCalls;throw new RuntimeException('PRIVATE');},function()use(&$analyzerCalls){++$analyzerCalls;throw new RuntimeException('PRIVATE');});response($r,$status);ok($pdoCalls===0&&$analyzerCalls===0&&!file_exists($directory.'/.native-search-snapshot.lock'));if($method==='HEAD')ok($r['body']===null&&!isset($r['headers']['Content-Type'],$r['headers']['Content-Length']));
    }
    foreach([['WEACT_SEARCH_HTTP_RUNTIME_ALLOW','0'],['WEACT_SEARCH_ENDPOINT','https://evil.invalid'],['WEACT_ALLOW_STAGE_HTTP','0'],['WEACT_SEARCH_SOURCE_ENVIRONMENT','production'],['WEACT_SEARCH_SOURCE_DB_HOST','localhost'],['WEACT_DATA_SCOPE','other'],['WEACT_SEARCH_SNAPSHOT_DIRECTORY','/tmp/PRIVATE_missing']]as[$key,$value]){$called=false;$r=Weact\NativeSearchHttpRuntime::handle('GET',$valid,array_replace($env,[$key=>$value]),function()use(&$called){$called=true;return new HttpPDO;},httpAnalyzer());response($r,503);ok(!$called);}
    $clock=new DateTimeImmutable('2026-10-11T00:00:00Z');$docs=(new Weact\NativeContentsSearchSource('weactnew_',fn()=>[row()]))->current(['12345678-1234-4234-8234-123456789abc'],$clock);
    $docs=array_merge($docs,(new Weact\NativePagesSearchSource('weactnew_',fn()=>[pageRow()]))->documents($clock));$records=[];
    foreach($docs as$d)$records[]=Weact\NativeSearchIndexRecord::fromPlan((new Weact\NativeSearchTokenPlan(httpAnalyzer()($env['WEACT_SEARCH_ENDPOINT'])))->prepare($d));
    $snapshot=(new Weact\NativeSearchIndexSnapshot)->replace($records);$store=new Weact\NativeSearchFileSnapshotStore($directory);$store->save($snapshot,null);$path=$directory.'/native-search-snapshot.json';$hash=hash_file('sha256',$path);$names=scandir($directory);
    $db=new HttpPDO;$db->contents=[row()];$db->pages=[pageRow()];$calls=[];$factory=[];
    ob_start();$r=Weact\NativeSearchHttpRuntime::handle('GET',$valid,$env,function($dsn,$user,$password,$options)use($db,&$factory){$factory=[$dsn,$user,$password,$options];return$db;},httpAnalyzer(null,$calls));ok(ob_get_clean()==='');response($r,200);
    ok($r['body']['query']==='구조'&&$r['body']['terms']===['구조']&&count($r['body']['items'])===2&&!$r['body']['has_more']);
    ok($db->rollbacks===1&&!$db->active&&$db->verifications===2&&count($calls)===1&&$factory[3][PDO::ATTR_PERSISTENT]===false&&$factory[3][PDO::ATTR_TIMEOUT]===5);
    foreach($r['body']['items']as$item)ok(array_keys($item)===['title','excerpt','label','url','title_html','excerpt_html']);
    $nativeClock=null;foreach($db->statements as$s){ok($s->closed);if(!$s->verification){ok(str_starts_with($s->sql,'SELECT '));foreach($s->bound as[$value,$type])ok($type===(is_int($value)?PDO::PARAM_INT:PDO::PARAM_STR));$stamp=(new DateTimeImmutable($s->bound[':nativeAsOf'][0],new DateTimeZone('UTC')))->format('Y-m-d H:i:s.u');$nativeClock??=$stamp;ok($stamp===$nativeClock);}}
    foreach($db->commands as$sql)ok(str_starts_with($sql,'SET SESSION ')||str_starts_with($sql,'SELECT '));
    foreach([[[],1,2],[[['page','2'],['mode','results']],2,0],[[['mode','suggest']],1,2]]as[$extra,$page,$count]){$db=new HttpPDO;$db->contents=[row()];$db->pages=[pageRow()];$r=Weact\NativeSearchHttpRuntime::handle('GET',array_merge([['q',urlencode('구조')]],$extra),$env,fn()=>$db,httpAnalyzer());response($r,200);ok($r['body']['page']===$page&&count($r['body']['items'])===$count&&$db->rollbacks===1);}
    // Analyzer query-limit errors remain 400 only after clean rollback.
    $db=new HttpPDO;$terms=[];for($i=0;$i<33;$i++)$terms[]=['token'=>'token'.$i];
    $tooMany=static function($endpoint)use($terms){return new Weact\Nori($endpoint,new Weact\NativeNoriTransport($endpoint,static function($url,$options)use($terms){$body=json_encode(['tokens'=>$terms],JSON_THROW_ON_ERROR);$options[CURLOPT_WRITEFUNCTION](null,$body);return['status'=>200,'contentType'=>'application/json'];},true));};
    $r=Weact\NativeSearchHttpRuntime::handle('GET',$valid,$env,fn()=>$db,$tooMany);response($r,400);ok($db->rollbacks===1&&!$db->active&&$db->verifications===2);
    $db=new HttpPDO;$db->fault='rollback';response(Weact\NativeSearchHttpRuntime::handle('GET',$valid,$env,fn()=>$db,$tooMany),503);ok($db->rollbacks===1);
    foreach([[],['query'=>'구조','page'=>0,'mode'=>'suggest'],['query'=>' 구조 ','page'=>1,'mode'=>'suggest'],['query'=>'구조','page'=>1,'mode'=>'suggest','private'=>'PRIVATE']]as$badRequest){try{Weact\NativeSearchHttpController::complete([], $badRequest);ok(false);}catch(RuntimeException$error){ok($error->getMessage()==='Search HTTP unavailable');}}

    foreach(['session','begin','readonly','lateReadonly','isolation','deadline','lateDeadline','verifyQuery','verifyExtra','driver','attributes','prepare','bind','execute','fetch','silent','close','rollback','rollbackThrow','contentChanged','pageChanged']as$fault){$db=new HttpPDO;$db->fault=$fault;$db->contents=[row()];$db->pages=[pageRow()];response(Weact\NativeSearchHttpRuntime::handle('GET',$valid,$env,fn()=>$db,httpAnalyzer()),503);if(!in_array($fault,['session','begin'],true))ok($db->rollbacks===1);ok(hash_file('sha256',$path)===$hash&&scandir($directory)===$names);}
    foreach([true,1,'0',null]as$persistent){$db=new HttpPDO;$db->persistent=$persistent;response(Weact\NativeSearchHttpRuntime::handle('GET',$valid,$env,fn()=>$db,httpAnalyzer()),503);ok($db->begins===0&&$db->rollbacks===0);}
    $db=new HttpPDO;$db->active=true;response(Weact\NativeSearchHttpRuntime::handle('GET',$valid,$env,fn()=>$db,httpAnalyzer()),503);ok($db->active&&$db->commands===[]&&$db->rollbacks===0);
    foreach(['false','throw']as$fault){$db=new HttpAmbiguousPDO;$db->fault=$fault;response(Weact\NativeSearchHttpRuntime::handle('GET',$valid,$env,fn()=>$db,httpAnalyzer()),503);ok(!$db->active&&$db->rollbacks===1);}
    foreach(['withdraw','changed']as$flag){$db=new HttpPDO;$db->contents=[row()];$db->pages=[pageRow()];$db->$flag=true;$r=Weact\NativeSearchHttpRuntime::handle('GET',$valid,$env,fn()=>$db,httpAnalyzer());response($r,200);ok(count($r['body']['items'])===1&&$r['body']['items'][0]['url']==='/?view=about'&&!$db->active);}
    $db=new HttpPDO;response(Weact\NativeSearchHttpRuntime::handle('GET',$valid,$env,fn()=>$db,fn()=>null),503);ok($db->rollbacks===1);
    $db=new HttpPDO;response(Weact\NativeSearchHttpRuntime::handle('GET',$valid,$env,fn()=>$db,httpAnalyzer(static function(){throw new RuntimeException('PRIVATE ANALYZER');})),503);ok($db->rollbacks===1);
    $db=new HttpPDO;response(Weact\NativeSearchHttpRuntime::handle('GET',$valid,$env,fn()=>$db,httpAnalyzer(),fn()=>true),503);ok($db->begins===0);
    $db=new HttpPDO;$stop=false;response(Weact\NativeSearchHttpRuntime::handle('GET',$valid,$env,fn()=>$db,httpAnalyzer(static function()use(&$stop){$stop=true;}),static function()use(&$stop){return$stop;}),503);ok($db->rollbacks===1&&!$db->active&&count($db->statements)===1);
    $db=new HttpPDO;response(Weact\NativeSearchHttpRuntime::handle('GET',$valid,$env,fn()=>$db,httpAnalyzer(),static function()use($db){if($db->rollbacks>0)throw new RuntimeException('PRIVATE STOP');return false;}),503);ok($db->rollbacks===1&&!$db->active);
    foreach([false,0]as$persistent){$db=new HttpPDO;$db->persistent=$persistent;response(Weact\NativeSearchHttpRuntime::handle('GET',$valid,$env,fn()=>$db,httpAnalyzer()),200);}
    foreach([5,5.0,'5','5.000000']as$limit){$db=new HttpPDO;$db->limitReport=$limit;response(Weact\NativeSearchHttpRuntime::handle('GET',$valid,$env,fn()=>$db,httpAnalyzer()),200);}
    foreach(['05',true,6,'5.0000000']as$limit){$db=new HttpPDO;$db->limitReport=$limit;response(Weact\NativeSearchHttpRuntime::handle('GET',$valid,$env,fn()=>$db,httpAnalyzer()),503);ok($db->rollbacks===1);}
    $internal=array_replace($env,['WEACT_SEARCH_SOURCE_REMOTE_ALLOW'=>'0','WEACT_SEARCH_SOURCE_INTERNAL_ALLOW'=>'1','WEACT_SEARCH_SOURCE_DB_HOST'=>'mariadb']);$db=new HttpPDO;response(Weact\NativeSearchHttpRuntime::handle('GET',$valid,$internal,fn()=>$db,httpAnalyzer()),200);
    // Existing file+lock are required; runtime never repairs or creates either.
    $raw=file_get_contents($path);foreach(['','{}',substr($raw,0,-1)]as$bad){file_put_contents($path,$bad);$db=new HttpPDO;response(Weact\NativeSearchHttpRuntime::handle('GET',$valid,$env,fn()=>$db,httpAnalyzer()),503);ok($db->rollbacks===1&&file_get_contents($path)===$bad);}unlink($path);$db=new HttpPDO;response(Weact\NativeSearchHttpRuntime::handle('GET',$valid,$env,fn()=>$db,httpAnalyzer()),503);ok(!file_exists($path)&&$db->rollbacks===1);
    // A trusted cancellation callback can itself block. The final post-rollback
    // boundary must check monotonic time AFTER that callback before response.
    $store->save($snapshot,null);$db=new HttpPDO;$delay=false;$postChecks=0;$started=hrtime(true);
    $r=Weact\NativeSearchHttpRuntime::handle('GET',$valid,$env,fn()=>$db,httpAnalyzer(),static function()use($db,&$delay,&$postChecks){if($db->rollbacks>0&&++$postChecks===2){$delay=true;usleep(15500000);}return false;});
    response($r,503);ok($delay&&!$db->active&&$db->rollbacks===1&&(hrtime(true)-$started)>=15000000000&&hash_file('sha256',$path)===$hash);
    $method=new ReflectionMethod(Weact\NativeSearchHttpRuntime::class,'check');try{$method->invoke(null,0,null);ok(false);}catch(RuntimeException$error){ok($error->getMessage()==='Search HTTP unavailable');}
    ok(!defined('ABSPATH')&&!class_exists('WP_Post')&&!function_exists('get_post')&&!function_exists('wp_remote_post'));
}finally{httpClean($directory);}
ok(!file_exists($directory));echo "Native search HTTP runtime assertions passed: $checks\n";
