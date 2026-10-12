<?php
declare(strict_types=1);
namespace Weact;

/** Private file cache for already-authorized derivative bytes, never for originals. */
final class ImageCache
{
    private HtmlCache $files;
    public function __construct(string $directory,int $ttl=60,?callable $clock=null)
    {
        $this->files=new HtmlCache($directory,$ttl,$clock);
    }
    public static function eligible(array $server,array $query,bool $authenticated): bool
    {
        foreach($query as$key=>$value){
            if($key!=='rest_route' || !is_string($value) || !str_starts_with($value,'/weact/v1/media/') || strlen($value)>512)return false;
        }
        return HtmlCache::eligible($server,[],$authenticated);
    }
    public static function valid(string $bytes,string $checksum): bool
    {
        return strlen($bytes)>=12 && strlen($bytes)<=20971520 && substr($bytes,0,4)==='RIFF'
            && substr($bytes,8,4)==='WEBP' && hash_equals($checksum,hash('sha256',$bytes));
    }
    public function load(string $key,string $checksum,callable $loader): array
    {
        if(!preg_match('/^[0-9a-f]{64}$/D',$key) || !preg_match('/^[0-9a-f]{64}$/D',$checksum))throw new \DomainException('Invalid derivative cache identity');
        $encoded=$this->files->get($key);
        if($encoded!==null){
            $cached=base64_decode($encoded,true);
            if($cached!==false && self::valid($cached,$checksum))return ['bytes'=>$cached,'status'=>'HIT'];
        }
        $bytes=$loader();
        if(!is_string($bytes) || !self::valid($bytes,$checksum))throw new \RuntimeException('Derivative checksum or format mismatch');
        // The file envelope stores ASCII, preserves binary bytes and inherits atomic rename,
        // the sixty-second ceiling and the 2MiB encoded-entry bound from HtmlCache.
        $stored=$this->files->put($key,base64_encode($bytes));
        return ['bytes'=>$bytes,'status'=>$stored?'MISS':'FALLBACK'];
    }
}
