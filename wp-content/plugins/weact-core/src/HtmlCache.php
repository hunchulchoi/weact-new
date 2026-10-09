<?php
declare(strict_types=1);
namespace Weact;

/** One WordPress render cache. Authorization and public projection precede every lookup. */
final class HtmlCache
{
    private const MAX_BYTES=2097152;
    private const MAX_ENTRIES=256;
    private string $directory;
    private int $ttl;
    private $clock;
    public function __construct(string $directory,int $ttl=60,?callable $clock=null)
    {
        if($ttl<1 || $ttl>60)throw new \DomainException('HTML cache lifetime out of range');
        $this->directory=rtrim($directory,'/');$this->ttl=$ttl;$this->clock=$clock??static fn()=>time();
    }
    public static function eligible(array $server,array $query,bool $authenticated,int $status=200): bool
    {
        if($authenticated || $status!==200 || ($server['REQUEST_METHOD']??'')!=='GET')return false;
        foreach(['HTTP_COOKIE','HTTP_AUTHORIZATION','REDIRECT_HTTP_AUTHORIZATION','PHP_AUTH_USER','PHP_AUTH_PW','HTTP_X_WP_NONCE']as$key){
            if(isset($server[$key]) && $server[$key]!=='')return false;
        }
        $allowed=['view','animal','content','tab','q','species','sex','min_age','max_age','min_weight','max_weight','page','per_page','lang'];
        foreach($query as$key=>$value){
            if(!in_array($key,$allowed,true) || !is_string($value) || strlen($value)>480 || preg_match('/[\x00-\x1f\x7f]/',$value))return false;
        }
        if(isset($query['view']) && !in_array($query['view'],['home','adopt','about','stories','volunteer','donate','donation'],true))return false;
        if(isset($query['lang']) && !in_array($query['lang'],['ko','en'],true))return false;
        return true;
    }
    private static function ordered(array $values): array
    {
        if(!array_is_list($values))ksort($values,SORT_STRING);
        foreach($values as&$value)if(is_array($value))$value=self::ordered($value);
        return $values;
    }
    public static function key(array $query,array $config,string $templateVersion): string
    {
        return hash('sha256',json_encode(['contract'=>1,'query'=>self::ordered($query),'projection'=>self::ordered($config),'template'=>$templateVersion],JSON_THROW_ON_ERROR|JSON_UNESCAPED_UNICODE|JSON_UNESCAPED_SLASHES));
    }
    private function path(string $key): ?string
    {
        return preg_match('/^[a-f0-9]{64}$/D',$key)?$this->directory.'/'.$key.'.json':null;
    }
    private function available(): bool
    {
        // Never follow a cache directory symlink; this directory is private to the app uid.
        return $this->directory!=='' && !is_link($this->directory) && is_dir($this->directory);
    }
    public function get(string $key): ?string
    {
        $path=$this->path($key);
        if(!$path || !$this->available() || is_link($path) || !is_file($path))return null;
        $size=@filesize($path);
        if($size===false || $size>self::MAX_BYTES*6+512)return null;
        $raw=@file_get_contents($path,false,null,0,self::MAX_BYTES*6+513);
        if($raw===false)return null;
        try{$entry=json_decode($raw,true,8,JSON_THROW_ON_ERROR);}catch(\Throwable $e){return null;}
        $now=($this->clock)();
        if(!is_array($entry) || !is_int($entry['created']??null) || $entry['created']>$now || $now-$entry['created']>=$this->ttl
            || !is_string($entry['body']??null) || strlen($entry['body'])>self::MAX_BYTES
            || !is_string($entry['sha256']??null) || !hash_equals($entry['sha256'],hash('sha256',$entry['body'])))return null;
        return $entry['body'];
    }
    public function put(string $key,string $body): bool
    {
        $path=$this->path($key);
        if(!$path || strlen($body)>self::MAX_BYTES || $this->directory==='' || is_link($this->directory))return false;
        if(!is_dir($this->directory) && !@mkdir($this->directory,0700,true) && !is_dir($this->directory))return false;
        if(!$this->available() || is_link($path))return false;
        try{$data=json_encode(['created'=>($this->clock)(),'body'=>$body,'sha256'=>hash('sha256',$body)],JSON_THROW_ON_ERROR|JSON_UNESCAPED_UNICODE|JSON_UNESCAPED_SLASHES);}catch(\Throwable $e){return false;}
        // A same-directory rename ensures readers never see a partially written entry.
        $temp=@tempnam($this->directory,'.weact-');
        if($temp===false)return false;
        try{
            if(!@chmod($temp,0600) || @file_put_contents($temp,$data,LOCK_EX)!==strlen($data) || !@rename($temp,$path))return false;
            $this->trim();return true;
        }finally{if(is_file($temp))@unlink($temp);}
    }
    private function trim(): void
    {
        $files=[];$now=($this->clock)();
        foreach(glob($this->directory.'/*.json')?:[]as$path){
            if(!preg_match('/^[a-f0-9]{64}\.json$/D',basename($path)) || is_link($path))continue;
            $modified=@filemtime($path);
            if($modified!==false && $now-$modified>=60){@unlink($path);continue;}
            $files[$path]=$modified?:0;
        }
        asort($files,SORT_NUMERIC);
        foreach(array_slice(array_keys($files),0,max(0,count($files)-self::MAX_ENTRIES))as$path)@unlink($path);
    }
    public function purge(): bool
    {
        if(!$this->available())return !file_exists($this->directory) && !is_link($this->directory);
        $ok=true;
        foreach(glob($this->directory.'/*.json')?:[]as$path){
            if(preg_match('/^[a-f0-9]{64}\.json$/D',basename($path)) && !is_link($path) && !@unlink($path))$ok=false;
        }
        return $ok;
    }
    public function remember(string $key,callable $render): array
    {
        $cached=$this->get($key);
        if($cached!==null)return ['body'=>$cached,'status'=>'HIT'];
        $body=$render();
        if(!is_string($body))throw new \RuntimeException('HTML renderer must return text');
        return ['body'=>$body,'status'=>$this->put($key,$body)?'MISS':'FALLBACK'];
    }
}
