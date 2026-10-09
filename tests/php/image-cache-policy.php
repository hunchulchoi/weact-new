<?php
declare(strict_types=1);
require __DIR__.'/../../wp-content/plugins/weact-core/src/HtmlCache.php';
require __DIR__.'/../../wp-content/plugins/weact-core/src/ImageCache.php';
$dir=sys_get_temp_dir().'/weact-image-policy-'.bin2hex(random_bytes(8));$now=1700000000;$n=0;
function image_cache_assert($condition,$message){global $n;$n++;if(!$condition)throw new RuntimeException($message);}
$bytes='RIFF'.pack('V',32).'WEBP'.str_repeat('x',32);$sha=hash('sha256',$bytes);$key=hash('sha256','owned fixture');
try{
    $cache=new \Weact\ImageCache($dir,60,fn()=>$now);
    $result=$cache->load($key,$sha,fn()=>$bytes);image_cache_assert($result===['bytes'=>$bytes,'status'=>'MISS'],'cold derivative');
    image_cache_assert($cache->load($key,$sha,fn()=>throw new RuntimeException('unexpected fetch'))['status']==='HIT','warm avoids source fetch');
    $bad='RIFF'.pack('V',32).'WEBP'.str_repeat('y',32);
    try{$cache->load($key,hash('sha256',$bad),fn()=>$bytes);image_cache_assert(false,'checksum mismatch accepted');}catch(RuntimeException $e){image_cache_assert(true,'checksum mismatch rejected');}
    $other=hash('sha256','corrupt');
    (new \Weact\HtmlCache($dir,60,fn()=>$now))->put($other,'not-base64!');
    image_cache_assert($cache->load($other,$sha,fn()=>$bytes)['bytes']===$bytes,'invalid cached base64 fetched fresh');
    $blocked=new \Weact\ImageCache('/proc/weact-image-policy',60);
    image_cache_assert($blocked->load($key,$sha,fn()=>$bytes)===['bytes'=>$bytes,'status'=>'FALLBACK'],'cache failure retains fresh valid bytes');
    $large='RIFF'.pack('V',2097152).'WEBP'.str_repeat('x',2097152);
    image_cache_assert($cache->load(hash('sha256','large'),hash('sha256',$large),fn()=>$large)['status']==='FALLBACK','large cache entry falls back');
    image_cache_assert(!\Weact\ImageCache::eligible(['REQUEST_METHOD'=>'GET'],['_wpnonce'=>'anything'],false),'nonce/signed URL bypass');
    image_cache_assert(!\Weact\ImageCache::eligible(['REQUEST_METHOD'=>'GET','HTTP_X_WP_NONCE'=>'nonce'],[],false),'nonce header bypass');
    image_cache_assert(\Weact\ImageCache::eligible(['REQUEST_METHOD'=>'GET'],['rest_route'=>'/weact/v1/media/animal/example'],false),'public gateway query eligible');
    echo "$n image cache policy assertions passed\n";
}finally{foreach(glob($dir.'/*')?:[]as$f)if(is_file($f))unlink($f);if(is_dir($dir))rmdir($dir);}
