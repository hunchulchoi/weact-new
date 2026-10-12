<?php
declare(strict_types=1);
namespace Weact;

/** @internal Only the owned clone MU entry may install this startup fence.
 * Not an authentication grant or a sandbox for direct driver/network calls.
 */
final class CmsPrivateFixtureReadonly
{
    private const ERROR='Private CMS fixture bootstrap refused';
    private static ?array $state=null;
    private static array $position=['stage'=>'idle','reason'=>'context'];
    private static ?array $failure=null;
    private static function at(string $stage,string $reason='context',?string $function=null):void {self::$position=['stage'=>$stage,'reason'=>$reason];if($function!==null)self::$position['function']=$function;}
    public static function diagnostic():array {return self::$failure??self::$position;}
    private static function require(bool $ok,?string $stage=null,?string $reason=null): void {if(!$ok){if($stage!==null)self::at($stage,$reason??'context');self::$failure??=self::$position;throw new \RuntimeException(self::ERROR);}}

    private static function request(): array
    {
        if(getenv('WEACT_NEXT_CMS_PRIVATE_PROVISION_MODE')!==false){
            $path='/workspace/scripts/fixtures/next-cms-private-provision.php';$operation=getenv('WEACT_NEXT_CMS_PRIVATE_PROVISION_MODE');
            self::require(PHP_SAPI==='cli'&&($_SERVER['SCRIPT_FILENAME']??null)===$path&&realpath($path)===$path&&is_file($path)&&is_readable($path)&&!is_writable($path));
            self::require(($_SERVER['argv']??null)===[$path]&&($_SERVER['argc']??null)===1);
            foreach(['REQUEST_METHOD','QUERY_STRING']as$key)self::require(!array_key_exists($key,$_SERVER));
            // Core normalizes this CLI server field before the owned MU entry.
            self::require(!array_key_exists('REQUEST_URI',$_SERVER)||$_SERVER['REQUEST_URI']==='');
            self::require(in_array($operation,['setup','inspect','cleanup','issue_session'],true));
            return ['CLI',$path,$operation];
        }
        $method=$_SERVER['REQUEST_METHOD']??null;$uri=$_SERVER['REQUEST_URI']??null;
        self::require(is_string($method)&&is_string($uri)&&strlen($uri)<=8192&&!preg_match('/[\x00-\x20\x7f\\\\#]/',$uri));
        $pieces=explode('?',$uri,2);$path=$pieces[0];$raw=$pieces[1]??'';
        self::require(!str_contains($path,'%')&&($_SERVER['QUERY_STRING']??'')===$raw);
        $query=[];foreach($raw===''?[]:explode('&',$raw)as$pair){self::require($pair!==''&&!preg_match('/%(?![a-f0-9]{2})/i',$pair));$p=explode('=',$pair,2);self::require(count($p)===2);$key=urldecode($p[0]);$value=urldecode($p[1]);self::require(preg_match('//u',$key)===1&&preg_match('//u',$value)===1&&!preg_match('/[\x00-\x1f\x7f]/',$key.$value)&&preg_match('/^[a-zA-Z][a-zA-Z0-9_]*$/D',$key)===1&&!array_key_exists($key,$query));$query[$key]=$value;}
        if($path==='/wp-admin/admin-post.php')self::require($method==='GET'&&$query===['action'=>'weact_cms_session']);
        else {self::require(preg_match('#^/wp-json/weact/v1/next-cms/(workspace|items|detail|media|save|create)$#D',$path)===1);$name=substr($path,strrpos($path,'/')+1);self::require($method===(in_array($name,['save','create'],true)?'POST':'GET'));$allowed=match($name){'workspace'=>[],'items'=>['resource','q','page','perPage','status','sort'],'detail'=>['resource','id','format'],'media'=>['resource','id','attachment','uuid','version','sha','variant'],default=>[]};foreach($query as$key=>$value)self::require(in_array($key,$allowed,true));}
        return [$method,$uri,$raw];
    }
    private static function context(): array
    {
        self::at('context');global $wpdb;
        $diagnostics=getenv('WEACT_NEXT_CMS_PRIVATE_DIAGNOSTICS');self::require($diagnostics===false||$diagnostics==='0'||$diagnostics==='1');
        foreach(['WEACT_NEXT_CMS_PRIVATE_FIXTURE'=>'1','WEACT_NEXT_CMS_PRIVATE_FIXTURE_ORIGIN'=>'http://127.0.0.1:18082','WEACT_NEXT_CMS_BRIDGE_ENABLED'=>'1','WEACT_DATA_SCOPE'=>'weact-new','WEACT_WORKER_ENABLED'=>'0','WEACT_DEMO'=>'0','WEACT_SEARCH_HTTP_SERVE_ALLOW'=>'0']as$k=>$v)self::require(getenv($k)===$v);
        $run=getenv('WEACT_NEXT_CMS_PRIVATE_FIXTURE_RUN');self::require(is_string($run)&&preg_match('/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/D',$run)===1);
        self::require(defined('WP_DISABLE_FATAL_ERROR_HANDLER')&&WP_DISABLE_FATAL_ERROR_HANDLER===true&&defined('DISABLE_WP_CRON')&&DISABLE_WP_CRON===true&&function_exists('wp_get_environment_type')&&wp_get_environment_type()==='staging'&&class_exists('wpdb',false)&&$wpdb instanceof \wpdb&&$wpdb->prefix==='weactnew_');
        $scope=getenv('WEACT_NEXT_CMS_WRITE_SCOPE');$allow=getenv('WEACT_NEXT_CMS_DRAFT_PILOT_ALLOW');$pilotRun=getenv('WEACT_NEXT_CMS_DRAFT_PILOT_RUN');
        self::require($scope==='fixture'||($scope==='disabled'&&$allow==='1'&&$pilotRun===$run));
        $request=self::request();$provision=null;
        if($request[0]==='CLI'){
            self::require($scope==='disabled'&&$allow==='1'&&$pilotRun===$run&&getenv('WEACT_NEXT_CMS_WRITE_PILOT_ALLOW')==='1'&&getenv('WEACT_NEXT_CMS_WRITE_PILOT_RUN')===$run&&getenv('WEACT_STAGE_TEST_ALLOW')==='1');
            self::require(defined('WP_CACHE')&&WP_CACHE===false&&defined('WP_USE_THEMES')&&WP_USE_THEMES===false);
            $channel=getenv('WEACT_NEXT_CMS_PRIVATE_SESSION_CHANNEL');self::require($channel===false||$channel==='exec-ram');
            $provision=['allow'=>getenv('WEACT_NEXT_CMS_WRITE_PILOT_ALLOW'),'run'=>getenv('WEACT_NEXT_CMS_WRITE_PILOT_RUN'),'stageAllow'=>getenv('WEACT_STAGE_TEST_ALLOW'),'sessionChannel'=>$channel];
        }
        // Preserve request tuple indices used by the existing HTTP release fence.
        return [$run,$request,['writeScope'=>$scope,'mode'=>$scope==='fixture'?'fixture':'draftPilot','draftPilotAllow'=>$allow,'draftPilotRun'=>$pilotRun,'provision'=>$provision,'diagnostics'=>$diagnostics]];
    }
    private static function pin(): void
    {
        self::at('pin','driver');global $wpdb;$s=self::$state;self::require($s!==null&&$wpdb===$s['db']&&$wpdb->dbh===$s['handle']&&mysqli_thread_id($s['handle'])===$s['thread']);mysqli_report(MYSQLI_REPORT_ERROR|MYSQLI_REPORT_STRICT);
    }
    /** Restricted MySQL lexical subset, not a general SQL parser. Unknown syntax refuses. */
    private static function readable(string $sql): bool
    {
        self::at('readable','syntax');
        if(strlen($sql)>2097152||preg_match('//u',$sql)!==1||preg_match('/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/',$sql))return false;
        $plain='';$n=strlen($sql);
        for($i=0;$i<$n;$i++){$c=$sql[$i];if($c==="'"||$c==='`'){$quote=$c;$closed=false;for(++$i;$i<$n;$i++){if($sql[$i]==='\\'&&$quote==="'"){if(++$i>=$n)return false;continue;}if($sql[$i]===$quote){if($i+1<$n&&$sql[$i+1]===$quote){++$i;continue;}$closed=true;break;}}if(!$closed)return false;$plain.=' literal ';}else{$plain.=$c;}}
        if(preg_match('/[^\x09\x0a\x0d\x20-\x7e]/',$plain))return false;
        if(preg_match('/[;"\\\\#:]|--|\/\*|\*\//',$plain))return false;
        self::at('readable','verb');
        if(preg_match('/\b(?:INTO|OUTFILE|DUMPFILE|FOR|LOCK|PROCEDURE|ASSIGN|INSERT|UPDATE|DELETE|REPLACE|CREATE|ALTER|DROP|TRUNCATE|CALL|HANDLER|SET|COMMIT|ROLLBACK|START|UNLOCK|GRANT|REVOKE)\b/i',$plain))return false;
        if(!preg_match('/^\s*(SELECT|SHOW|DESCRIBE|DESC)\b/i',$plain,$verb))return false;
        self::at('readable','variable');
        if(str_contains($plain,'@')&&!preg_match('/^\s*SELECT\s+@@session\.(in_transaction|autocommit|sql_mode)\s*$/Di',$plain))return false;
        preg_match_all('/\b([a-zA-Z_][a-zA-Z0-9_]*)\s*\(/',$plain,$functions);
        foreach($functions[1]as$f)if(!in_array(strtoupper($f),['IN','EXISTS','NOT','AND','OR','ON','WHERE','SELECT','COUNT','MAX','MIN','SUM','AVG','COALESCE','IFNULL','NULLIF','IF','DATABASE','CONCAT','CONCAT_WS','LOWER','UPPER','LENGTH','OCTET_LENGTH','CHAR_LENGTH','CAST','CONVERT','TRIM','LTRIM','RTRIM','SUBSTRING','SUBSTR','ABS','FLOOR','CEIL','ROUND','DATE_FORMAT','UNIX_TIMESTAMP','YEAR','MONTH','DAY','FIELD','FIND_IN_SET'],true)){self::at('readable','function',match(strtoupper($f)){'VERSION'=>'version','UTC_TIMESTAMP'=>'utc_timestamp',default=>'other'});return false;}
        return true;
    }
    private static function checked($value){self::at('transaction','driver');self::require($value!==false&&(self::$state['db']->last_error??'')==='');return$value;}
    private static function control(string $sql): void
    {
        // Fixed transaction controls bypass mutable WordPress query transformers.
        // No caller SQL reaches this direct driver operation.
        self::pin();self::at('transaction','transaction');self::require(in_array($sql,['START TRANSACTION READ ONLY','ROLLBACK'],true));
        self::require(mysqli_query(self::$state['handle'],$sql)===true);self::pin();
    }
    private static function clean(): void {self::at('finish','transaction');self::require(function_exists('wp_cache_flush')&&wp_cache_flush()===true);}
    private static function refuse(): never
    {
        self::$failure??=self::$position;
        if(self::$state!==null){if(self::$state['refusing']??false)throw new \RuntimeException(self::ERROR);self::$state['refusing']=true;self::$state['poison']=true;try{self::pin();if(self::$state['owned']){self::control('ROLLBACK');self::$state['owned']=false;}self::clean();}catch(\Throwable $ignored){}}
        throw new \RuntimeException(self::ERROR);
    }
    private static function filter($sql)
    {
        try {self::pin();self::at('query-filter','syntax');self::require(is_string($sql));self::at('query-filter','context');self::require(!self::$state['poison']);$context=self::context();self::at('query-filter','context');self::require($context===self::$state['context']);
            // Later SQL transformers could change checked SELECT to implicit-commit DDL.
            global $wp_filter;self::require(isset($wp_filter['query'])&&$wp_filter['query'] instanceof \WP_Hook);{$last=$wp_filter['query']->callbacks[PHP_INT_MAX]??[];$tail=end($last);self::require(is_array($tail)&&($tail['function']??null)===self::$state['filter']);}
            self::require(self::readable($sql));self::at('query-filter','driver');return$sql;
        }catch(\Throwable $error){self::refuse();}
    }
    private static function finish(): void
    {
        try {self::pin();self::at('finish','context');self::require(function_exists('did_action')&&function_exists('doing_action')&&did_action('wp_loaded')>0&&!doing_action('wp_loaded')&&!doing_action('init')&&!doing_action('plugins_loaded'));$context=self::context();self::at('finish','context');self::require(!self::$state['poison']&&$context===self::$state['context']);self::require(in_array(self::checked(self::$state['db']->get_var('SELECT @@session.in_transaction')),[1,'1'],true),'finish','transaction');self::control('ROLLBACK');self::$state['owned']=false;self::require(in_array(self::checked(self::$state['db']->get_var('SELECT @@session.in_transaction')),[0,'0'],true),'finish','transaction');self::clean();
            self::at('finish','context');$s=self::$state;remove_filter('query',$s['filter'],PHP_INT_MAX);
            if($s['context'][1][0]==='CLI'){global $wp_filter;foreach(($wp_filter['query']->callbacks??[])as$list)foreach($list as$entry)self::require(($entry['function']??null)!==$s['filter']);self::require(self::context()===$s['context']);}
            restore_exception_handler();mysqli_report($s['report']);$s['db']->suppress_errors($s['suppressed']);self::$state=null;
        }catch(\Throwable $e){self::refuse();}
    }
    public static function register(): void
    {
        self::$failure=null;self::at('register');
        try {self::require(self::$state===null);$context=self::context();global $wpdb;self::at('pin','driver');$handle=$wpdb->dbh;self::require($handle instanceof \mysqli);$thread=mysqli_thread_id($handle);self::require($thread>0);$driver=new \mysqli_driver;$report=$driver->report_mode;mysqli_report(MYSQLI_REPORT_ERROR|MYSQLI_REPORT_STRICT);$suppressed=$wpdb->suppress_errors(true);
            $filter=static fn($sql)=>self::filter($sql);self::$state=['db'=>$wpdb,'handle'=>$handle,'thread'=>$thread,'report'=>$report,'suppressed'=>$suppressed,'context'=>$context,'filter'=>$filter,'owned'=>false,'poison'=>false];set_exception_handler(static function(\Throwable $error):void{try{self::refuse();}catch(\Throwable $ignored){}if(!headers_sent()){http_response_code(503);header('Content-Type: application/json; charset=utf-8');header('Cache-Control: private, no-store');header('Vary: Cookie');header('X-Content-Type-Options: nosniff');header('X-Robots-Tag: noindex, nofollow');}echo '{"code":"SOURCE_UNAVAILABLE"}';});
            add_filter('query',$filter,PHP_INT_MAX);
            self::at('transaction','transaction');self::require(in_array(self::checked($wpdb->get_var('SELECT @@session.in_transaction')),[0,'0'],true)&&in_array(self::checked($wpdb->get_var('SELECT @@session.autocommit')),[1,'1'],true),'transaction','transaction');$mode=self::checked($wpdb->get_var('SELECT @@session.sql_mode'));self::require(is_string($mode)&&!preg_match('/(?:NO_BACKSLASH_ESCAPES|ANSI_QUOTES)/i',$mode),'transaction','transaction');self::control('START TRANSACTION READ ONLY');self::$state['owned']=true;self::require(in_array(self::checked($wpdb->get_var('SELECT @@session.in_transaction')),[1,'1'],true),'transaction','transaction');
            foreach(['admin_post_weact_cms_session','admin_post_nopriv_weact_cms_session']as$hook)add_action($hook,static function():void{if(self::$state!==null){try{self::at('finish','context');self::require(self::$state['context'][1][1]==='/wp-admin/admin-post.php?action=weact_cms_session');self::finish();}catch(\Throwable $e){self::refuse();}}},PHP_INT_MIN);
            add_filter('rest_pre_dispatch',static function($response,$server,$request){if(self::$state!==null){try{self::at('finish','context');$path=explode('?',self::$state['context'][1][1],2)[0];self::require($response===null&&'/wp-json'.$request->get_route()===$path&&$request->get_method()===self::$state['context'][1][0]);self::finish();}catch(\Throwable $e){self::refuse();}}return$response;},PHP_INT_MAX,3);
            add_action('shutdown',static function():void{if(self::$state!==null&&self::$state['owned']){try{self::control('ROLLBACK');self::$state['owned']=false;self::clean();}catch(\Throwable $ignored){}}},PHP_INT_MAX);
        }catch(\Throwable $e){self::refuse();}
    }
    /** Fixed owned CLI only; never an HTTP or general CLI write exemption. */
    public static function releaseForProvisioning(): void
    {
        try {self::at('finish','context');self::require(self::$state!==null&&self::$state['context'][1][0]==='CLI');self::finish();}
        catch(\Throwable $e){self::refuse();}
    }
}
