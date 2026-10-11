<?php
declare(strict_types=1);

/** Fixed clone CLI entry. Credentials require trusted private Exec RAM capture. */
final class NextCmsPrivateProvision
{
    private const ENTRY='/workspace/scripts/fixtures/next-cms-private-provision.php';
    private const ROOT='/var/www/html/';
    private const FIXTURE='/workspace/scripts/fixtures/next-cms-write-pilot.php';
    private const ERROR='Private CMS fixture provisioning refused';
    private const PHASES=['entry-context','pre-core','bootstrap','post-bootstrap-context','readonly-release','fixture-load','fixture-execute','result-validation','session-validation'];
    private static string $phase='entry-context';
    /** Fixed-only observability: never a Throwable, SQL, request or credential. */
    private static function failure():array
    {
        $base=['result'=>'FAIL','code'=>'SOURCE_UNAVAILABLE','httpValidated'=>false];
        if(getenv('WEACT_NEXT_CMS_PRIVATE_DIAGNOSTICS')!=='1'||!in_array(self::$phase,self::PHASES,true))return$base;
        $diagnostic=['phase'=>self::$phase];
        try{
            if(class_exists('Weact\\CmsPrivateFixtureReadonly',false)&&method_exists('Weact\\CmsPrivateFixtureReadonly','diagnostic')){
                $value=\Weact\CmsPrivateFixtureReadonly::diagnostic();
                if(!is_array($value))return$base;
                $keys=array_keys($value);sort($keys);
                if(($keys!==['reason','stage']&&$keys!==['function','reason','stage'])
                    ||!in_array($value['stage']??null,['idle','register','context','pin','transaction','query-filter','readable','finish'],true)
                    ||!in_array($value['reason']??null,['syntax','verb','variable','function','context','driver','transaction'],true)
                    ||(array_key_exists('function',$value)&&(($value['reason']??null)!=='function'||!in_array($value['function'],['version','utc_timestamp','other'],true))))return$base;
                $diagnostic['readonly']=$value;
            }
        }catch(Throwable $ignored){return$base;}
        return$base+['diagnostic'=>$diagnostic];
    }
    private static function check(bool $ok):void {if(!$ok)throw new RuntimeException(self::ERROR);}
    private static function file(string $path):void {self::check(realpath($path)===$path&&is_file($path)&&is_readable($path)&&!is_link($path)&&!is_writable($path));}
    private static function context(bool $bootstrapped=false):array
    {
        self::check(PHP_SAPI==='cli'&&($_SERVER['SCRIPT_FILENAME']??null)===self::ENTRY&&($_SERVER['argv']??null)===[self::ENTRY]&&($_SERVER['argc']??null)===1);self::file(self::ENTRY);
        foreach(['REQUEST_METHOD','QUERY_STRING']as$key)self::check(!array_key_exists($key,$_SERVER));
        // wp_fix_server_vars() adds exactly an empty URI before loading MU plugins.
        self::check(!array_key_exists('REQUEST_URI',$_SERVER)||($bootstrapped&&$_SERVER['REQUEST_URI']===''));
        $mode=getenv('WEACT_NEXT_CMS_PRIVATE_PROVISION_MODE');self::check(in_array($mode,['setup','inspect','cleanup','issue_session'],true));
        $run=getenv('WEACT_NEXT_CMS_PRIVATE_FIXTURE_RUN');self::check(is_string($run)&&preg_match('/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/D',$run)===1);
        $expected=['WEACT_NEXT_CMS_PRIVATE_FIXTURE'=>'1','WEACT_NEXT_CMS_PRIVATE_FIXTURE_ORIGIN'=>'http://127.0.0.1:18082','WEACT_NEXT_CMS_BRIDGE_ENABLED'=>'1','WEACT_DATA_SCOPE'=>'weact-new','WEACT_WORKER_ENABLED'=>'0','WEACT_DEMO'=>'0','WEACT_SEARCH_HTTP_SERVE_ALLOW'=>'0','WEACT_NEXT_CMS_WRITE_SCOPE'=>'disabled','WEACT_NEXT_CMS_DRAFT_PILOT_ALLOW'=>'1','WEACT_NEXT_CMS_DRAFT_PILOT_RUN'=>$run,'WEACT_NEXT_CMS_WRITE_PILOT_ALLOW'=>'1','WEACT_NEXT_CMS_WRITE_PILOT_RUN'=>$run,'WEACT_STAGE_TEST_ALLOW'=>'1'];
        foreach($expected as$key=>$value)self::check(getenv($key)===$value);
        $channel=getenv('WEACT_NEXT_CMS_PRIVATE_SESSION_CHANNEL');self::check($channel===false||$channel==='exec-ram');
        return[$run,$mode,$expected,$channel];
    }
    private static function constants():void
    {
        foreach(['DISABLE_WP_CRON'=>true,'WP_DISABLE_FATAL_ERROR_HANDLER'=>true,'WP_CACHE'=>false,'WP_USE_THEMES'=>false,'WP_DEBUG_DISPLAY'=>false,'WP_DEBUG_LOG'=>false,'ABSPATH'=>self::ROOT,'WP_PLUGIN_DIR'=>self::ROOT.'wp-content/plugins','WPMU_PLUGIN_DIR'=>self::ROOT.'wp-content/mu-plugins','WEACT_WRITE_PILOT_LIBRARY_ONLY'=>true]as$key=>$value){if(defined($key))self::check(constant($key)===$value);else define($key,$value);}
    }
    /** No path, operation or session token comes from caller arguments. */
    public static function execute():array
    {
        self::$phase='entry-context';$context=self::context();self::$phase='pre-core';self::constants();ini_set('display_errors','0');ini_set('log_errors','0');error_reporting(0);
        self::check(realpath(rtrim(self::ROOT,'/'))===rtrim(self::ROOT,'/')&&!is_writable(self::ROOT));
        foreach([self::ROOT.'wp-load.php',self::ROOT.'wp-config.php',self::ROOT.'wp-content/mu-plugins/next-cms-private-bootstrap.php',self::ROOT.'wp-content/plugins/weact-core/src/CmsPrivateFixtureReadonly.php',self::FIXTURE]as$path)self::file($path);
        // The fixed MU entry installs START TRANSACTION READ ONLY during wp-load.
        // Never release from inside init/wp_loaded or bypass the physical query fence.
        self::$phase='bootstrap';require_once '/var/www/html/wp-load.php';
        self::$phase='post-bootstrap-context';
        self::check(self::context(true)===$context);self::constants();
        self::check(function_exists('wp_get_environment_type')&&wp_get_environment_type()==='staging'&&class_exists('Weact\\CmsPrivateFixtureReadonly',false));
        self::$phase='readonly-release';\Weact\CmsPrivateFixtureReadonly::releaseForProvisioning();
        self::$phase='fixture-load';
        self::check(self::context(true)===$context);self::file(self::FIXTURE);
        require_once '/workspace/scripts/fixtures/next-cms-write-pilot.php';
        self::check(self::context(true)===$context);
        ini_set('display_errors','0');ini_set('log_errors','0');error_reporting(0);
        self::$phase='fixture-execute';return $context[1]==='issue_session'?NextCmsWritePilotFixture::issueSession():NextCmsWritePilotFixture::execute($context[1]);
    }
    public static function main():int
    {
        ini_set('display_errors','0');ini_set('log_errors','0');error_reporting(0);
        self::$phase='entry-context';
        try {
            // This flag only selects a trusted caller's private Docker Exec RAM
            // transport. It does not prove that stdout is actually captured safely.
            $session=getenv('WEACT_NEXT_CMS_PRIVATE_PROVISION_MODE')==='issue_session';
            self::check(!$session||getenv('WEACT_NEXT_CMS_PRIVATE_SESSION_CHANNEL')==='exec-ram');
            $context=self::context();
            $result=self::execute();
            self::$phase='result-validation';self::check(self::context(true)===$context);
            if($session){self::$phase='session-validation';$private=self::sessionResult($result,$context[0]);self::check(self::context(true)===$context);echo json_encode($private,JSON_THROW_ON_ERROR)."\n";return 0;}
            self::check(in_array($result['result']??null,['PASS','FAIL'],true)&&($result['mode']??null)===getenv('WEACT_NEXT_CMS_PRIVATE_PROVISION_MODE'));
            $allowed=['run','mode','result','phase','transactionClosed','httpValidated','storageWrites','actors','drafts','customerConserved','writesEnabled','residual','root'];
            foreach(array_keys($result)as$key)self::check(in_array($key,$allowed,true));
            if(array_key_exists('root',$result)){
                self::check($result['result']==='PASS'&&in_array($result['mode'],['setup','inspect'],true)&&is_array($result['root']));
                $root=$result['root'];$keys=array_keys($root);sort($keys);self::check($keys===['id','publicId']);
                self::check(is_int($root['id'])&&$root['id']>0&&$root['id']<=9007199254740991&&is_string($root['publicId'])&&preg_match('/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/D',$root['publicId'])===1);
            }
            echo 'WEACT_PRIVATE_PROVISION_JSON='.json_encode($result,JSON_THROW_ON_ERROR)."\n";
            return $result['result']==='PASS'?0:1;
        }catch(Throwable $ignored){echo 'WEACT_PRIVATE_PROVISION_JSON='.json_encode(self::failure(),JSON_THROW_ON_ERROR)."\n";return 1;}
    }
    /** Called only after the owned startup fence has released and issued RAM data. */
    private static function sessionResult(array $result,string $run):array
    {
        $keys=array_keys($result);sort($keys);self::check($keys===['actor','cookieName','expiresAt','sealedCookie']);
        self::check(is_int($result['actor'])&&$result['actor']>0&&$result['actor']<=9007199254740991&&is_int($result['expiresAt'])&&$result['expiresAt']>time()&&$result['expiresAt']<=time()+1800);
        self::check(is_string($result['cookieName'])&&preg_match('/^wordpress_logged_in_[a-f0-9]{32}$/D',$result['cookieName'])===1&&is_string($result['sealedCookie'])&&strlen($result['sealedCookie'])<=32768);
        self::check(defined('LOGGED_IN_COOKIE')&&$result['cookieName']===LOGGED_IN_COOKIE);
        $cookie=NextCmsWritePilotFixture::openSession($run,$result['sealedCookie']);
        self::check(is_string($cookie)&&strlen($cookie)>0&&strlen($cookie)<=8192&&!preg_match('/[\x00-\x20\x7f;]/',$cookie));
        self::check(function_exists('wp_validate_auth_cookie')&&wp_validate_auth_cookie($cookie,'logged_in')===$result['actor']);
        return ['cookieName'=>$result['cookieName'],'cookieValue'=>$cookie,'expiresAt'=>$result['expiresAt'],'actorId'=>$result['actor']];
    }
}
if(!defined('WEACT_PRIVATE_PROVISION_LIBRARY_ONLY'))exit(NextCmsPrivateProvision::main());
