<?php
declare(strict_types=1);
/** Owned-copy test router only. Never return false to cli-server's static server. */
final class NextCmsPrivateHttpRouter
{
    private const ROOT='/var/www/html';
    private static int $bufferLevel=0;
    private static bool $entered=false;

    private static function demand(bool $ok): void
    {
        if(!$ok)throw new RuntimeException('Private CMS HTTP router refused');
    }

    private static function reply(int $status): void
    {
        while(ob_get_level()>self::$bufferLevel)ob_end_clean();
        if(!headers_sent()){
            header_remove();http_response_code($status);
            header('Cache-Control: private, no-store');header('Vary: Cookie');
            header('X-Content-Type-Options: nosniff');header('X-Robots-Tag: noindex, nofollow');
            if($status===405)header('Allow: GET, POST');
            if(($_SERVER['REQUEST_METHOD']??'')!=='HEAD')header('Content-Type: application/json; charset=utf-8');
            else ini_set('default_mimetype','');
        }
        if(($_SERVER['REQUEST_METHOD']??'')!=='HEAD')echo match($status){404=>'{"code":"NOT_FOUND"}',405=>'{"code":"METHOD_NOT_ALLOWED"}',default=>'{"code":"SOURCE_UNAVAILABLE"}'};
    }

    /** Only the URI/key grammar is checked here; native endpoints validate values/auth/body. */
    private static function target(): array
    {
        $method=$_SERVER['REQUEST_METHOD']??null;$uri=$_SERVER['REQUEST_URI']??null;
        if(!is_string($method)||!is_string($uri)||strlen($uri)>8192||preg_match('/[\x00-\x20\x7f\\\\#]/',$uri))return[404,null];
        $pieces=explode('?',$uri,2);$path=$pieces[0];$raw=$pieces[1]??'';
        if(str_contains($path,'%')||($_SERVER['QUERY_STRING']??'')!==$raw)return[404,null];
        $query=[];
        foreach($raw===''?[]:explode('&',$raw)as$pair){
            if($pair===''||preg_match('/%(?![a-f0-9]{2})/i',$pair))return[404,null];
            $parts=explode('=',$pair,2);if(count($parts)!==2)return[404,null];
            $key=urldecode($parts[0]);$value=urldecode($parts[1]);
            if(preg_match('//u',$key)!==1||preg_match('//u',$value)!==1||preg_match('/[\x00-\x1f\x7f]/',$key.$value)||preg_match('/^[a-zA-Z][a-zA-Z0-9_]*$/D',$key)!==1||array_key_exists($key,$query))return[404,null];
            $query[$key]=$value;
        }
        if($path==='/wp-admin/admin-post.php'){
            if($query!==['action'=>'weact_cms_session'])return[404,null];
            return $method==='GET'?[200,self::ROOT.'/wp-admin/admin-post.php']:[405,null];
        }
        if(preg_match('#^/wp-json/weact/v1/next-cms/(workspace|items|detail|media|save|create)$#D',$path,$match)!==1)return[404,null];
        $name=$match[1];$allowed=match($name){'items'=>['resource','q','page','perPage','status','sort'],'detail'=>['resource','id','format'],'media'=>['resource','id','attachment','uuid','version','sha','variant'],default=>[]};
        foreach($query as$key=>$value)if(!in_array($key,$allowed,true))return[404,null];
        $expected=in_array($name,['save','create'],true)?'POST':'GET';
        return $method===$expected?[200,self::ROOT.'/index.php']:[405,null];
    }

