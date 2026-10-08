<?php
declare(strict_types=1);
require __DIR__.'/../../wp-content/plugins/weact-core/src/HtmlCache.php';
use Weact\HtmlCache;
$assertions=0;
function verify($condition,string $message): void {global $assertions;$assertions++;if(!$condition)throw new RuntimeException($message);}
$dir=sys_get_temp_dir().'/weact-cache-policy-'.bin2hex(random_bytes(8));
$now=1700000000;
$cache=new HtmlCache($dir,60,function()use(&$now){return $now;});
$query=['animal'=>'00000000-0000-4000-8000-000000000001'];
$public=['view'=>'detail','animal'=>['name'=>'Public','can_apply'=>true,'gallery'=>[['detail_url'=>'/photo/v1']]]];
$key=HtmlCache::key($query,$public,'template-v1');
try{
    verify($cache->remember($key,fn()=>'<h1>Public</h1>')['status']==='MISS','first miss');
    verify($cache->remember($key,fn()=>throw new RuntimeException('unexpected render'))['status']==='HIT','cached render');
    $next=$public;$next['animal']['can_apply']=false;
    verify(HtmlCache::key($query,$next,'template-v1')!==$key,'application state invalidates');
    $next=$public;$next['animal']['gallery']=[];
    verify(HtmlCache::key($query,$next,'template-v1')!==$key,'rights removal invalidates OG');
    verify(!HtmlCache::eligible(['REQUEST_METHOD'=>'GET'],[],false,404),'hidden 404 bypass');
    verify(!HtmlCache::eligible(['REQUEST_METHOD'=>'GET','HTTP_COOKIE'=>'unrelated=1'],[],false),'all cookies bypass');
    $now+=60;verify($cache->get($key)===null,'hard TTL at sixty seconds');
    $cache->put($key,'fresh');$now-=1;verify($cache->get($key)===null,'clock rollback rejects future entry');
    $now+=1;
    // Force a real filesystem purge/write failure without platform-dependent chmod/root behaviour.
    rename($dir,$dir.'-blocked');file_put_contents($dir,'cache directory unavailable');
    try{
        verify(!$cache->purge(),'failed purge reported');
        $changedKey=HtmlCache::key($query,$next,'template-v1');
        $result=$cache->remember($changedKey,fn()=>'fresh-without-OG');
        verify($result===['body'=>'fresh-without-OG','status'=>'FALLBACK'],'purge failure renders current projection');
    }finally{unlink($dir);rename($dir.'-blocked',$dir);}
    verify($cache->get($key)==='fresh','failed purge left previous entry');
    verify($cache->get($changedKey)===null,'old entry cannot match changed projection');
    verify(!$cache->put($key,str_repeat('x',2097153)),'oversize cannot cache');
    verify(!$cache->put('../escape','unsafe'),'path traversal rejected');
    $sentinel=$dir.'/unrelated.txt';file_put_contents($sentinel,'keep');
    verify($cache->purge(),'cache purge succeeds');verify(is_file($sentinel),'purge retains unrelated files');
    $calls=0;$blocked=new HtmlCache('/proc/weact-cache-policy',60);
    $result=$blocked->remember($key,function()use(&$calls){$calls++;return 'fresh-only';});
    verify($result===['body'=>'fresh-only','status'=>'FALLBACK'] && $calls===1,'storage failure fresh fallback');
    try{$cache->remember($key,fn()=>throw new RuntimeException('render failed'));verify(false,'render exception lost');}
    catch(RuntimeException $e){verify($e->getMessage()==='render failed','render errors propagate');}
    echo "$assertions html cache policy assertions passed\n";
}finally{foreach(glob($dir.'/*')?:[]as$file)if(is_file($file)||is_link($file))unlink($file);if(is_dir($dir))rmdir($dir);}