    private static function context(): void
    {
        self::demand(PHP_SAPI==='cli-server');
        foreach(['WEACT_NEXT_CMS_PRIVATE_FIXTURE'=>'1','WEACT_NEXT_CMS_PRIVATE_FIXTURE_ORIGIN'=>'http://127.0.0.1:18082','WEACT_NEXT_CMS_BRIDGE_ENABLED'=>'1','WEACT_DATA_SCOPE'=>'weact-new','WEACT_WORKER_ENABLED'=>'0','WEACT_DEMO'=>'0','WEACT_SEARCH_HTTP_SERVE_ALLOW'=>'0']as$key=>$value)self::demand(getenv($key)===$value);
        $run=getenv('WEACT_NEXT_CMS_PRIVATE_FIXTURE_RUN');self::demand(is_string($run)&&preg_match('/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/D',$run)===1);
        $scope=getenv('WEACT_NEXT_CMS_WRITE_SCOPE');self::demand($scope==='fixture'||($scope==='disabled'&&getenv('WEACT_NEXT_CMS_DRAFT_PILOT_ALLOW')==='1'&&getenv('WEACT_NEXT_CMS_DRAFT_PILOT_RUN')===$run));
        // Absence is not proof of staging: the required MU fence checks the real WP runtime.
        $stage=getenv('WP_ENVIRONMENT_TYPE');self::demand($stage===false||$stage==='staging');
        self::demand(!defined('WP_ENVIRONMENT_TYPE')||WP_ENVIRONMENT_TYPE==='staging');
        foreach(['DISABLE_WP_CRON'=>true,'WP_DISABLE_FATAL_ERROR_HANDLER'=>true,'WP_CACHE'=>false]as$key=>$value){if(defined($key))self::demand(constant($key)===$value);else define($key,$value);}
    }

    private static function files(): void
    {
        self::demand(realpath(self::ROOT)===self::ROOT&&!is_link(self::ROOT)&&is_dir(self::ROOT)&&is_readable(self::ROOT)&&!is_writable(self::ROOT));
        foreach(['index.php','wp-admin/admin-post.php','wp-config.php','wp-content/mu-plugins/next-cms-private-bootstrap.php','wp-content/plugins/weact-core/src/CmsPrivateFixtureReadonly.php','wp-content/plugins/weact-core/src/CmsPrivateFixtureBootstrap.php']as$relative){
            $parts=explode('/',$relative);$path=self::ROOT;
            foreach($parts as$i=>$part){$path.='/'.$part;clearstatcache(true,$path);self::demand(!is_link($path)&&is_readable($path)&&!is_writable($path));self::demand($i===count($parts)-1?is_file($path):is_dir($path));}
            self::demand(realpath($path)===$path);
        }
    }

    private static function jsonResponse(): bool
    {
        $type=null;foreach(headers_list()as$header)if(strncasecmp($header,'Content-Type:',13)===0)$type=trim(substr($header,13));
        return is_string($type)&&preg_match('#^application/json(?:\s*;.*)?$#Di',$type)===1;
    }

    public static function run(): void
    {
        ini_set('display_errors','0');ini_set('log_errors','0');self::$bufferLevel=ob_get_level();
        try{
            self::demand(PHP_SAPI==='cli-server');[$status,$target]=self::target();
            if($status!==200){self::reply($status);return;}
            self::context();self::files();
            $_SERVER['SCRIPT_FILENAME']=$target;$_SERVER['SCRIPT_NAME']=$target===self::ROOT.'/index.php'?'/index.php':'/wp-admin/admin-post.php';
            $_SERVER['PHP_SELF']=$_SERVER['SCRIPT_NAME'];$_SERVER['DOCUMENT_ROOT']=self::ROOT;
            // cli-server omits QUERY_STRING for a queryless URI; preserve its exact empty tuple.
            if(!isset($_SERVER['QUERY_STRING']))$_SERVER['QUERY_STRING']='';
            self::$entered=true;ob_start();
            register_shutdown_function(static function():void{
                $last=error_get_last();$fatal=is_array($last)&&in_array($last['type'],[E_ERROR,E_PARSE,E_CORE_ERROR,E_COMPILE_ERROR,E_USER_ERROR,E_RECOVERABLE_ERROR],true);
                if(self::$entered&&($fatal||!self::jsonResponse())){self::$entered=false;self::reply(503);}
            });
            require $target;
            self::demand(self::jsonResponse());self::$entered=false;while(ob_get_level()>self::$bufferLevel)ob_end_flush();
        }catch(Throwable $ignored){self::$entered=false;self::reply(503);}
    }
}
NextCmsPrivateHttpRouter::run();
